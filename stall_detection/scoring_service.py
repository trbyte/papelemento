"""
FastAPI scoring sidecar for the Papelemento DocFlow app.

Wraps the pre-trained XGBoost models (reg_model.pkl / clf_model.pkl) behind a
single HTTP endpoint so the Node/Express backend can score orders without
running Python inline. Mirrors score_live_order() in stale_order_prototype.py
and reuses reasons.py for the human-readable "why" explanations, so the numbers
match the Streamlit monitor exactly.

Run (from the stall_detection/ folder):
    uvicorn scoring_service:app --port 8000
"""

from typing import List, Optional

import joblib
import pandas as pd
from fastapi import FastAPI
from pydantic import BaseModel

from stale_order_prototype import STEPS, FLAG_PROB_THRESHOLD, FLAG_BUFFER_DAYS
from reasons import build_reasons, top_reason

app = FastAPI(title="Papelemento Stall Detection Service")

# Load pre-trained artifacts once at startup (no retraining).
reg_model = joblib.load("reg_model.pkl")
clf_model = joblib.load("clf_model.pkl")
feature_cols = joblib.load("feature_cols.pkl")


class OrderSnapshot(BaseModel):
    """One in-progress order's raw features (same shape as a snapshot row)."""
    order_id: str
    current_step: str
    current_step_idx: int
    days_in_current_step: float
    days_left_until_deadline: float
    quantity: int
    promised_days: int
    snapshot_dow: int
    product_type: str
    delivery_region: str
    days_spent_sales: float = 0.0
    days_spent_pddaf: float = 0.0
    days_spent_molding: float = 0.0
    days_spent_casting: float = 0.0
    days_spent_production: float = 0.0
    days_spent_painting: float = 0.0
    days_spent_packing: float = 0.0


class ScoreRequest(BaseModel):
    orders: List[OrderSnapshot]


class ScoreResult(BaseModel):
    order_id: str
    predicted_remaining_days: float
    late_probability: float
    flag_as_stale: bool
    top_reason: str
    reasons: List[str]


class ScoreResponse(BaseModel):
    results: List[ScoreResult]


def _build_feature_matrix(snaps: pd.DataFrame) -> pd.DataFrame:
    """One-hot encode and align columns to the trained feature order."""
    X = pd.get_dummies(snaps, columns=["product_type", "delivery_region"],
                       prefix=["ptype", "region"])
    for col in feature_cols:
        if col not in X.columns:
            X[col] = 0
    return X[feature_cols]


@app.get("/health")
def health():
    return {"status": "ok", "n_features": len(feature_cols), "steps": STEPS}


@app.post("/score", response_model=ScoreResponse)
def score(req: ScoreRequest) -> ScoreResponse:
    if not req.orders:
        return ScoreResponse(results=[])

    raw = pd.DataFrame([o.model_dump() for o in req.orders])
    X = _build_feature_matrix(raw)

    pred_remaining = reg_model.predict(X)
    late_prob = clf_model.predict_proba(X)[:, 1]

    results = []
    for i, order in enumerate(req.orders):
        pred = float(pred_remaining[i])
        prob = float(late_prob[i])
        flagged = bool(
            prob >= FLAG_PROB_THRESHOLD
            or pred > order.days_left_until_deadline + FLAG_BUFFER_DAYS
        )
        # reasons expect a row carrying the scored fields alongside the raw ones
        row = order.model_dump()
        row["pred_remaining_days"] = pred
        row["late_prob"] = prob
        row["flag_stale"] = int(flagged)
        reasons = [f"{emoji} {text}" for emoji, text in build_reasons(row)]

        results.append(ScoreResult(
            order_id=order.order_id,
            predicted_remaining_days=round(pred, 2),
            late_probability=round(prob, 3),
            flag_as_stale=flagged,
            top_reason=top_reason(row),
            reasons=reasons,
        ))

    return ScoreResponse(results=results)
