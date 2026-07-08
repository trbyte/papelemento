"""
Plain-language "why is this order flagged?" reasons.

Extracted from app.py so both the Streamlit UI and the FastAPI scoring service
can build the same human-readable explanations without importing streamlit.
Pure functions over a scored order row/dict — no UI or model dependencies.
"""

from stale_order_prototype import STEPS, DELIVERY, FLAG_PROB_THRESHOLD

# base per-step duration (from stale_order_prototype.sample_step_duration) —
# used only to phrase "ran long" reasons in plain language.
STEP_BASE_DAYS = {
    "sales": 1.0, "pddaf": 3.0, "molding": 2.0, "casting": 2.5,
    "production": 3.0, "painting": 1.5, "packing": 1.0,
}


def build_reasons(row) -> list:
    """Return a list of (emoji, text) reasons that explain the model's call.

    `row` may be a pandas Series or a plain dict — anything indexable by the
    feature keys below.
    """
    reasons = []
    cur = str(row["current_step"]).capitalize()
    dstep = float(row["days_in_current_step"])
    dleft = float(row["days_left_until_deadline"])
    pred = float(row["pred_remaining_days"])
    prob = float(row["late_prob"])
    ptype = str(row["product_type"])
    dow = int(row["snapshot_dow"])

    # deadline pressure — the core driver
    if dleft < 0:
        reasons.append(("🔴", f"Already {abs(dleft):.1f} days past the promised date."))
    elif pred > dleft:
        reasons.append(("⏳", f"Needs ~{pred:.1f} more days, but only {dleft:.1f} left "
                              f"before the promised date."))
    else:
        reasons.append(("✅", f"On pace: predicted to finish with "
                              f"{dleft - pred:.1f} days to spare."))

    # model's late probability (relative to the flag line)
    line = int(FLAG_PROB_THRESHOLD * 100)
    if prob >= FLAG_PROB_THRESHOLD:
        reasons.append(("📈", f"Late probability {prob*100:.0f}% — at/above the {line}% flag line."))
    else:
        reasons.append(("📉", f"Late probability {prob*100:.0f}% — below the {line}% flag line."))

    # step-level signals
    pddaf_days = float(row["days_spent_pddaf"])
    if pddaf_days > STEP_BASE_DAYS["pddaf"] + 2:
        reasons.append(("🧾", f"The pddaf approval step already took {pddaf_days:.1f} days "
                              f"— that step is the known bottleneck."))
    if dstep > STEP_BASE_DAYS.get(row["current_step"], 2.0) * 1.8:
        reasons.append(("🛑", f"Been sitting {dstep:.1f} days in {cur} — running long for this step."))

    # product-type effects (the structural causes the model learned)
    if ptype == "custom":
        reasons.append(("🎨", "Custom product — molding & painting run longer (~2–3 week build)."))
    elif ptype == "standard":
        reasons.append(("📦", "Standard product — ~1–2 week build."))

    # delivery leg (region shipping folded into the deadline)
    region = str(row.get("delivery_region", ""))
    if region in DELIVERY:
        _, _, sla = DELIVERY[region]
        reasons.append(("🚚", f"{region.capitalize()} delivery — ~{sla} day shipping leg "
                              f"after packing counts toward the deadline."))

    # weekend stall
    if dow in (4, 5):
        reasons.append(("📅", "Caught near Fri/Sat — steps started here tend to stall over the weekend."))

    return reasons


def top_reason(row) -> str:
    """One-line headline reason for tables."""
    dleft = float(row["days_left_until_deadline"])
    pred = float(row["pred_remaining_days"])
    prob = float(row["late_prob"])
    if dleft < 0:
        return f"Past due by {abs(dleft):.1f}d"
    if pred > dleft:
        return f"Needs {pred:.1f}d, only {dleft:.1f}d left"
    if prob >= FLAG_PROB_THRESHOLD:
        return f"Late prob {prob*100:.0f}%"
    return "On pace"
