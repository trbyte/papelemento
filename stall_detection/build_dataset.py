"""
TASK 1 — Build and split the mock dataset (sanitized schema).

Generates a fresh, consistent dataset of >= 2000 completed orders using the
current generate_mock_orders() rules:
  - product types: standard (~1-2 wk build) and custom (~2-3 wk build)
  - delivery region: luzon / visayas / mindanao, each with its own shipping leg
    folded into the promised deadline (dispatch point assumed in Mindanao)

NOTE: the legacy mock_completed_orders.csv (original 500 rows) used the removed
'large'/'rush' product types and predates the delivery dimension, so it is NOT
merged here — it is schema-incompatible. It is left on disk untouched.

Splits 80/20 stratified by is_late and writes train_orders.csv / test_orders.csv.

Run:
    python build_dataset.py
"""

import numpy as np
from sklearn.model_selection import train_test_split

from stale_order_prototype import generate_mock_orders, RANDOM_SEED

TARGET_TOTAL = 2100          # >= 2000 total completed orders


def main():
    np.random.seed(RANDOM_SEED)

    print(f"Generating {TARGET_TOTAL} mock orders under the sanitized schema "
          f"(standard/custom + luzon/visayas/mindanao delivery)...")
    orders = generate_mock_orders(TARGET_TOTAL)

    print(f"\nCombined dataset: {len(orders)} completed orders")
    print(f"Overall late rate: {orders['is_late'].mean() * 100:.1f}%")
    print("\nProduct-type mix:")
    print(orders["product_type"].value_counts().to_string())
    print("\nDelivery-region mix:")
    print(orders["delivery_region"].value_counts().to_string())

    # 80/20 split, stratified by is_late so both sets keep a realistic mix.
    train_df, test_df = train_test_split(
        orders,
        test_size=0.20,
        random_state=RANDOM_SEED,
        stratify=orders["is_late"],
    )
    train_df = train_df.reset_index(drop=True)
    test_df = test_df.reset_index(drop=True)

    train_df.to_csv("train_orders.csv", index=False)
    test_df.to_csv("test_orders.csv", index=False)

    print("\nSaved train_orders.csv and test_orders.csv")
    print(f"  train: {len(train_df):>5} orders | late rate {train_df['is_late'].mean()*100:5.1f}%")
    print(f"  test:  {len(test_df):>5} orders | late rate {test_df['is_late'].mean()*100:5.1f}%")


if __name__ == "__main__":
    main()
