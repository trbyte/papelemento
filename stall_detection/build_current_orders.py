"""
Build a small, curated DEMO board of CURRENT (in-progress) orders.

Produces current_orders.csv — exactly 30 orders the monitor is "overseeing"
right now, each frozen mid-process and tagged with a TIMEFRAME tier that
describes how tight its promised deadline is:

    low       flexible deadline — can be delayed a bit  (lots of slack)
    standard  normal promised turnaround
    high      tight deadline — high priority             (little slack)
    rush      most urgent — deadline squeezed hardest

Product types are standard / custom; each order also has a delivery region
(luzon / visayas / mindanao) whose shipping leg is folded into the deadline.
The tier scales the promised turnaround, so tighter tiers produce more
"prioritize" flags — giving the demo a realistic spread.

Reuses sample_step_duration / STEPS / build_snapshot_features and the
BUILD_SLA / DELIVERY constants from the prototype so features and timing match
the trained models exactly.

Run (after train_models.py):
    python build_current_orders.py
"""

import numpy as np
import pandas as pd
from faker import Faker

from stale_order_prototype import (
    STEPS, PRODUCT_TYPES, REGIONS, BUILD_SLA, DELIVERY, TIMEFRAME_FACTOR,
    sample_step_duration, build_snapshot_features,
)

N_ORDERS = 30
DEMO_SEED = 123

# how many of each tier in the 30-order board (shared factors come from the
# prototype so the board matches how the model was trained)
TIER_PLAN = ["low"] * 8 + ["standard"] * 10 + ["high"] * 8 + ["rush"] * 4


def main():
    np.random.seed(DEMO_SEED)
    Faker.seed(DEMO_SEED)
    fake = Faker()

    tiers = TIER_PLAN.copy()
    np.random.shuffle(tiers)

    rows = []
    for i, tier in enumerate(tiers):
        product_type = np.random.choice(PRODUCT_TYPES, p=[0.6, 0.4])
        region = np.random.choice(REGIONS, p=[0.45, 0.30, 0.25])
        quantity = max(int(np.random.gamma(shape=2.0, scale=15)), 1)
        sales_start = fake.date_time_between(start_date="-22d", end_date="-3d")

        # walk the 7 build steps to get a full (hidden) timeline
        current_time = sales_start
        durs = {}
        for step in STEPS:
            dur = sample_step_duration(step, product_type, current_time.weekday())
            durs[f"dur_{step}"] = dur
            current_time = current_time + pd.Timedelta(days=dur)
        build_days = (current_time - sales_start).total_seconds() / 86400.0

        # delivery leg folded into the deadline
        d_low, d_high, d_sla = DELIVERY[region]
        delivery_days = float(np.random.uniform(d_low, d_high))
        completion_time = current_time + pd.Timedelta(days=delivery_days)
        total_cycle_days = build_days + delivery_days

        base_promise = BUILD_SLA[product_type] + d_sla
        promised_days = max(int(round(base_promise * TIMEFRAME_FACTOR[tier])), 3)
        expected_delivery = sales_start + pd.Timedelta(days=promised_days)
        is_late = int(total_cycle_days > promised_days)

        rows.append({
            "order_id": f"CUR-{i:03d}",
            "product_type": product_type,
            "delivery_region": region,
            "timeframe": tier,
            "quantity": quantity,
            "sales_start": sales_start,
            "expected_delivery": expected_delivery,
            "promised_days": promised_days,
            "delivery_days": delivery_days,
            "actual_completion": completion_time,
            "total_cycle_days": total_cycle_days,
            "is_late": is_late,
            **durs,
        })

    orders = pd.DataFrame(rows)

    # Freeze each order at ONE in-progress checkpoint (random step / point).
    np.random.seed(DEMO_SEED + 7)
    snaps = build_snapshot_features(orders)
    one = snaps.groupby("order_id", group_keys=False).sample(n=1, random_state=DEMO_SEED)
    one = one.merge(
        orders[["order_id", "timeframe", "total_cycle_days"]],
        on="order_id", how="left",
    ).reset_index(drop=True)

    one.to_csv("current_orders.csv", index=False)

    print(f"Saved current_orders.csv — {len(one)} live in-progress orders")
    print("\nTimeframe mix:")
    print(one["timeframe"].value_counts().reindex(["low", "standard", "high", "rush"]).to_string())
    print("\nProduct / region mix:")
    print(one["product_type"].value_counts().to_string())
    print(one["delivery_region"].value_counts().to_string())
    print("\nCurrently sitting in:")
    print(one["current_step"].value_counts().to_string())


if __name__ == "__main__":
    main()
