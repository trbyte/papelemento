"""
Stale Order Detection Prototype (XGBoost)
------------------------------------------
7-step process: sales -> pddaf -> molding -> casting -> production -> painting -> packing

Goal: given an order's CURRENT position in the process (which step it's in,
how long it's been sitting there, how long each prior step took, product type,
quantity, days left until expected delivery), predict whether it will be LATE
(classification) and how many days remain to finish (regression), so we can
flag "stale" orders before the deadline is missed.

This uses fully synthetic mock data with INTENTIONAL, realistic delay patterns
(not pure random noise) so the model has something real to learn:
  - "pddaf" step is a known bottleneck (approval/paperwork step) -> longer & more variable
  - "casting" step is slower for "large" product sizes
  - Orders started on Friday tend to stall over the weekend
  - A "rush" product type is historically expedited (rarely late)

Run:
    python stale_order_prototype.py
"""

import numpy as np
import pandas as pd
from faker import Faker
from sklearn.model_selection import train_test_split
from sklearn.metrics import (
    mean_absolute_error,
    classification_report,
    roc_auc_score,
    precision_recall_fscore_support,
)
from xgboost import XGBRegressor, XGBClassifier
import joblib

RANDOM_SEED = 42
np.random.seed(RANDOM_SEED)
fake = Faker()

STEPS = ["sales", "pddaf", "molding", "casting", "production", "painting", "packing"]
PRODUCT_TYPES = ["standard", "custom"]
REGIONS = ["luzon", "visayas", "mindanao"]

# Promised BUILD turnaround (days) per product type — the production SLA.
#   standard: ~1-2 weeks   custom: ~2-3 weeks
BUILD_SLA = {"standard": 11, "custom": 18}

# Delivery leg per destination region (dispatch point assumed in Mindanao):
#   (actual_low, actual_high, promised_sla_days)
#   Luzon 4-5d, Visayas 3-4d, Mindanao ~1d (allowing a little real-world spread)
DELIVERY = {
    "luzon":    (4.0, 6.0, 5),
    "visayas":  (3.0, 4.5, 4),
    "mindanao": (0.5, 1.5, 1),
}

# Deadline-tightness tier. Scales the promised turnaround: 'low' gives a
# generous promise (easy to hit), 'rush' squeezes it hardest (easy to miss).
# Applied in BOTH training generation and the demo board so the model sees the
# full range of promised_days rather than a fixed value per product type.
TIMEFRAMES = ["low", "standard", "high", "rush"]
TIMEFRAME_FACTOR = {"low": 1.40, "standard": 1.00, "high": 0.82, "rush": 0.72}
TIMEFRAME_WEIGHTS = [0.25, 0.40, 0.25, 0.10]   # realistic mix of urgency

# Actionable "stale / prioritize" flag thresholds: flag when the late
# probability clears FLAG_PROB_THRESHOLD, OR the predicted remaining time
# overshoots the days left by more than FLAG_BUFFER_DAYS. The buffer is 0 so an
# order is flagged the moment its predicted finish misses the promised date at
# all (i.e. "won't meet the expected timeframe" => prioritize, not on track).
FLAG_PROB_THRESHOLD = 0.60
FLAG_BUFFER_DAYS = 0.0

N_ORDERS = 500  # mock historical completed orders (for training)


# ---------------------------------------------------------------------------
# 1. MOCK DATA GENERATION
# ---------------------------------------------------------------------------
def sample_step_duration(step: str, product_type: str, start_dow: int) -> float:
    """
    Simulate how many days a single step takes, in a way that has realistic,
    learnable structure baked in (not pure random noise).
    """
    # base duration (days) per step - some steps are just inherently longer
    base = {
        "sales": 1.0,
        "pddaf": 3.0,       # bottleneck step (approvals/paperwork)
        "molding": 2.0,
        "casting": 2.5,
        "production": 3.0,
        "painting": 1.5,
        "packing": 1.0,
    }[step]

    # variability per step (pddaf is noisiest -> hardest to predict without ML)
    noise_scale = {
        "sales": 0.4,
        "pddaf": 1.8,
        "molding": 0.6,
        "casting": 0.8,
        "production": 1.0,
        "painting": 0.5,
        "packing": 0.3,
    }[step]

    duration = np.random.gamma(shape=2.0, scale=base / 2.0) + np.random.normal(0, noise_scale * 0.3)

    # overall scale so a standard build lands in the ~1-2 week range
    duration *= 0.75

    # product-type effects
    if product_type == "custom":
        duration *= 1.5                       # custom builds run longer overall (~2-3 weeks)
        if step in ("molding", "painting"):
            duration *= 1.4                   # custom molds/paint jobs take extra long

    # weekend-stall effect: if this step START falls near Friday, add stall days
    if start_dow in (4, 5):  # Friday, Saturday
        duration += np.random.uniform(0.5, 2.0)

    return max(duration, 0.1)


def generate_mock_orders(n=N_ORDERS) -> pd.DataFrame:
    rows = []
    for i in range(n):
        order_id = f"ORD-{i:05d}"
        product_type = np.random.choice(PRODUCT_TYPES, p=[0.6, 0.4])
        delivery_region = np.random.choice(REGIONS, p=[0.45, 0.30, 0.25])
        timeframe = np.random.choice(TIMEFRAMES, p=TIMEFRAME_WEIGHTS)
        quantity = int(np.random.gamma(shape=2.0, scale=15))
        quantity = max(quantity, 1)

        sales_start = fake.date_time_between(start_date="-180d", end_date="-30d")
        current_time = sales_start
        step_durations = {}

        # --- the 7-step BUILD (what the tracker shows) ---
        for step in STEPS:
            dow = current_time.weekday()
            dur = sample_step_duration(step, product_type, dow)
            step_durations[f"dur_{step}"] = dur
            current_time = current_time + pd.Timedelta(days=dur)

        build_days = (current_time - sales_start).total_seconds() / 86400.0

        # --- the DELIVERY leg (separate, folded into the deadline) ---
        d_low, d_high, d_sla = DELIVERY[delivery_region]
        delivery_days = float(np.random.uniform(d_low, d_high))
        completion_time = current_time + pd.Timedelta(days=delivery_days)
        total_cycle_days = build_days + delivery_days

        # promised = (build SLA + delivery SLA) scaled by the deadline tier,
        # set at sales time (imperfect — this is what creates genuine lateness).
        base_promise = BUILD_SLA[product_type] + d_sla
        promised_days = max(int(round(base_promise * TIMEFRAME_FACTOR[timeframe])), 3)
        expected_delivery = sales_start + pd.Timedelta(days=promised_days)

        is_late = total_cycle_days > promised_days

        rows.append({
            "order_id": order_id,
            "product_type": product_type,
            "delivery_region": delivery_region,
            "timeframe": timeframe,
            "quantity": quantity,
            "sales_start": sales_start,
            "expected_delivery": expected_delivery,
            "promised_days": promised_days,
            "delivery_days": delivery_days,
            "actual_completion": completion_time,
            "total_cycle_days": total_cycle_days,
            "is_late": int(is_late),
            **step_durations,
        })

    return pd.DataFrame(rows)


# ---------------------------------------------------------------------------
# 2. SNAPSHOT SIMULATION
#    Turn each COMPLETED order into a training row representing what we would
#    have seen if we "checked on it" while it was sitting in some step S.
#    This mimics the real production use case: score an IN-PROGRESS order.
# ---------------------------------------------------------------------------
def build_snapshot_features(df: pd.DataFrame) -> pd.DataFrame:
    snapshot_rows = []

    for _, order in df.iterrows():
        elapsed = 0.0
        for step_idx, step in enumerate(STEPS):
            dur = order[f"dur_{step}"]

            # Simulate "checking in" at a random point while sitting in this step
            # (some fraction of the way through the step's duration)
            frac_through = np.random.uniform(0.3, 1.0)
            days_in_current_step = dur * frac_through
            elapsed_at_snapshot = elapsed + days_in_current_step

            snapshot_time = order["sales_start"] + pd.Timedelta(days=elapsed_at_snapshot)
            days_left_until_deadline = (order["expected_delivery"] - snapshot_time).total_seconds() / 86400.0

            # cumulative days already spent in each PRIOR step (0 for future steps)
            prior_step_days = {}
            for j, s in enumerate(STEPS):
                if j < step_idx:
                    prior_step_days[f"days_spent_{s}"] = order[f"dur_{s}"]
                elif j == step_idx:
                    prior_step_days[f"days_spent_{s}"] = days_in_current_step
                else:
                    prior_step_days[f"days_spent_{s}"] = 0.0

            # remaining actual days to completion FROM this snapshot (regression target)
            remaining_actual_days = order["total_cycle_days"] - elapsed_at_snapshot
            remaining_actual_days = max(remaining_actual_days, 0.0)

            snapshot_rows.append({
                "order_id": order["order_id"],
                "current_step": step,
                "current_step_idx": step_idx,
                "days_in_current_step": days_in_current_step,
                "days_left_until_deadline": days_left_until_deadline,
                "product_type": order["product_type"],
                "delivery_region": order["delivery_region"],
                "quantity": order["quantity"],
                "promised_days": order["promised_days"],
                "snapshot_dow": snapshot_time.weekday(),
                **prior_step_days,
                "remaining_actual_days": remaining_actual_days,
                "is_late": order["is_late"],
            })

            # advance the clock past this (now completed) step before the next one
            elapsed += dur

    return pd.DataFrame(snapshot_rows)


# ---------------------------------------------------------------------------
# 3. TRAIN / EVALUATE
# ---------------------------------------------------------------------------
def prepare_model_inputs(snap_df: pd.DataFrame):
    feature_cols = (
        ["current_step_idx", "days_in_current_step", "days_left_until_deadline",
         "quantity", "promised_days", "snapshot_dow"]
        + [f"days_spent_{s}" for s in STEPS]
    )

    df = pd.get_dummies(snap_df, columns=["product_type", "delivery_region"],
                        prefix=["ptype", "region"])
    cat_cols = [c for c in df.columns if c.startswith(("ptype_", "region_"))]
    feature_cols += cat_cols

    X = df[feature_cols]
    y_reg = df["remaining_actual_days"]
    y_clf = df["is_late"]
    return X, y_reg, y_clf, feature_cols


def train_and_evaluate(X, y_reg, y_clf, feature_cols):
    X_train, X_test, yreg_train, yreg_test, yclf_train, yclf_test = train_test_split(
        X, y_reg, y_clf, test_size=0.2, random_state=RANDOM_SEED, stratify=y_clf
    )

    print("=" * 70)
    print("REGRESSION MODEL: predict remaining days to completion")
    print("=" * 70)
    reg_model = XGBRegressor(
        n_estimators=300,
        max_depth=4,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        random_state=RANDOM_SEED,
    )
    reg_model.fit(X_train, yreg_train)
    reg_preds = reg_model.predict(X_test)
    mae = mean_absolute_error(yreg_test, reg_preds)

    # naive baseline: predict the historical mean remaining days for that current_step
    baseline_lookup = X_train.assign(y=yreg_train.values).groupby("current_step_idx")["y"].mean()
    baseline_preds = X_test["current_step_idx"].map(baseline_lookup).fillna(yreg_train.mean())
    baseline_mae = mean_absolute_error(yreg_test, baseline_preds)

    print(f"XGBoost MAE:        {mae:.2f} days")
    print(f"Naive baseline MAE: {baseline_mae:.2f} days  (predict avg remaining time for that step)")
    print(f"Improvement:        {(baseline_mae - mae) / baseline_mae * 100:.1f}% lower error than baseline\n")

    print("Top feature importances (regression):")
    importances = pd.Series(reg_model.feature_importances_, index=feature_cols).sort_values(ascending=False)
    print(importances.head(8).to_string(), "\n")

    print("=" * 70)
    print("CLASSIFICATION MODEL: predict probability order will be LATE")
    print("=" * 70)
    clf_model = XGBClassifier(
        n_estimators=300,
        max_depth=4,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        random_state=RANDOM_SEED,
        eval_metric="logloss",
    )
    clf_model.fit(X_train, yclf_train)
    clf_probs = clf_model.predict_proba(X_test)[:, 1]
    clf_preds = (clf_probs >= 0.5).astype(int)

    auc = roc_auc_score(yclf_test, clf_probs)
    precision, recall, f1, _ = precision_recall_fscore_support(yclf_test, clf_preds, average="binary")

    print(f"ROC-AUC:   {auc:.3f}")
    print(f"Precision: {precision:.3f}  (of orders flagged late, % actually late)")
    print(f"Recall:    {recall:.3f}  (of truly late orders, % we caught)")
    print(f"F1:        {f1:.3f}\n")
    print(classification_report(yclf_test, clf_preds, target_names=["on_time", "late"]))

    return reg_model, clf_model, feature_cols


# ---------------------------------------------------------------------------
# 4. SCORE A SINGLE "LIVE" ORDER (what production usage looks like)
# ---------------------------------------------------------------------------
def score_live_order(reg_model, clf_model, feature_cols, order_snapshot: dict):
    """
    order_snapshot: dict with the same raw fields as one snapshot row
    (current_step, days_in_current_step, days_left_until_deadline, product_type,
    quantity, promised_days, snapshot_dow, days_spent_<step> for each step)
    """
    row = pd.DataFrame([order_snapshot])
    row = pd.get_dummies(row, columns=["product_type", "delivery_region"],
                         prefix=["ptype", "region"])

    for col in feature_cols:
        if col not in row.columns:
            row[col] = 0
    row = row[feature_cols]

    predicted_remaining_days = reg_model.predict(row)[0]
    late_probability = clf_model.predict_proba(row)[:, 1][0]

    return {
        "predicted_remaining_days": round(float(predicted_remaining_days), 2),
        "late_probability": round(float(late_probability), 3),
        "flag_as_stale": bool(
            late_probability >= FLAG_PROB_THRESHOLD
            or predicted_remaining_days
            > order_snapshot["days_left_until_deadline"] + FLAG_BUFFER_DAYS
        ),
    }


# ---------------------------------------------------------------------------
# MAIN
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    print(f"Generating {N_ORDERS} mock historical orders across steps: {STEPS}\n")
    orders_df = generate_mock_orders(N_ORDERS)
    print(f"Mock late rate: {orders_df['is_late'].mean() * 100:.1f}% of orders were late\n")

    # Save the raw completed-orders dataset to CSV so it can be reused,
    # inspected, or swapped out for a real export from your database later.
    orders_df.to_csv("mock_completed_orders.csv", index=False)
    print("Saved raw dataset to mock_completed_orders.csv\n")

    snap_df = build_snapshot_features(orders_df)
    print(f"Built {len(snap_df)} training snapshots (one per order per step checkpoint)\n")

    X, y_reg, y_clf, feature_cols = prepare_model_inputs(snap_df)
    reg_model, clf_model, feature_cols = train_and_evaluate(X, y_reg, y_clf, feature_cols)

    # Save models for reuse (e.g., loading inside a Celery task later)
    joblib.dump(reg_model, "reg_model.pkl")
    joblib.dump(clf_model, "clf_model.pkl")
    joblib.dump(feature_cols, "feature_cols.pkl")

    # ---- Example: score a hypothetical LIVE order stuck in "casting" ----
    print("=" * 70)
    print("EXAMPLE: scoring a live order currently stuck in 'casting'")
    print("=" * 70)
    example_order = {
        "current_step_idx": STEPS.index("casting"),
        "days_in_current_step": 6.0,          # been sitting in casting for 6 days
        "days_left_until_deadline": 3.0,       # only 3 days left before promised date
        "quantity": 40,
        "promised_days": 23,   # custom build SLA (18) + Luzon delivery SLA (5)
        "snapshot_dow": 4,
        "product_type": "custom",
        "delivery_region": "luzon",
        **{f"days_spent_{s}": (2.5 if s in ("sales", "pddaf", "molding") else
                                6.0 if s == "casting" else 0.0) for s in STEPS},
    }
    result = score_live_order(reg_model, clf_model, feature_cols, example_order)
    print(result)
