"""
TASK 2 — Train and save the models.

Reuses build_snapshot_features / prepare_model_inputs and the XGBoost
training logic from stale_order_prototype.py. Trains ONLY on train_orders.csv,
evaluates on held-out test_orders.csv snapshots, and saves:
    reg_model.pkl, clf_model.pkl, feature_cols.pkl

Also writes test_snapshots.csv — ONE in-progress snapshot per test order —
which the Streamlit app loads to visualize predictions vs actuals.

Run (after build_dataset.py):
    python train_models.py
"""

import numpy as np
import pandas as pd
import joblib
from sklearn.metrics import (
    mean_absolute_error,
    classification_report,
    roc_auc_score,
    precision_recall_fscore_support,
)
from xgboost import XGBRegressor, XGBClassifier

from stale_order_prototype import (
    STEPS,
    RANDOM_SEED,
    build_snapshot_features,
    prepare_model_inputs,
)

DATE_COLS = ["sales_start", "expected_delivery", "actual_completion"]


def load_orders(path: str) -> pd.DataFrame:
    df = pd.read_csv(path)
    for c in DATE_COLS:
        df[c] = pd.to_datetime(df[c])
    return df


def align_features(snap_df: pd.DataFrame, feature_cols: list):
    """One-hot encode + reindex a snapshot frame to the trained feature columns."""
    df = pd.get_dummies(snap_df, columns=["product_type", "delivery_region"],
                        prefix=["ptype", "region"])
    for col in feature_cols:
        if col not in df.columns:
            df[col] = 0
    return df[feature_cols]


def build_one_snapshot_per_order(orders_df: pd.DataFrame) -> pd.DataFrame:
    """
    For the UI: represent each order as a single 'caught mid-process' snapshot
    (a random step / random point through it), carrying the actual outcome
    (total_cycle_days, is_late, remaining_actual_days) alongside so the app can
    show prediction vs reality.
    """
    snaps = build_snapshot_features(orders_df)
    # pick one snapshot per order (deterministic given the global seed)
    one = snaps.groupby("order_id", group_keys=False).sample(n=1, random_state=RANDOM_SEED)
    one = one.merge(
        orders_df[["order_id", "total_cycle_days"]], on="order_id", how="left"
    )
    return one.reset_index(drop=True)


def main():
    np.random.seed(RANDOM_SEED)

    # ---- Train ONLY on train_orders.csv --------------------------------------
    train_orders = load_orders("train_orders.csv")
    print(f"Loaded {len(train_orders)} train orders")

    train_snaps = build_snapshot_features(train_orders)
    print(f"Built {len(train_snaps)} training snapshots "
          f"({len(STEPS)} per order)\n")

    X_train, yreg_train, yclf_train, feature_cols = prepare_model_inputs(train_snaps)

    # ---- Build held-out TEST snapshots (never seen in training) ---------------
    np.random.seed(RANDOM_SEED + 1)
    test_orders = load_orders("test_orders.csv")
    test_snaps_full = build_snapshot_features(test_orders)   # all 7/order -> metrics
    X_test = align_features(test_snaps_full, feature_cols)
    yreg_test = test_snaps_full["remaining_actual_days"]
    yclf_test = test_snaps_full["is_late"]
    print(f"Loaded {len(test_orders)} test orders -> "
          f"{len(test_snaps_full)} test snapshots for evaluation\n")

    # ---- Regression: remaining days to completion ----------------------------
    print("=" * 70)
    print("REGRESSION MODEL: predict remaining days to completion")
    print("(trained on train_orders.csv, evaluated on test_orders.csv)")
    print("=" * 70)
    reg_model = XGBRegressor(
        n_estimators=300, max_depth=4, learning_rate=0.05,
        subsample=0.8, colsample_bytree=0.8, random_state=RANDOM_SEED,
    )
    reg_model.fit(X_train, yreg_train)
    reg_preds = reg_model.predict(X_test)
    mae = mean_absolute_error(yreg_test, reg_preds)

    # naive baseline: mean remaining days per current_step, learned on TRAIN
    baseline_lookup = (
        X_train.assign(y=yreg_train.values)
        .groupby("current_step_idx")["y"].mean()
    )
    baseline_preds = X_test["current_step_idx"].map(baseline_lookup).fillna(yreg_train.mean())
    baseline_mae = mean_absolute_error(yreg_test, baseline_preds)

    print(f"XGBoost MAE:        {mae:.2f} days")
    print(f"Naive baseline MAE: {baseline_mae:.2f} days  (predict avg remaining time for that step)")
    print(f"Improvement:        {(baseline_mae - mae) / baseline_mae * 100:.1f}% lower error than baseline\n")

    print("Top feature importances (regression):")
    importances = pd.Series(reg_model.feature_importances_, index=feature_cols).sort_values(ascending=False)
    print(importances.head(8).to_string(), "\n")

    # ---- Classification: probability order will be LATE ----------------------
    print("=" * 70)
    print("CLASSIFICATION MODEL: predict probability order will be LATE")
    print("(trained on train_orders.csv, evaluated on test_orders.csv)")
    print("=" * 70)
    clf_model = XGBClassifier(
        n_estimators=300, max_depth=4, learning_rate=0.05,
        subsample=0.8, colsample_bytree=0.8, random_state=RANDOM_SEED,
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

    # ---- Save models + feature schema for the UI -----------------------------
    joblib.dump(reg_model, "reg_model.pkl")
    joblib.dump(clf_model, "clf_model.pkl")
    joblib.dump(feature_cols, "feature_cols.pkl")
    print("Saved reg_model.pkl, clf_model.pkl, feature_cols.pkl")

    # ---- Export feature importances so the app can show "what the model weighs"
    fi = pd.DataFrame({
        "feature": feature_cols,
        "reg_importance": reg_model.feature_importances_,      # drives remaining-days
        "clf_importance": clf_model.feature_importances_,      # drives late probability
    })
    fi.to_csv("feature_importances.csv", index=False)
    print("Saved feature_importances.csv")

    # ---- Save ONE snapshot per test order for the app ------------------------
    np.random.seed(RANDOM_SEED + 2)
    ui_snaps = build_one_snapshot_per_order(test_orders)
    ui_snaps.to_csv("test_snapshots.csv", index=False)
    print(f"Saved test_snapshots.csv ({len(ui_snaps)} in-progress test orders for the UI)")


if __name__ == "__main__":
    main()
