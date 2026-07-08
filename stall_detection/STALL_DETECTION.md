# Stall Detection — Proactive Late-Order Prediction with XGBoost

| | |
|---|---|
| **Status** | 🟢 Implemented (Tier‑1 prototype, mock data) |
| **Audience** | Engineers & reviewers evaluating the ML module and its integration |
| **Purpose** | Explain *why* this approach, *how* the data/model were built, and *how each parameter is derived* — enough to defend it in review |
| **Source of truth** | The code in this `stall_detection/` folder and [`src/server_db.ts`](../src/server_db.ts). **Where this doc and the code disagree, the code wins and the doc is the bug.** |
| **Related** | [README.md](../README.md) → "Stall Detection Module" · the Streamlit monitor [`stall_detection/app.py`](app.py) |

**Maturity legend:** 🟢 Implemented (in code, tested) · 🟡 Partial (gap named inline) · 🔵 Planned (roadmap, not built).

---

## Table of contents

1. [What it does & why we built it this way](#1-what-it-does--why-we-built-it-this-way)
2. [Big picture](#2-big-picture)
3. [Why XGBoost, and why two models](#3-why-xgboost-and-why-two-models)
4. [The mock data — how it was generated](#4-the-mock-data--how-it-was-generated)
5. [Data prep — from completed orders to training rows](#5-data-prep--from-completed-orders-to-training-rows)
6. [Feature reference — how each parameter is derived](#6-feature-reference--how-each-parameter-is-derived)
7. [Training](#7-training)
8. [Testing & evidence](#8-testing--evidence)
9. [Serving & app integration](#9-serving--app-integration)
10. [The stale flag — the fused decision](#10-the-stale-flag--the-fused-decision)
11. [Code map](#11-code-map)
12. [Limitations & roadmap](#12-limitations--roadmap)

---

## 1. What it does & why we built it this way

Papelemento previously shipped a **heuristic** AI Watchdog: it flagged an order once it had *already* sat >48h in a stage, was *already* overdue, or tripped a simple remaining‑stages‑vs‑days rule. Those were **reactive** — they fired when the problem was already visible. **That watchdog has been removed.** This model is now the **single source of notifications** across the whole app (header bell, manager banner, flagged‑orders feed, pipeline dots, per‑order banner) — see [README.md](../README.md) → "Notifications — Stall Detection is the single source".

The stall‑detection module is the **proactive** replacement. Given an order's *current* position in the 7‑stage pipeline (which step, how long it's been there, how long each prior step took, product type, quantity, region, days left to the promised date), it predicts **before** the deadline slips:

- **how many days remain** until the order finishes (regression), and
- **the probability it finishes late** (classification),

then fuses them into a single **"prioritize / on‑track"** call a manufacturing manager can act on today.

> **This is a Tier‑1 implementation.** It is a working, tested model trained on **synthetic** data with deliberately learnable structure. It demonstrates the capability end‑to‑end (data → model → API → dashboard) and is designed so the mock dataset can later be swapped for a real order export without changing the model code — see [`build_dataset.py`](build_dataset.py) ("swapped out for a real export from your database later").

**Acceptance signal (met):** every in‑progress order in the app's *Stall Detection* tab shows `predicted_remaining_days`, `late_probability`, a flag, and a plain‑language reason; scores match the standalone Streamlit monitor exactly.

---

## 2. Big picture

```mermaid
flowchart LR
  subgraph offline["Offline — build & train (one-time)"]
    G["generate_mock_orders()<br/>synthetic completed orders"] --> DS["build_dataset.py<br/>2100 orders → 80/20 split"]
    DS --> TR["train_orders.csv (1680)"]
    DS --> TE["test_orders.csv (420)"]
    TR --> SNAP["build_snapshot_features()<br/>7 checkpoints per order"]
    SNAP --> FIT["train_models.py<br/>XGBRegressor + XGBClassifier"]
    FIT --> PKL["reg_model.pkl · clf_model.pkl · feature_cols.pkl"]
  end

  subgraph online["Online — serving"]
    PKL --> SVC["scoring_service.py<br/>FastAPI POST /score"]
    APP["React module<br/>(Stall Detection tab)"] --> API["Node: GET /api/stall/scores"]
    API -->|"snapshots"| SVC
    SVC -->|"pred, prob, flag, reasons"| API
  end
```

*Two lifecycles:* the **offline** path (left) is run by hand to produce the three `.pkl` artifacts; the **online** path (right) loads them and scores live orders on every dashboard poll. The app never retrains at runtime.

---

## 3. Why XGBoost, and why two models

**Why gradient‑boosted trees (XGBoost):**

- The signal is **tabular and non‑linear with interactions** — e.g. "custom product *and* stuck in molding *near a weekend*" compounds delay. Gradient‑boosted trees capture these interactions without hand‑engineered cross terms; a linear model would miss them.
- The features mix **numeric** (days, counts) and **one‑hot categoricals** (product type, region) — trees handle the mix natively with no scaling.
- It is **strong on small/medium tabular data**, fast to train and to serve (millisecond `predict`), and exposes **feature importances** used directly by the UI's "what the model weighs" view ([`feature_importances.csv`](feature_importances.csv)).

**Why two models, not one:** the two questions have different targets and different actions.

| Model | Type | Target | Answers |
|---|---|---|---|
| `reg_model` | `XGBRegressor` | `remaining_actual_days` (continuous) | "*How much longer* until it's done?" |
| `clf_model` | `XGBClassifier` | `is_late` (0/1) | "*Will it be late?* (with what confidence)" |

Keeping them separate means a manager sees both the **magnitude** (days of overrun) and the **risk** (probability), and the flag can trip on *either* signal (§10). Source: [`stale_order_prototype.py:260-318`](stale_order_prototype.py#L260-L318).

---

## 4. The mock data — how it was generated

There is no historical dataset yet, so the pipeline **synthesizes** completed orders with *intentional, learnable structure* — not random noise — so the model has real patterns to learn. Generator: [`generate_mock_orders()`](stale_order_prototype.py#L124-L177); per‑step timing: [`sample_step_duration()`](stale_order_prototype.py#L79-L121).

**Each synthetic order is walked through all 7 build steps**, sampling a duration per step from a gamma distribution with these baked‑in effects:

| Effect | Rule (code) | Why it's there |
|---|---|---|
| Per‑step base time | `base` days per step; `pddaf` = 3.0 (highest) | PDDAF (approvals/paperwork) is the designed **bottleneck** |
| Per‑step noise | `noise_scale`; `pddaf` = 1.8 (noisiest) | Makes PDDAF hard to predict without ML |
| Custom products run long | `duration *= 1.5`, and `*1.4` more for molding/painting | Structural cause the model can learn |
| Weekend stall | if step starts Fri/Sat, `+ uniform(0.5, 2.0)` days | Realistic calendar effect (`snapshot_dow` feature) |

**Deadline construction (this is what creates genuine lateness):**

```
promised_days = round( (BUILD_SLA[product_type] + delivery_SLA[region]) × TIMEFRAME_FACTOR[tier] )
is_late       = total_cycle_days > promised_days
```

- `BUILD_SLA`: standard **11** days, custom **18** days. ([`:46`](stale_order_prototype.py#L46))
- `DELIVERY` leg (dispatch assumed in Mindanao): luzon `(4–6d, SLA 5)`, visayas `(3–4.5d, SLA 4)`, mindanao `(0.5–1.5d, SLA 1)`. ([`:51-55`](stale_order_prototype.py#L51-L55))
- `TIMEFRAME_FACTOR`: low **1.40**, standard **1.00**, high **0.82**, rush **0.72** — scales the promise; tighter tiers miss more often. ([`:62`](stale_order_prototype.py#L62))

The promise is set *at sales time* from SLAs, while the actual build/delivery is sampled independently — the gap between them is what makes ~58% of orders late, giving the classifier a balanced target.

**Volume:** [`build_dataset.py`](build_dataset.py) generates **2100** orders and does an **80/20 stratified split** (by `is_late`) → **1680** train / **420** test orders (verified row counts). The legacy `mock_completed_orders.csv` (500 rows, old schema) is intentionally *not* merged — it predates the region dimension.

---

## 5. Data prep — from completed orders to training rows

A completed order isn't a training row. The key idea (**snapshot simulation**) is to turn each finished order into **7 rows**, one per "what would we have seen if we checked on it while it sat in step S." This mirrors the production use case: score an *in‑progress* order. Source: [`build_snapshot_features()`](stale_order_prototype.py#L186-L236).

```mermaid
flowchart LR
  O["1 completed order<br/>(known full timeline)"] --> S0["snapshot @ sales"]
  O --> S1["snapshot @ pddaf"]
  O --> S2["snapshot @ molding"]
  O --> S3["… casting …"]
  O --> S6["snapshot @ packing"]
  S0 & S1 & S2 & S3 & S6 --> R["7 training rows<br/>features + 2 targets each"]
```

For each snapshot the simulator:

1. Picks a random point `frac_through ∈ [0.3, 1.0]` of the current step → `days_in_current_step`.
2. Computes `days_left_until_deadline` = `expected_delivery − snapshot_time`.
3. Records `days_spent_<step>` for every step: the real duration for **completed** prior steps, the partial for the **current** step, `0` for **future** steps.
4. Sets the two targets: `remaining_actual_days` = `total_cycle_days − elapsed_at_snapshot` (regression), and `is_late` carried from the order (classification).

Result: **1680 × 7 = 11 760** train snapshots and **420 × 7 = 2 940** test snapshots.

> 🟡 **Leakage note (by design, documented):** the *training* snapshot's `days_in_current_step` is derived from the same sampled timeline as its target. This is acceptable for a Tier‑1 synthetic demo — the honest evaluation is the **held‑out test orders** (§8), whose timelines were never seen in training. On real data this stops being a concern because snapshots come from live observation, not a known future.

---

## 6. Feature reference — how each parameter is derived

The model consumes **18 features** (`feature_cols.pkl`), assembled by [`prepare_model_inputs()`](stale_order_prototype.py#L242-L257). Categorical columns are one‑hot encoded (`pd.get_dummies`, prefixes `ptype_`/`region_`).

| Feature | Type | Derivation (training) | Derivation (live app) |
|---|---|---|---|
| `current_step_idx` | int 0–6 | index of the step being checked | `STAGES.indexOf(currentStage)` |
| `days_in_current_step` | float | `dur × frac_through` | now − `stageTimestamps[currentStage].enteredAt` |
| `days_left_until_deadline` | float | `expected_delivery − snapshot_time` | `targetDeliveryDate − now` |
| `quantity` | int | order quantity | `product.quantity` (default 50) |
| `promised_days` | int | `(BUILD_SLA+delivery_SLA)×factor` | stored, or `targetDeliveryDate − createdAt` |
| `snapshot_dow` | int 0–6 | `snapshot_time.weekday()` (Mon=0) | `(jsDate.getDay()+6)%7` — converts JS Sun=0 → Python Mon=0 |
| `days_spent_{sales…packing}` | float ×7 | real dur (past) / partial (current) / 0 (future) | derived from consecutive `stageTimestamps` entries |
| `ptype_custom`, `ptype_standard` | 0/1 | one‑hot of `product_type` | one‑hot of `product.productType` |
| `region_luzon/visayas/mindanao` | 0/1 | one‑hot of `delivery_region` | one‑hot of `product.deliveryRegion` |

The **live‑app derivation** lives in [`deriveSnapshot()` / `productSnapshot()`](../src/server_db.ts) (`src/server_db.ts`). The `snapshot_dow` timezone/convention conversion is the one non‑obvious mapping — JS `getDay()` is Sunday‑0 while the model was trained on Python `weekday()` (Monday‑0), so the Node mapper applies `(getDay()+6)%7`.

**What the model actually weighs** ([`feature_importances.csv`](feature_importances.csv)):

| Rank | Regression (remaining days) | Classification (late prob) |
|---|---|---|
| 1 | `current_step_idx` (0.24) | `days_left_until_deadline` (0.13) |
| 2 | `days_spent_production` (0.20) | `promised_days` (0.12) |
| 3 | `days_spent_casting` (0.20) | `current_step_idx` (0.12) |
| 4 | `ptype_custom` (0.10) | `days_spent_production` (0.10) |

This is a sanity check, not a coincidence: *how far along* and *how long the heavy steps took* drive the remaining‑time estimate, while *how much deadline slack exists* drives the late‑risk — exactly the causal structure baked into the generator (§4).

---

## 7. Training

Driver: [`train_models.py`](train_models.py) (reuses the prototype's prep + fit logic). It trains **only** on `train_orders.csv` and evaluates on `test_orders.csv` (no leakage across the split).

**Both models use identical, deliberately conservative hyperparameters** ([`train_models.py:98-101,127-131`](train_models.py#L98-L131)):

```python
n_estimators = 300      # enough trees given the low learning rate
max_depth    = 4        # shallow → captures interactions, resists overfitting on synthetic data
learning_rate= 0.05     # slow, stable boosting
subsample    = 0.8      # row subsampling per tree (regularization)
colsample_bytree = 0.8  # feature subsampling per tree (regularization)
random_state = 42       # reproducible artifacts
# classifier only:
eval_metric  = "logloss"
```

`max_depth=4` + `subsample/colsample=0.8` are the anti‑overfitting choices: shallow trees plus row/feature subsampling keep the model from memorizing the synthetic noise, which matters because the data is generated, not observed.

**Outputs (saved to disk):** `reg_model.pkl`, `clf_model.pkl`, `feature_cols.pkl` (the frozen feature order — the serving path reindexes to it), plus `feature_importances.csv` and `test_snapshots.csv` (one snapshot per test order, for the Streamlit visualization).

---

## 8. Testing & evidence

All figures below come from a **single deterministic** evaluation (`RANDOM_SEED = 42`) of the **saved** models (the exact `.pkl` files the app serves) against the **420 held‑out test orders → 2 940 snapshots** (late rate 57.9%). Snapshot metrics are seed‑dependent because the check‑in point is sampled; fix the seed to reproduce.

**Regression — remaining days:**

| Metric | Value |
|---|---|
| XGBoost MAE | **2.06 days** |
| Naive baseline MAE (per‑step mean remaining) | 2.89 days |
| **Improvement over baseline** | **28.9% lower error** |

**Classification — will it be late:**

| Metric | Value | Meaning |
|---|---|---|
| ROC‑AUC | **0.940** | ranking quality across all thresholds |
| Precision | 0.870 | of orders predicted late, share actually late |
| Recall | 0.897 | of truly‑late orders, share caught |
| F1 | 0.883 | harmonic mean |

Confusion matrix (rows = actual, cols = predicted, threshold 0.5):

```
              pred on_time   pred late
actual on_time     1011         228
actual late         176        1525
```

**Stale‑flag catch rate** (the *product* metric — of orders that truly finished late, how many the fused flag would have surfaced early, with the current `FLAG_BUFFER_DAYS = 0`): **93.7%**.

The classifier clears a naive baseline by a wide margin (AUC 0.94), and the regressor cuts remaining‑time error ~29% below "just guess the average for this step" — the concrete "why ML beats a heuristic here."

---

## 9. Serving & app integration

```mermaid
sequenceDiagram
  autonumber
  participant UI as React (Stall tab)
  participant API as Node /api/stall/scores
  participant SVC as FastAPI /score
  participant M as XGBoost models
  UI->>API: GET /api/stall/scores
  API->>API: buildSnapshots(getProducts())
  API->>SVC: POST /score { orders: [...] }
  SVC->>M: reg.predict / clf.predict_proba
  M-->>SVC: pred, prob
  SVC-->>API: { pred, late_prob, flag, reasons }
  API-->>UI: { available, scores[] }
```

- **Sidecar** — [`scoring_service.py`](scoring_service.py) loads the three `.pkl` files **once** at startup and exposes `POST /score` (batch). It reuses the exact `score_live_order` math and [`reasons.py`](reasons.py), so API scores equal Streamlit scores.
- **Backend** — Node `GET /api/stall/scores` ([`server.ts`](../server.ts)) builds snapshots from the in‑progress products, proxies to the sidecar, and **fails soft**: if the sidecar is unreachable it returns `{ available: false, scores: [] }` and the UI shows an "offline" banner rather than crashing.
- **Which orders are scored** — [`buildSnapshots()`](../src/server_db.ts): in‑progress orders that carry model attributes (the seeded demo set, which stores a verbatim `modelSnapshot`, plus any order created in‑app). Legacy workflow seed lots are excluded.
- **Demo faithfulness (Option A)** — the 15 curated demo orders carry their exact feature row from `current_orders.csv`, so their scores reproduce the standalone monitor bit‑for‑bit; app‑created orders are scored from features *derived* live from stage timestamps (§6).

---

## 10. The stale flag — the fused decision

The flag is **not** a third model — it's a rule over the two model outputs ([`scoring_service.py`](scoring_service.py), constants in [`stale_order_prototype.py:70-71`](stale_order_prototype.py#L70-L71)):

```python
flag_as_stale = (
    late_probability >= FLAG_PROB_THRESHOLD          # 0.60  → "likely late"
    or predicted_remaining_days
       > days_left_until_deadline + FLAG_BUFFER_DAYS  # 0.00  → "won't finish in time"
)
```

```mermaid
stateDiagram-v2
  [*] --> Scored
  Scored --> Prioritize: late_prob ≥ 0.60
  Scored --> Prioritize: pred_remaining > days_left + 0.0
  Scored --> OnTrack: otherwise
```

- `FLAG_PROB_THRESHOLD = 0.60` — the classifier‑confidence gate.
- `FLAG_BUFFER_DAYS = 0.0` — set to zero so **any** predicted overshoot of the promised date flags the order (a product decision; was `1.0`). This is why an order at 56% late‑probability whose predicted finish is *just* past its deadline is flagged, while a 54% order predicted to land *inside* its deadline is not.

Both constants are imported by the sidecar **and** the Streamlit app, so the two stay in agreement.

---

## 11. Code map

| File | Responsibility |
|---|---|
| [`stall_detection/stale_order_prototype.py`](stale_order_prototype.py) | Core: constants, mock generation, snapshot simulation, feature prep, train/eval, `score_live_order` |
| [`stall_detection/build_dataset.py`](build_dataset.py) | Generate 2100 orders, 80/20 stratified split → `train_orders.csv` / `test_orders.csv` |
| [`stall_detection/train_models.py`](train_models.py) | Train on train set, evaluate on test set, save `.pkl`s + `feature_importances.csv` + `test_snapshots.csv` |
| [`stall_detection/build_current_orders.py`](build_current_orders.py) | Build the 30‑order "live board" demo (`current_orders.csv`) |
| [`stall_detection/reasons.py`](reasons.py) | Plain‑language "why flagged" text (shared by Streamlit + sidecar) |
| [`stall_detection/scoring_service.py`](scoring_service.py) | FastAPI sidecar: `POST /score`, loads models once |
| [`stall_detection/gen_seed_orders.py`](gen_seed_orders.py) | Curate the 15‑order demo subset → `src/seed_stall_orders.json` |
| [`stall_detection/app.py`](app.py) | Standalone Streamlit monitor (reference UI) |
| [`src/server_db.ts`](../src/server_db.ts) | `deriveSnapshot`/`productSnapshot`/`buildSnapshots`; seeds demo orders |
| [`server.ts`](../server.ts) | `GET /api/stall/scores` proxy (fail‑soft) |
| [`src/App.tsx`](../src/App.tsx) | Stall Detection dashboard module |

---

## 12. Limitations & roadmap

| # | Item | Status |
|---|---|---|
| 1 | Trained on **synthetic** data; real accuracy unknown until fed a real order export | 🟡 by design (Tier‑1) |
| 2 | No automated retraining / model registry / drift monitoring — models are built by hand and committed as `.pkl` | 🔵 planned |
| 3 | No model unit/regression tests in CI; evidence in §8 is a manual eval run | 🔵 planned |
| 4 | Flag thresholds (`0.60` / `0.0`) are hand‑tuned product choices, not optimized against a cost matrix | 🟡 owned |
| 5 | Sidecar is unauthenticated and assumed local‑only; not hardened for public exposure | 🟡 owned |
| 6 | Training‑snapshot leakage (§5) makes *train* metrics optimistic; rely on held‑out test metrics | 🟡 documented |

**Next tier:** swap `generate_mock_orders()` for a real historical export (same schema), add a retrain job + evaluation gate, promote thresholds to config, and add a contract test that asserts sidecar scores equal `score_live_order` on a fixture set.
