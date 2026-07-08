"""
One-off generator: turn the 30-order demo board (current_orders.csv) into a
seed file the Node app loads as real Products, carrying each order's verbatim
model feature snapshot (Option A — faithful scores).

Writes ../src/seed_stall_orders.json. Re-run after regenerating the demo board.
"""

import json
import pandas as pd
from faker import Faker

from stale_order_prototype import STEPS

Faker.seed(2024)
fake = Faker()

# Curated 15-order demo subset — a balanced spread so late / moderately-late /
# on-time are all clearly represented (and stages vary across the pipeline).
# Picked from the model's own scores on current_orders.csv. Set to None to seed
# the full 30-order board instead.
# Chosen to sample the model's late-probability range as evenly as the (bimodal)
# XGBoost classifier allows — a smooth spread from ~2% up to ~99% with only one
# near-certain order, instead of a pile of 100%s. Late-% shown alongside:
SELECTED_ORDER_IDS = [
    "CUR-002",  #  ~2%   on time
    "CUR-029",  #  ~4%   on time
    "CUR-011",  #  ~9%   on time
    "CUR-012",  # ~15%   on time
    "CUR-008",  # ~21%   on time
    "CUR-023",  # ~37%   on track (predicted to just make it)
    "CUR-004",  # ~49%   on track (right on the edge)
    "CUR-006",  # ~54%   on track (predicted to just make it)
    "CUR-025",  # ~56%   prioritize (predicted slight overshoot)
    "CUR-014",  # ~67%   prioritize
    "CUR-001",  # ~70%   prioritize
    "CUR-007",  # ~86%   prioritize
    "CUR-009",  # ~89%   prioritize
    "CUR-024",  # ~91%   prioritize
    "CUR-005",  # ~99%   prioritize (clearly late)
]

# timeframe tier -> app PriorityLevel
TIER_TO_PRIORITY = {"low": "low", "standard": "normal", "high": "high", "rush": "rush"}

SPEC_TEMPLATES = {
    "standard": [
        "Standard cast plaques (batch)", "Zinc-alloy brackets", "Aluminium name plates",
        "Standard trophy bases", "Cast iron fixtures", "Galvanised mounting kits",
    ],
    "custom": [
        "Custom bronze relief panel", "Bespoke heritage marker", "Custom sculpted emblem",
        "Made-to-order memorial plaque", "Custom architectural casting", "One-off award statuette",
    ],
}

SNAPSHOT_COLS = (
    ["order_id", "current_step", "current_step_idx", "days_in_current_step",
     "days_left_until_deadline", "quantity", "promised_days", "snapshot_dow",
     "product_type", "delivery_region"]
    + [f"days_spent_{s}" for s in STEPS]
)


def main():
    df = pd.read_csv("current_orders.csv")
    if SELECTED_ORDER_IDS:
        order = {oid: i for i, oid in enumerate(SELECTED_ORDER_IDS)}
        df = df[df["order_id"].isin(order)].copy()
        df = df.sort_values("order_id", key=lambda s: s.map(order)).reset_index(drop=True)
    records = []

    for i, r in df.iterrows():
        ptype = str(r["product_type"])
        cur_idx = int(r["current_step_idx"])
        days_in_current = float(r["days_in_current_step"])

        # cumulative elapsed before each step (completed steps use their duration)
        spent = [float(r[f"days_spent_{s}"]) for s in STEPS]
        elapsed_before = [sum(spent[:k]) for k in range(len(STEPS))]
        created_days_ago = elapsed_before[cur_idx] + days_in_current

        # per-stage entered/completed offsets (days ago), uppercase stage keys
        stage_offsets = {}
        for k in range(cur_idx + 1):
            entered = created_days_ago - elapsed_before[k]
            if k < cur_idx:
                completed = created_days_ago - elapsed_before[k + 1]
                stage_offsets[STEPS[k].upper()] = {
                    "enteredDaysAgo": round(entered, 4),
                    "completedDaysAgo": round(completed, 4),
                }
            else:
                stage_offsets[STEPS[k].upper()] = {
                    "enteredDaysAgo": round(days_in_current, 4),
                }

        snapshot = {c: (r[c].item() if hasattr(r[c], "item") else r[c]) for c in SNAPSHOT_COLS}
        # normalise numpy types to native for clean JSON
        snapshot["current_step_idx"] = int(snapshot["current_step_idx"])
        snapshot["quantity"] = int(snapshot["quantity"])
        snapshot["promised_days"] = int(snapshot["promised_days"])
        snapshot["snapshot_dow"] = int(snapshot["snapshot_dow"])

        records.append({
            "id": str(r["order_id"]),
            "clientName": fake.company(),
            "specs": f"{SPEC_TEMPLATES[ptype][i % len(SPEC_TEMPLATES[ptype])]} "
                     f"(x{int(r['quantity'])})",
            "priority": TIER_TO_PRIORITY.get(str(r["timeframe"]), "normal"),
            "productType": ptype,
            "deliveryRegion": str(r["delivery_region"]),
            "quantity": int(r["quantity"]),
            "promisedDays": int(r["promised_days"]),
            "currentStage": STEPS[cur_idx].upper(),
            "createdDaysAgo": round(created_days_ago, 4),
            "daysLeft": round(float(r["days_left_until_deadline"]), 4),
            "stageOffsets": stage_offsets,
            "modelSnapshot": snapshot,
        })

    out_path = "../src/seed_stall_orders.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(records, f, indent=2)
    print(f"Wrote {len(records)} seed orders to {out_path}")


if __name__ == "__main__":
    main()
