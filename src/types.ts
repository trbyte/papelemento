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

export type AlertType = 'stuck' | 'overdue' | 'at_risk' | 'rejected' | 'idle';

export interface Alert {
  id: string;
  productId: string;
  productName: string;
  type: AlertType;
  message: string;
  stage: Stage;
  detectedAt: string;
  resolved: boolean;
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
