/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type Stage = 'SALES' | 'PDDAF' | 'MOLDING' | 'CASTING' | 'PRODUCTION' | 'PAINTING' | 'PACKING';

export const STAGES: Stage[] = [
  'SALES',
  'PDDAF',
  'MOLDING',
  'CASTING',
  'PRODUCTION',
  'PAINTING',
  'PACKING'
];

export const STAGE_LABELS: Record<Stage, string> = {
  SALES: '1. Sales / Order Entry',
  PDDAF: '2. Product Design & Development (PDDAF)',
  MOLDING: '3. Molding',
  CASTING: '4. Casting & Core Prep',
  PRODUCTION: '5. Production / Assembly',
  PAINTING: '6. Painting & Finishing',
  PACKING: '7. Packing & Quality Assurance'
};

export type ProductStatus =
  | 'queued'
  | 'in-progress'
  | 'pending_head_review'
  | 'pending_manager_approval'
  | 'rejected'
  | 'delivered';

export type PriorityLevel = 'low' | 'normal' | 'high' | 'rush';

// --- Stall-detection model attributes ---
export type ProductType = 'standard' | 'custom';
export type DeliveryRegion = 'luzon' | 'visayas' | 'mindanao';

export const PRODUCT_TYPES: ProductType[] = ['standard', 'custom'];
export const DELIVERY_REGIONS: DeliveryRegion[] = ['luzon', 'visayas', 'mindanao'];

// Raw feature snapshot the XGBoost scoring service consumes. For the 30 seeded
// demo orders this is stored verbatim from current_orders.csv (Option A —
// faithful scores); for orders created inside the app it is derived live from
// the Product's stage timestamps.
export interface ModelSnapshot {
  order_id: string;
  current_step: string;      // lowercase step name, e.g. "molding"
  current_step_idx: number;
  days_in_current_step: number;
  days_left_until_deadline: number;
  quantity: number;
  promised_days: number;
  snapshot_dow: number;      // 0=Mon .. 6=Sun (Python weekday convention)
  product_type: ProductType;
  delivery_region: DeliveryRegion;
  days_spent_sales: number;
  days_spent_pddaf: number;
  days_spent_molding: number;
  days_spent_casting: number;
  days_spent_production: number;
  days_spent_painting: number;
  days_spent_packing: number;
}

// One order's model prediction, returned by GET /api/stall/scores.
export interface StallScore {
  productId: string;
  predicted_remaining_days: number;
  late_probability: number;
  flag_as_stale: boolean;
  top_reason: string;
  reasons: string[];
}

// A single notification, derived on the client by joining a flagged StallScore
// to its Product. Replaces the old heuristic Alert as the sole notification
// source across the app — the stall model's `flag_as_stale` is the only trigger.
export interface StallNotification {
  productId: string;
  productName: string;
  stage: Stage;
  latePct: number;             // late_probability * 100, rounded
  predictedRemainingDays: number;
  topReason: string;
}

export interface DocumentChecklistItem {
  name: string;
  required: boolean;
  uploaded: boolean;
  fileUrl?: string;
  fileName?: string;
  uploadedAt?: string;
  uploadedByRole?: string;
  uploadedByUserName?: string;
  direction?: 'IN' | 'OUT';
}

export interface CustomizationRequest {
  id: string;
  requestText: string;
  status: 'pending' | 'implemented' | 'not_feasible';
  notes?: string;
}

export interface StageTimestampInfo {
  enteredAt?: string;
  workStartedAt?: string;
  workCompletedAt?: string;
  headCheckedAt?: string;
  managerApprovedAt?: string;
  rejectedAt?: string;
  rejectionReason?: string;
}

export interface Product {
  id: string;
  clientName: string;
  specs: string;
  customizationNotes: string;
  targetDeliveryDate: string; // ISO String (Date only or full)
  currentStage: Stage;
  currentStatus: ProductStatus;
  priority: PriorityLevel;
  customizationRequests: CustomizationRequest[];
  documents: Record<Stage, DocumentChecklistItem[]>;
  stageTimestamps: Record<Stage, StageTimestampInfo>;
  createdAt: string;
  updatedAt: string;
  deliveredAt?: string;

  // --- Stall-detection model attributes (optional for back-compat with older
  // data_store.json records; defaulted when absent) ---
  productType?: ProductType;
  deliveryRegion?: DeliveryRegion;
  quantity?: number;
  promisedDays?: number;
  // Verbatim CSV feature row for the 30 seeded demo orders (Option A). Absent
  // for app-created orders, which are scored from derived features instead.
  modelSnapshot?: ModelSnapshot;
}

export type Role = 'Sales' | 'Department Staff' | 'Department Head' | 'Manufacturing Manager';

export interface User {
  id: string;
  username: string;
  role: Role;
  department?: Stage; // If Staff or Head, which department queue they work in
}

export interface HistoryLog {
  id: string;
  productId: string;
  action: string; // 'REGISTER' | 'PRIORITY_CHANGE' | 'WORK_START' | 'WORK_COMPLETE' | 'DOCUMENT_UPLOAD' | 'HEAD_SUBMIT' | 'HEAD_REJECT' | 'MANAGER_APPROVE' | 'MANAGER_REJECT' | 'DELIVER'
  stage: Stage;
  performedByRole: Role;
  performedByUserName: string;
  timestamp: string;
  details: string;
}

// Performance & Bottleneck reporting interfaces
export interface StageMetrics {
  stage: Stage;
  stageLabel: string;
  averageTimeHours: number;
  productCount: number;
  maxTimeHours: number;
  stuckCount: number;
  totalInRequired?: number;
  uploadedInCount?: number;
  totalOutRequired?: number;
  uploadedOutCount?: number;
}

export interface PerformanceSummary {
  averageTimeHours: number;
  currentBottleneckStage: Stage | 'None';
  stagePerformance: StageMetrics[];
  totalProductsCount: number;
  activeProductsCount: number;
  deliveredProductsCount: number;
  onTimeDeliveryRate: number; // Percentage
}
