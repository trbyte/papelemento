# Papelemento — Queue-Based Document Tracking & Workflow Automation System

Welcome to the full-stack prototype of the queue-based document tracking and workflow automation system for **Papelemento**, a manufacturing company. 

This prototype digitalizes a 7-stage sequential production pipeline with role-based approvals, dynamic priority-driven queues, and a trained **XGBoost stall-detection model** that scores every in-progress order and raises the app's notifications for the ones predicted to slip their promised date.

## 🛠️ Full-Stack Technology Stack

To align with the platform's sandboxed container environment, the full-stack architecture was built with:
- **Backend**: **Node.js + Express** serving RESTful endpoints and mimicking a Django + DRF architecture (including permission guards, transactional logic, and append-only action logs).
- **Database**: File-backed JSON store with transactional write-locks, pre-seeded with realistic manufacturing lots.
- **Frontend**: **React 19 + Vite 6 + Tailwind CSS + Lucide Icons**. Features role-based dashboard switching, a search-enabled production register, and responsive custom KPI reports.
- **File Uploads**: Real physical file storage managed with **Multer** (uploaded files are stored in `public/uploads` and statically served).
- **State & Router**: Dynamic URL and state routing combined with an active perspective switcher for easy, instantaneous evaluation.

---

## 🚀 7-Stage Pipeline Workflow

All products move strictly sequentially through the following order:
`[1] SALES` ➔ `[2] PDDAF` ➔ `[3] MOLDING` ➔ `[4] CASTING` ➔ `[5] PRODUCTION` ➔ `[6] PAINTING` ➔ `[7] PACKING` ➔ `✅ DELIVERY`

- **Sequential Queues**: Products occupy exactly one queue at a time and cannot skip stages.
- **Document checklist blocks submission**: Each stage has an explicit list of required checklists (e.g. 3D CAD design, material specifications, pouring logs). A lot cannot be sent to the department head or manager unless all required documents are uploaded.
- **Rejection flow**: If a lot is rejected, it reverts back to the department with status `rejected` and displays the mandatory rejection reason.

---

## 👥 Roles & Authorization

To test all workflows, use the **User/Role Switcher Dropdown** in the header. The UI instantly updates to match that user's view, and the frontend attaches signed simulated JWT credentials to all backend calls.

| Role | Operations & Capabilities |
| :--- | :--- |
| **Sales Representative** | Register new orders, edit order specs, and adjust priority levels at any time (immediately re-sorts queues). |
| **Department Staff** | See only their department's queue, mark work in progress, drag-and-drop/upload required checklists, and submit work as completed. |
| **Department Head** | Audit and verify checklist uploads. Approve to submit to Manager, or reject with a reason to return back to staff. |
| **Manufacturing Manager** | Full visibility of all 7 pipeline queues. Approve to advance a product or reject back to a department. Receives stall-detection notifications. |

---

## 🔔 Notifications — Stall Detection is the single source

There is **no background heuristic watchdog**. Every notification in the app — the
header bell + badge, the manager's dashboard banner, the "stall-flagged orders" feed,
the per-stage pipeline dots, and the per-order detail banner — is driven by **one**
signal: the stall-detection model's `flag_as_stale` verdict (see the module below).

- An order is flagged when the model predicts it needs more remaining work-days than it
  has left before its promised date, or its late-probability crosses the flag line.
- Notifications are computed on the client by joining the model's flagged scores
  (`GET /api/stall/scores`) to their products — nothing is polled or cached server-side.
- If the Python scoring sidecar is offline, the app **fails soft**: notifications simply
  go empty and the Stall Detection tab shows a "service offline" state (no errors).
- Only orders carrying model attributes are scored, so the legacy workflow seed lots do
  not raise notifications — the demo's risk signal comes entirely from the scored orders.

---

## 📦 Database Seeding & Reset

The database is initialized automatically with realistic production data:
- **Workflow demo lots (Products A–E)**: representative orders spread across the pipeline
  (on-track, mid-stage, and a delivered lot) used to exercise the queue/approval flow.
  These are legacy workflow lots without model attributes, so they do not raise
  stall-detection notifications.
- **15 scored stall-detection orders** (`CUR-…`): seeded from the model's demo board with
  their verbatim feature snapshot, sampling the late-% range smoothly so the notification
  spread is visible in a demo (see the Stall Detection module below).

### 🔄 Admin Triggers
In the header, the following utility controls are available:
- **`Re-score orders`** (bell dropdown / pipeline strip): re-pull the model's scores so
  notifications recompute immediately (they otherwise refresh on the normal data poll).
- **`Refresh Icon` (Seed Reset)**: Reset the database and clear all uploads back to the pristine seed state.

---

## 📊 Stall Detection Module (ML Risk Monitor)

Beyond the heuristic Watchdog, the app integrates a trained **XGBoost stall-detection
model** as a native dashboard module (**Stall Detection** in the sidebar, visible to all
roles). It scores every in-progress order and flags the ones to prioritize before their
promised date slips — showing predicted remaining days, late probability, a
prioritize/on-track call, and a plain-language "why" breakdown per order.

> 📄 **Full technical deep-dive** (why this approach, mock-data generation, data prep,
> training, testing, per-parameter derivation): [stall_detection/STALL_DETECTION.md](stall_detection/STALL_DETECTION.md).

- **Models**: `stall_detection/` holds two pre-trained models — a regressor (remaining
  days) and a classifier (late probability) — fused into a single `flag_as_stale` call.
- **Serving**: a small **FastAPI sidecar** (`stall_detection/scoring_service.py`) loads
  the models and exposes `POST /score`; the Node backend proxies to it at
  `GET /api/stall/scores` and **fails soft** (shows an "offline" banner) if it isn't running.
- **Data**: a curated **15-order** subset of the model's demo board (`current_orders.csv`)
  is seeded as **real app products** carrying their verbatim feature snapshot, so their
  scores match the standalone monitor exactly. The subset samples the model's late-%
  range smoothly (~2% → ~99%, only one near-certain order) so the spread is visible in the
  demo (edit `SELECTED_ORDER_IDS` in `stall_detection/gen_seed_orders.py` and re-run it to
  change the mix). Only orders carrying model attributes are scored — the legacy workflow
  seed lots are left out of the ML module. Newly created orders are scored live from their
  stage timestamps — which is why the **Create** form now collects Product type / Delivery
  region / Quantity.

## ⚙️ Running Locally

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Start the stall-detection scoring sidecar** (Python, in a separate terminal):
   ```bash
   cd stall_detection
   pip install -r requirements.txt          # first run only (or use the bundled .venv)
   python -m uvicorn scoring_service:app --port 8000
   ```
   Or from the project root: `npm run dev:stall`. Override its URL with the
   `STALL_SERVICE_URL` env var (defaults to `http://localhost:8000`). The app runs fine
   without it — the Stall Detection tab just shows a "service offline" state.

3. **Run the application (Full-Stack dev mode)**:
   ```bash
   npm run dev
   ```
   Both the Express REST server and Vite asset manager will boot concurrently on **Port 3000**.

> **Note**: If you have an existing `data_store.json` from before this module, click the
> **Seed Reset** (↻) button in the header once to reseed with the 15 scored demo orders.
