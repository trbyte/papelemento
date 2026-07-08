"""
Stale / Late Order Detector — PRODUCTION MONITOR UI

Framing: the model watches orders that are CURRENTLY IN PROGRESS and flags the
ones a manufacturing manager should prioritize/rush NOW, before the promised
date is missed. In this production framing the actual completion time "hasn't
been released yet" — so the order views show the model's call and WHY it made
it, and the true outcome is kept behind a "reveal hindsight" toggle.

Two models drive one decision:
  - reg_model (XGBRegressor)  -> predicted remaining days to completion
  - clf_model (XGBClassifier) -> probability the order finishes LATE
  - a STALE flag fuses them: flag if late_prob >= 0.60 OR the order is predicted
    to overshoot the days left before its deadline by more than ~1 day. (These
    thresholds were raised from a bare 0.5 to cut borderline false alarms.)

Loads pre-trained artifacts from train_models.py — no retraining on startup.

Run:
    streamlit run app.py
"""

import numpy as np
import pandas as pd
import joblib
import streamlit as st

from stale_order_prototype import STEPS, DELIVERY, FLAG_PROB_THRESHOLD, FLAG_BUFFER_DAYS
from reasons import STEP_BASE_DAYS, build_reasons, top_reason

st.set_page_config(page_title="Stale Order Monitor", page_icon="🏭", layout="wide")

STEP_LABELS = [s.capitalize() for s in STEPS]

# timeframe tier -> (badge, plain description, color) for the live demo board
TIMEFRAME_META = {
    "low":      ("🟢 Low",      "Flexible deadline — can be delayed a bit", "#166534"),
    "standard": ("🔵 Standard", "Standard timeframe",                       "#1e40af"),
    "high":     ("🟠 High",     "Tight deadline — high priority",           "#9a3412"),
    "rush":     ("🔴 Rush",     "Expedited — most urgent",                  "#7f1d1d"),
}
TIMEFRAME_ORDER = ["low", "standard", "high", "rush"]

# delivery region -> (label, shipping blurb, color). Dispatch point in Mindanao.
REGION_META = {
    "luzon":    ("Luzon",    "4–5 day delivery", "#7c3aed"),
    "visayas":  ("Visayas",  "3–4 day delivery", "#0891b2"),
    "mindanao": ("Mindanao", "~1 day delivery",  "#16a34a"),
}
REGION_ORDER = ["luzon", "visayas", "mindanao"]


# ---------------------------------------------------------------------------
# Load artifacts (cached once per session)
# ---------------------------------------------------------------------------
@st.cache_resource
def load_models():
    reg = joblib.load("reg_model.pkl")
    clf = joblib.load("clf_model.pkl")
    feature_cols = joblib.load("feature_cols.pkl")
    return reg, clf, feature_cols


@st.cache_data
def load_snapshots():
    return pd.read_csv("test_snapshots.csv")


@st.cache_data
def load_current():
    return pd.read_csv("current_orders.csv")


@st.cache_data
def load_importances():
    try:
        return pd.read_csv("feature_importances.csv")
    except FileNotFoundError:
        return None


@st.cache_data
def score_all(_reg, _clf, feature_cols, snaps: pd.DataFrame) -> pd.DataFrame:
    """Score every in-progress order once, for all views."""
    X = pd.get_dummies(snaps, columns=["product_type", "delivery_region"],
                       prefix=["ptype", "region"])
    for col in feature_cols:
        if col not in X.columns:
            X[col] = 0
    X = X[feature_cols]

    out = snaps.copy()
    out["pred_remaining_days"] = _reg.predict(X)
    out["late_prob"] = _clf.predict_proba(X)[:, 1]
    out["pred_late"] = (out["late_prob"] >= 0.5).astype(int)
    # STALE flag mirrors score_live_order: likely late OR can't finish in time,
    # using the raised thresholds to cut borderline false alarms.
    out["flag_stale"] = (
        (out["late_prob"] >= FLAG_PROB_THRESHOLD)
        | (out["pred_remaining_days"] > out["days_left_until_deadline"] + FLAG_BUFFER_DAYS)
    ).astype(int)
    return out


# ---------------------------------------------------------------------------
# Progress tracker
# ---------------------------------------------------------------------------
def render_tracker(current_idx: int):
    cols = st.columns(len(STEPS))
    for i, (col, label) in enumerate(zip(cols, STEP_LABELS)):
        if i < current_idx:
            dot, color, weight = "✅", "#22c55e", "normal"      # done
        elif i == current_idx:
            dot, color, weight = "🔵", "#2563eb", "700"          # current
        else:
            dot, color, weight = "⚪", "#9ca3af", "normal"       # not started
        with col:
            st.markdown(
                f"<div style='text-align:center'>"
                f"<div style='font-size:26px'>{dot}</div>"
                f"<div style='color:{color};font-weight:{weight};font-size:13px'>{label}</div>"
                f"<div style='color:#9ca3af;font-size:11px'>{i+1}/{len(STEPS)}</div>"
                f"</div>",
                unsafe_allow_html=True,
            )
    st.progress(current_idx / (len(STEPS) - 1))
    st.caption("Legend:  ✅ completed step   ·   🔵 current step (order is here now)   ·   ⚪ not started")


def flag_banner(flagged: bool):
    if flagged:
        st.markdown(
            "<div style='padding:14px;border-radius:10px;background:#7f1d1d;"
            "color:#fee2e2;font-weight:700;font-size:18px'>"
            "🚩 PRIORITIZE — flagged stale / likely to finish LATE</div>",
            unsafe_allow_html=True,
        )
    else:
        st.markdown(
            "<div style='padding:14px;border-radius:10px;background:#14532d;"
            "color:#dcfce7;font-weight:700;font-size:18px'>"
            "✅ ON TRACK — no action needed</div>",
            unsafe_allow_html=True,
        )


# ===========================================================================
# LOAD
# ===========================================================================
try:
    reg_model, clf_model, feature_cols = load_models()
    snaps = load_snapshots()
except FileNotFoundError:
    st.error(
        "Model / data files not found. Run **`python build_dataset.py`** then "
        "**`python train_models.py`** first to produce reg_model.pkl, "
        "clf_model.pkl, feature_cols.pkl and test_snapshots.csv."
    )
    st.stop()

# The 420-order held-out test set backs the validation tab (statistical view).
scored_test = score_all(reg_model, clf_model, feature_cols, snaps)

# The 30-order curated board is what the monitor is "overseeing" live.
try:
    scored_live = score_all(reg_model, clf_model, feature_cols, load_current())
    HAS_LIVE = True
except FileNotFoundError:
    scored_live = scored_test            # fallback if the demo set wasn't generated
    if "timeframe" not in scored_live.columns:
        scored_live = scored_live.assign(timeframe="standard")
    HAS_LIVE = False

importances = load_importances()


# ---------------------------------------------------------------------------
# Sidebar — production framing + filters + selection
# ---------------------------------------------------------------------------
st.sidebar.title("🏭 Stale Order Monitor")
st.sidebar.caption(
    f"Overseeing **{len(scored_live)} orders currently in progress**. The model "
    "flags the ones to prioritize before their promised date slips."
)
if not HAS_LIVE:
    st.sidebar.warning("current_orders.csv not found — showing the test set. "
                       "Run `python build_current_orders.py` for the 30-order demo board.")

view = scored_live.reset_index(drop=True)

# timeframe filter (deadline-tightness tier)
tf_present = [t for t in TIMEFRAME_ORDER if t in set(view["timeframe"])]
tf_labels = {t: TIMEFRAME_META[t][0] for t in tf_present}
tf_choice = st.sidebar.selectbox(
    "Filter by timeframe",
    ["All timeframes"] + tf_present,
    format_func=lambda t: t if t == "All timeframes" else tf_labels[t],
)
if tf_choice != "All timeframes":
    view = view[view["timeframe"] == tf_choice].reset_index(drop=True)

# delivery-region filter
rg_present = [r for r in REGION_ORDER if r in set(view.get("delivery_region", []))]
rg_choice = st.sidebar.selectbox(
    "Filter by delivery region",
    ["All regions"] + rg_present,
    format_func=lambda r: r if r == "All regions" else REGION_META[r][0],
)
if rg_choice != "All regions":
    view = view[view["delivery_region"] == rg_choice].reset_index(drop=True)

# step filter
step_choice = st.sidebar.selectbox("Filter by current step", ["All steps"] + STEP_LABELS)
if step_choice != "All steps":
    view = view[view["current_step"].str.capitalize() == step_choice].reset_index(drop=True)

n_flagged_view = int(view["flag_stale"].sum()) if len(view) else 0
st.sidebar.caption(f"{len(view)} orders in view · **{n_flagged_view} flagged to prioritize**")

st.sidebar.markdown("---")
hindsight = st.sidebar.toggle(
    "🔮 Reveal hindsight (actual outcome)",
    value=False,
    help="Off = production mode (true completion not yet known). "
         "On = back-test mode: reveal what actually happened to check the model.",
)

st.sidebar.markdown("---")

if len(view) == 0:
    st.sidebar.warning("No orders match this filter.")
    st.title("No orders match this filter")
    st.info("No in-progress orders match the selected timeframe / step. "
            "Widen the filter (e.g. **All timeframes** / **All steps**).")
    st.stop()

# selection state (index within the FILTERED view)
if "idx" not in st.session_state:
    st.session_state.idx = 0
st.session_state.idx = min(st.session_state.idx, len(view) - 1)

order_ids = view["order_id"].tolist()
picked = st.sidebar.selectbox("Pick an order", order_ids, index=st.session_state.idx)
st.session_state.idx = order_ids.index(picked)

cprev, cnext = st.sidebar.columns(2)
if cprev.button("⬅ Prev", width='stretch'):
    st.session_state.idx = (st.session_state.idx - 1) % len(order_ids)
    st.rerun()
if cnext.button("Next ➡", width='stretch'):
    st.session_state.idx = (st.session_state.idx + 1) % len(order_ids)
    st.rerun()

if st.sidebar.button("🚩 Jump to next flagged", width='stretch'):
    n = len(order_ids)
    for step in range(1, n + 1):
        j = (st.session_state.idx + step) % n
        if view.iloc[j]["flag_stale"] == 1:
            st.session_state.idx = j
            st.rerun()

row = view.iloc[st.session_state.idx]


# ===========================================================================
# MAIN — tabs
# ===========================================================================
tab_order, tab_queue, tab_valid = st.tabs(
    ["🔎 Order Explorer", "🚩 Priority Queue", "📊 Back-test Validation"]
)

# ---------------------------------------------------------------------------
# TAB 1 — Order Explorer
# ---------------------------------------------------------------------------
with tab_order:
    tf = str(row.get("timeframe", "standard"))
    tf_badge, tf_desc, tf_color = TIMEFRAME_META.get(tf, TIMEFRAME_META["standard"])
    rg = str(row.get("delivery_region", ""))
    rg_label, rg_desc, rg_color = REGION_META.get(rg, (rg.capitalize(), "", "#6b7280"))
    st.subheader(f"Order {row['order_id']}  ·  currently in "
                 f"**{row['current_step'].capitalize()}**")
    st.markdown(
        f"<span style='background:{tf_color};color:#fff;padding:3px 10px;"
        f"border-radius:12px;font-weight:600;font-size:13px'>{tf_badge} timeframe</span>"
        f"&nbsp; <span style='color:#9ca3af;font-size:13px'>{tf_desc}</span>"
        f"&nbsp;&nbsp; <span style='background:{rg_color};color:#fff;padding:3px 10px;"
        f"border-radius:12px;font-weight:600;font-size:13px'>🚚 {rg_label}</span>"
        f"&nbsp; <span style='color:#9ca3af;font-size:13px'>{rg_desc}</span>",
        unsafe_allow_html=True,
    )
    render_tracker(int(row["current_step_idx"]))
    st.markdown("---")

    # order details
    st.markdown("#### Order details")
    d1, d2, d3, d4 = st.columns(4)
    d1.metric("Product type", str(row["product_type"]))
    d2.metric("Quantity", int(row["quantity"]))
    d3.metric("Promised days", int(row["promised_days"]))
    dld = float(row["days_left_until_deadline"])
    d4.metric("Days left to deadline", f"{dld:.1f}",
              delta="past due" if dld < 0 else None, delta_color="inverse")

    st.markdown("---")

    # the model's call
    late_prob = float(row["late_prob"])
    flagged = bool(row["flag_stale"])
    pred_rem = float(row["pred_remaining_days"])
    days_stale = float(row["days_in_current_step"])

    st.markdown("#### 🤖 Model call")
    flag_banner(flagged)

    c1, c2, c3 = st.columns(3)
    c1.metric("Predicted remaining days", f"{pred_rem:.1f}")
    c1.caption("Regression model — days until this order finishes.")
    c2.metric("Late probability", f"{late_prob*100:.0f}%")
    c2.caption("Classifier — chance it finishes past the promised date.")
    c3.metric("Days stale (in current step)", f"{days_stale:.1f}")
    c3.caption("How long it has been sitting in the step it's in now.")
    st.progress(min(max(late_prob, 0.0), 1.0))

    # WHY flagged
    st.markdown("#### 🧭 Why the model made this call")
    for emoji, text in build_reasons(row):
        st.markdown(f"{emoji}&nbsp; {text}", unsafe_allow_html=True)

    if flagged:
        st.markdown(
            "<div style='margin-top:12px;padding:12px;border-radius:10px;"
            "background:#78350f;color:#fef3c7;font-weight:600'>"
            "👉 Recommended action: <b>prioritize / expedite this order</b> so it "
            "still hits the promised date.</div>",
            unsafe_allow_html=True,
        )

    # what the model weighs overall (optional artifact)
    if importances is not None:
        with st.expander("📊 What the model weighs overall (feature importances)"):
            st.caption("Global drivers learned during training — not specific to this order.")
            top = importances.set_index("feature")[["clf_importance", "reg_importance"]]
            top = top.sort_values("clf_importance", ascending=False).head(10)
            st.bar_chart(top)

    # hindsight (off in production mode)
    st.markdown("---")
    if hindsight:
        st.markdown("#### 🔮 Hindsight — actual outcome (back-test only)")
        actual_late = int(row["is_late"])
        actual_remaining = float(row["remaining_actual_days"])
        total_days = float(row["total_cycle_days"])
        h1, h2, h3 = st.columns(3)
        h1.metric("Actually late?", "LATE ⏰" if actual_late else "ON TIME ✅")
        h2.metric("Actual remaining days (from here)", f"{actual_remaining:.1f}")
        h3.metric("Actual total cycle days", f"{total_days:.1f}")

        pred_late = int(row["pred_late"])
        correct = pred_late == actual_late
        err = pred_rem - actual_remaining
        verdict = "✅ Model was CORRECT" if correct else "❌ Model was WRONG"
        st.markdown(
            f"**{verdict}** on late/on-time · regression error **{err:+.1f} days** "
            f"(predicted {pred_rem:.1f} vs actual {actual_remaining:.1f})."
        )
    else:
        st.info(
            "🏭 **Production mode** — the true completion time for this in-progress "
            "order hasn't happened yet, so it's hidden. Toggle **Reveal hindsight** "
            "in the sidebar to check the model against the recorded outcome."
        )


# ---------------------------------------------------------------------------
# TAB 2 — Priority Queue (the headline capability: what to prioritize now)
# ---------------------------------------------------------------------------
with tab_queue:
    parts = []
    if tf_choice != "All timeframes":
        parts.append(TIMEFRAME_META[tf_choice][0])
    if step_choice != "All steps":
        parts.append(step_choice)
    scope = " · ".join(parts) if parts else "all in-progress orders"
    st.subheader(f"🚩 Orders to prioritize — {scope}")

    flagged_df = view[view["flag_stale"] == 1].copy()
    q1, q2, q3 = st.columns(3)
    q1.metric("Orders in view", len(view))
    q2.metric("Flagged to prioritize", len(flagged_df))
    q3.metric("Share flagged", f"{(len(flagged_df)/len(view)*100):.0f}%")

    st.caption(
        "These in-progress orders are at risk of missing their promised date. "
        "Ranked most-urgent first so the manufacturing manager can expedite them. "
        "(Actual outcomes are not shown here — this is the live production queue.)"
    )

    # flagged breakdown by timeframe tier
    if len(flagged_df):
        tf_cols = st.columns(len(TIMEFRAME_ORDER))
        for c, t in zip(tf_cols, TIMEFRAME_ORDER):
            badge = TIMEFRAME_META[t][0]
            in_view = int((view["timeframe"] == t).sum())
            flg = int((flagged_df["timeframe"] == t).sum())
            c.metric(f"{badge} flagged", f"{flg}/{in_view}")

    if len(flagged_df) == 0:
        st.success("Nothing flagged in this view — all orders are on track. ✅")
    else:
        flagged_df["days_stale"] = flagged_df["days_in_current_step"]
        flagged_df["late_%"] = (flagged_df["late_prob"] * 100).round(0)
        flagged_df["why"] = flagged_df.apply(top_reason, axis=1)
        flagged_df["tf_badge"] = flagged_df["timeframe"].map(lambda t: TIMEFRAME_META.get(t, ("—",))[0])
        flagged_df["region_lbl"] = flagged_df["delivery_region"].map(
            lambda r: REGION_META.get(r, (str(r).capitalize(),))[0])
        flagged_df["current_step"] = flagged_df["current_step"].str.capitalize()
        flagged_df = flagged_df.sort_values(
            ["late_prob", "days_left_until_deadline"], ascending=[False, True]
        )
        show = flagged_df[[
            "order_id", "tf_badge", "product_type", "region_lbl", "quantity", "current_step",
            "days_stale", "days_left_until_deadline", "pred_remaining_days",
            "late_%", "why",
        ]].rename(columns={
            "order_id": "Order", "tf_badge": "Timeframe", "product_type": "Product",
            "region_lbl": "Region", "quantity": "Qty", "current_step": "Current step",
            "days_stale": "Days stale", "days_left_until_deadline": "Days left",
            "pred_remaining_days": "Pred. remaining", "late_%": "Late %", "why": "Top reason",
        })
        st.dataframe(
            show.round(1), width='stretch', height=460, hide_index=True,
        )


# ---------------------------------------------------------------------------
# TAB 3 — Back-test validation (here we ARE allowed to know actuals)
# ---------------------------------------------------------------------------
with tab_valid:
    st.subheader("📊 Back-test validation")
    st.caption(
        f"Unlike the live board, this tab uses the **full {len(scored_test)}-order "
        "held-out test set** with recorded outcomes to show how trustworthy the flags "
        "are. This is evaluation, not production."
    )

    n = len(scored_test)
    actual_late = int(scored_test["is_late"].sum())
    flagged_n = int(scored_test["flag_stale"].sum())
    acc = float((scored_test["pred_late"] == scored_test["is_late"]).mean())
    mae = float((scored_test["pred_remaining_days"] - scored_test["remaining_actual_days"]).abs().mean())
    # recall of the stale flag = of truly-late orders, how many did we flag
    truly_late = scored_test[scored_test["is_late"] == 1]
    catch_rate = float((truly_late["flag_stale"] == 1).mean()) if len(truly_late) else 0.0

    m1, m2, m3, m4 = st.columns(4)
    m1.metric("Test orders", n)
    m2.metric("Actually late", f"{actual_late} ({actual_late/n*100:.0f}%)")
    m3.metric("Flagged stale", f"{flagged_n} ({flagged_n/n*100:.0f}%)")
    m4.metric("Late-class accuracy", f"{acc*100:.0f}%")
    m1.caption("One in-progress snapshot per order.")
    m2.caption("True outcome from the data.")
    m3.caption("What the model would prioritize.")
    m4.caption("Predicted late vs actually late.")

    m5, m6 = st.columns(2)
    m5.metric("Stale-flag catch rate (recall on late)", f"{catch_rate*100:.0f}%")
    m5.caption("Of orders that truly finished late, share the flag caught.")
    m6.metric("Regression MAE", f"{mae:.2f} days")
    m6.caption("Avg error of the predicted-remaining-days model.")

    st.markdown("---")
    st.markdown("#### Confusion — predicted late vs actually late")
    cm = pd.crosstab(
        scored_test["is_late"].map({0: "on_time", 1: "late"}).rename("Actual"),
        scored_test["pred_late"].map({0: "on_time", 1: "late"}).rename("Predicted"),
    )
    st.dataframe(cm, width='stretch')

    st.markdown("#### Capability by step — where the model catches late orders")
    rows = []
    for s in STEPS:
        sub = scored_test[scored_test["current_step"] == s]
        if len(sub) == 0:
            continue
        late_sub = sub[sub["is_late"] == 1]
        rows.append({
            "Step": s.capitalize(),
            "Orders": len(sub),
            "Actually late": int(sub["is_late"].sum()),
            "Catch rate": f"{(late_sub['flag_stale']==1).mean()*100:.0f}%" if len(late_sub) else "—",
            "MAE (days)": round((sub["pred_remaining_days"] - sub["remaining_actual_days"]).abs().mean(), 2),
        })
    st.dataframe(pd.DataFrame(rows), width='stretch', hide_index=True)
    st.caption("Earlier steps are harder (less has happened), so catch rate usually "
               "climbs as an order moves down the line.")

    st.markdown("#### Predicted vs actual remaining days")
    scatter_df = scored_test[["remaining_actual_days", "pred_remaining_days"]].rename(
        columns={"remaining_actual_days": "actual", "pred_remaining_days": "predicted"}
    )
    st.scatter_chart(scatter_df, x="actual", y="predicted", height=340)

    if importances is not None:
        st.markdown("#### What the model weighs overall")
        imp = importances.set_index("feature")[["clf_importance", "reg_importance"]]
        imp = imp.sort_values("clf_importance", ascending=False).head(12)
        st.bar_chart(imp)
        st.caption("clf_importance drives the late flag · reg_importance drives the "
                   "remaining-days estimate.")

    st.markdown("#### Full scored test set")
    show_cols = [
        "order_id", "product_type", "delivery_region", "quantity", "current_step",
        "days_left_until_deadline", "pred_remaining_days", "late_prob",
        "flag_stale", "is_late", "remaining_actual_days", "total_cycle_days",
    ]
    st.dataframe(
        scored_test[show_cols].round(2).sort_values("late_prob", ascending=False),
        width='stretch', height=340, hide_index=True,
    )
