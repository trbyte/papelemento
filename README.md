# Papelemento — Queue-Based Document Tracking & Workflow Automation System

Welcome to the full-stack prototype of the queue-based document tracking and workflow automation system for **Papelemento**, a manufacturing company. 

This prototype digitalizes a 7-stage sequential production pipeline with role-based approvals, dynamic priority-driven queues, and an automated background AI Monitor (Watchdog) that raises real-time alerts for stuck, overdue, or at-risk orders.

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
| **Manufacturing Manager** | Full visibility of all 7 pipeline queues. Approve to advance a product or reject back to a department. Receives AI alerts. |

---

## 🤖 AI Watchdog Monitor

The **AI Watchdog** runs as a background process checking the database on a set interval. It evaluates active items against:
1. **Stuck-in-Stage Alert**: Flags any product resting in a queue for more than **48 hours** (relative to stage entry timestamp).
2. **Delivery Date Breach**: Flags any product whose target delivery date has passed as **Overdue**.
3. **At-Risk Warning (Heuristic Trend)**: Early alert system that compares remaining pipeline stages against available days. (If remaining stages count exceeds available days, the product is flagged as "At Risk").

---

## 📦 Database Seeding & Reset

The database is initialized automatically with realistic production data:
- **Product A (On-Track)**: Stage 5 (`PRODUCTION`), high priority.
- **Product B (Stuck)**: Stage 3 (`MOLDING`), normal priority, entered stage **96 hours ago** (instantly triggers a **Stuck Alert**).
- **Product C (Overdue)**: Stage 6 (`PAINTING`), rush priority, delivery date was **2 days ago** (instantly triggers an **Overdue Alert**).
- **Product D (At-Risk)**: Stage 2 (`PDDAF`), high priority, delivery is **tomorrow** (instantly triggers an **At Risk Alert**).
- **Product E (Delivered)**: Fully complete.

### 🔄 Admin Triggers
In the header, the following custom utility buttons are available:
- **`Cpu Icon` (AI Scan)**: Manually trigger the background AI Watchdog to evaluate active queues instantly.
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
