/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import {
  Product,
  HistoryLog,
  Alert,
  Stage,
  DocumentChecklistItem,
  PerformanceSummary,
  StageMetrics,
  STAGES,
  Role,
  ModelSnapshot,
  PriorityLevel,
  ProductType,
  DeliveryRegion
} from './types';
import stallSeed from './seed_stall_orders.json';

const DB_FILE = path.join(process.cwd(), 'data_store.json');

// Shape of one record in seed_stall_orders.json (generated from the model's
// current_orders.csv demo board by stall_detection/gen_seed_orders.py).
interface StallSeedRecord {
  id: string;
  clientName: string;
  specs: string;
  priority: PriorityLevel;
  productType: ProductType;
  deliveryRegion: DeliveryRegion;
  quantity: number;
  promisedDays: number;
  currentStage: string;
  createdDaysAgo: number;
  daysLeft: number;
  stageOffsets: Record<string, { enteredDaysAgo: number; completedDaysAgo?: number }>;
  modelSnapshot: ModelSnapshot;
}

const DAY_MS = 1000 * 60 * 60 * 24;

// ---------------------------------------------------------------------------
// Stall-detection feature mapping
// ---------------------------------------------------------------------------

// Convert JS getDay() (Sun=0..Sat=6) to Python weekday() (Mon=0..Sun=6),
// which is what the model was trained on for snapshot_dow.
function pythonWeekday(d: Date): number {
  return (d.getDay() + 6) % 7;
}

/**
 * Derive the raw model feature snapshot from an app Product's stage timestamps.
 *
 * Used for orders CREATED inside the app. The 30 seeded demo orders instead
 * carry a verbatim `modelSnapshot` copied from current_orders.csv (Option A),
 * so their scores match the Streamlit monitor exactly — see productSnapshot().
 */
export function deriveSnapshot(product: Product): ModelSnapshot {
  const now = Date.now();
  const currentIdx = STAGES.indexOf(product.currentStage);

  const daysSpent: Record<string, number> = {};
  STAGES.forEach((stage, i) => {
    const ts = product.stageTimestamps?.[stage] || {};
    let spent = 0;
    if (i < currentIdx) {
      const entered = ts.enteredAt ? new Date(ts.enteredAt).getTime() : undefined;
      const nextEntered = product.stageTimestamps?.[STAGES[i + 1]]?.enteredAt;
      const exit = nextEntered
        ? new Date(nextEntered).getTime()
        : ts.managerApprovedAt ? new Date(ts.managerApprovedAt).getTime()
        : ts.workCompletedAt ? new Date(ts.workCompletedAt).getTime()
        : entered;
      if (entered !== undefined && exit !== undefined) {
        spent = Math.max(0, (exit - entered) / DAY_MS);
      }
    } else if (i === currentIdx) {
      const entered = ts.enteredAt ? new Date(ts.enteredAt).getTime() : new Date(product.createdAt).getTime();
      spent = Math.max(0, (now - entered) / DAY_MS);
    }
    daysSpent[`days_spent_${stage.toLowerCase()}`] = Number(spent.toFixed(4));
  });

  const daysInCurrent = daysSpent[`days_spent_${product.currentStage.toLowerCase()}`] || 0;
  const daysLeft = (new Date(product.targetDeliveryDate).getTime() - now) / DAY_MS;

  // promised_days: prefer the stored value, else the original promised window
  // (target delivery minus order creation).
  const promised = product.promisedDays
    ?? Math.max(3, Math.round((new Date(product.targetDeliveryDate).getTime() - new Date(product.createdAt).getTime()) / DAY_MS));

  return {
    order_id: product.id,
    current_step: product.currentStage.toLowerCase(),
    current_step_idx: currentIdx,
    days_in_current_step: Number(daysInCurrent.toFixed(4)),
    days_left_until_deadline: Number(daysLeft.toFixed(4)),
    quantity: product.quantity ?? 50,
    promised_days: promised,
    snapshot_dow: pythonWeekday(new Date()),
    product_type: product.productType ?? 'standard',
    delivery_region: product.deliveryRegion ?? 'mindanao',
    days_spent_sales: daysSpent['days_spent_sales'],
    days_spent_pddaf: daysSpent['days_spent_pddaf'],
    days_spent_molding: daysSpent['days_spent_molding'],
    days_spent_casting: daysSpent['days_spent_casting'],
    days_spent_production: daysSpent['days_spent_production'],
    days_spent_painting: daysSpent['days_spent_painting'],
    days_spent_packing: daysSpent['days_spent_packing'],
  };
}

/**
 * The snapshot to send to the scoring service for one product: the stored
 * verbatim CSV snapshot when present (seeded demo orders), else derived live.
 */
export function productSnapshot(product: Product): ModelSnapshot {
  if (product.modelSnapshot) {
    // keep order_id aligned to the app's product id
    return { ...product.modelSnapshot, order_id: product.id };
  }
  return deriveSnapshot(product);
}

export function buildSnapshots(list: Product[]): ModelSnapshot[] {
  // Score orders that (a) are still in progress and (b) carry model attributes:
  // the seeded stall-detection demo set (has modelSnapshot) plus any order
  // created inside the app (createProduct sets productType). Legacy workflow
  // seed products without these fields are left out of the ML module.
  return list
    .filter(p => p.currentStatus !== 'delivered' && (p.modelSnapshot || p.productType))
    .map(productSnapshot);
}

// Memory storage cache
let products: Product[] = [];
let historyLogs: HistoryLog[] = [];
let alerts: Alert[] = [];

// Helper to write to disk atomically
function saveToDisk() {
  try {
    const dir = path.dirname(DB_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tempFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify({ products, historyLogs, alerts }, null, 2), 'utf8');
    fs.renameSync(tempFile, DB_FILE);
  } catch (error) {
    console.error('Failed to save database to disk:', error);
  }
}

// Helper to load from disk
export function loadFromDisk() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const data = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(data);
      products = parsed.products || [];
      historyLogs = parsed.historyLogs || [];
      alerts = parsed.alerts || [];
      console.log(`Loaded ${products.length} products, ${historyLogs.length} logs, ${alerts.length} alerts from disk.`);
    } else {
      console.log('No database file found. Seeding initial prototype data...');
      seedDatabase();
    }
  } catch (error) {
    console.error('Error loading database, running seed:', error);
    seedDatabase();
  }
}

// Generate document checklist templates
export function createChecklistForStage(stage: Stage): DocumentChecklistItem[] {
  switch (stage) {
    case 'SALES':
      return [
        { name: 'Sales Order Form', required: true, uploaded: false, direction: 'IN' },
        { name: 'Customer Signed Contract', required: true, uploaded: false, direction: 'IN' }
      ];
    case 'PDDAF':
      return [
        { name: 'Sales Order Form Reference', required: false, uploaded: false, direction: 'IN' },
        { name: '3D CAD Model Design', required: true, uploaded: false, direction: 'OUT' },
        { name: 'Technical Blueprint Blueprint', required: true, uploaded: false, direction: 'OUT' },
        { name: 'Material Specs Approval Sheet', required: true, uploaded: false, direction: 'OUT' }
      ];
    case 'MOLDING':
      return [
        { name: 'Technical Blueprint Reference', required: false, uploaded: false, direction: 'IN' },
        { name: 'Mold Integrity Report', required: true, uploaded: false, direction: 'OUT' },
        { name: 'Pattern Release Verification', required: true, uploaded: false, direction: 'OUT' }
      ];
    case 'CASTING':
      return [
        { name: 'Mold Integrity Report Reference', required: false, uploaded: false, direction: 'IN' },
        { name: 'Pouring Logs and Temperature Sheet', required: true, uploaded: false, direction: 'OUT' },
        { name: 'Spectrochemical Metal Analysis', required: true, uploaded: false, direction: 'OUT' }
      ];
    case 'PRODUCTION':
      return [
        { name: 'Pouring Logs Reference', required: false, uploaded: false, direction: 'IN' },
        { name: 'BOM Assembly Checklist', required: true, uploaded: false, direction: 'OUT' },
        { name: 'Subcomponent Quality Certificate', required: true, uploaded: false, direction: 'OUT' }
      ];
    case 'PAINTING':
      return [
        { name: 'BOM Assembly Checklist Reference', required: false, uploaded: false, direction: 'IN' },
        { name: 'Coating Dry Film Thickness Check', required: true, uploaded: false, direction: 'OUT' },
        { name: 'Color Match Panel Approval', required: true, uploaded: false, direction: 'OUT' }
      ];
    case 'PACKING':
      return [
        { name: 'Coating Thickness Reference', required: false, uploaded: false, direction: 'IN' },
        { name: 'Final Dimensional Inspection Report', required: true, uploaded: false, direction: 'OUT' },
        { name: 'Pre-Shipment Packing QA Checklist', required: true, uploaded: false, direction: 'OUT' }
      ];
  }
}

export function syncReferenceDocuments(product: Product) {
  STAGES.forEach(stage => {
    const checklist = product.documents[stage];
    if (!checklist) return;

    checklist.forEach(item => {
      if (item.direction === 'IN') {
        let sourceStage: Stage | null = null;
        let sourceDocName = '';

        if (item.name === 'Sales Order Form Reference') {
          sourceStage = 'SALES';
          sourceDocName = 'Sales Order Form';
        } else if (item.name === 'Technical Blueprint Reference') {
          sourceStage = 'PDDAF';
          sourceDocName = 'Technical Blueprint Blueprint';
        } else if (item.name === 'Mold Integrity Report Reference') {
          sourceStage = 'MOLDING';
          sourceDocName = 'Mold Integrity Report';
        } else if (item.name === 'Pouring Logs Reference') {
          sourceStage = 'CASTING';
          sourceDocName = 'Pouring Logs and Temperature Sheet';
        } else if (item.name === 'BOM Assembly Checklist Reference') {
          sourceStage = 'PRODUCTION';
          sourceDocName = 'BOM Assembly Checklist';
        } else if (item.name === 'Coating Thickness Reference') {
          sourceStage = 'PAINTING';
          sourceDocName = 'Coating Dry Film Thickness Check';
        }

        if (sourceStage) {
          const sourceChecklist = product.documents[sourceStage];
          const sourceDoc = sourceChecklist?.find(d => d.name === sourceDocName);
          if (sourceDoc && sourceDoc.uploaded) {
            item.uploaded = true;
            item.fileUrl = sourceDoc.fileUrl;
            item.fileName = sourceDoc.fileName;
            item.uploadedAt = sourceDoc.uploadedAt;
            item.uploadedByRole = sourceDoc.uploadedByRole;
            item.uploadedByUserName = sourceDoc.uploadedByUserName;
          }
        }
      }
    });
  });
}

function initializeAllChecklists(): Record<Stage, DocumentChecklistItem[]> {
  const result = {} as Record<Stage, DocumentChecklistItem[]>;
  STAGES.forEach(stage => {
    result[stage] = createChecklistForStage(stage);
  });
  return result;
}

// Seed realistic data
export function seedDatabase() {
  const now = new Date();
  
  // Helper to generate ISO relative dates
  const daysAgo = (days: number) => {
    const d = new Date();
    d.setDate(now.getDate() - days);
    return d.toISOString();
  };
  const daysAhead = (days: number) => {
    const d = new Date();
    d.setDate(now.getDate() + days);
    return d.toISOString();
  };

  products = [];
  historyLogs = [];
  alerts = [];

  // Product 1: On track - Stage 5 (Production), High Priority
  const p1Id = 'prod-001';
  const p1Checklists = initializeAllChecklists();
  // Upload previous stages
  ['SALES', 'PDDAF', 'MOLDING', 'CASTING'].forEach(stg => {
    p1Checklists[stg as Stage].forEach(doc => {
      doc.uploaded = true;
      doc.fileName = `${doc.name.replace(/\s+/g, '_')}_signed.pdf`;
      doc.fileUrl = `/uploads/${doc.fileName}`;
      doc.uploadedAt = daysAgo(3);
      doc.uploadedByRole = 'Department Staff';
      doc.uploadedByUserName = 'pddaf_staff';
    });
  });

  const p1: Product = {
    id: p1Id,
    clientName: 'Alpha Aerospace Corp',
    specs: 'Custom Grade-5 Titanium Turbine Blades (Batch of 48)',
    customizationNotes: 'Requires heat resistance treatment testing logs attached to casting report.',
    targetDeliveryDate: daysAhead(7),
    currentStage: 'PRODUCTION',
    currentStatus: 'in-progress',
    priority: 'high',
    customizationRequests: [
      { id: 'cust-1', requestText: 'Thermal barrier coating thickness test', status: 'pending' }
    ],
    documents: p1Checklists,
    stageTimestamps: {
      SALES: { enteredAt: daysAgo(10), workCompletedAt: daysAgo(9), headCheckedAt: daysAgo(9), managerApprovedAt: daysAgo(8) },
      PDDAF: { enteredAt: daysAgo(8), workCompletedAt: daysAgo(7), headCheckedAt: daysAgo(7), managerApprovedAt: daysAgo(6) },
      MOLDING: { enteredAt: daysAgo(6), workCompletedAt: daysAgo(5), headCheckedAt: daysAgo(5), managerApprovedAt: daysAgo(4) },
      CASTING: { enteredAt: daysAgo(4), workCompletedAt: daysAgo(2), headCheckedAt: daysAgo(2), managerApprovedAt: daysAgo(1) },
      PRODUCTION: { enteredAt: daysAgo(1), workStartedAt: daysAgo(0.8) },
      PAINTING: {},
      PACKING: {}
    },
    createdAt: daysAgo(10),
    updatedAt: daysAgo(0.8)
  };

  // Product 2: Stuck Product - Stage 3 (Molding), Normal Priority
  const p2Id = 'prod-002';
  const p2Checklists = initializeAllChecklists();
  ['SALES', 'PDDAF'].forEach(stg => {
    p2Checklists[stg as Stage].forEach(doc => {
      doc.uploaded = true;
      doc.fileName = `${doc.name.replace(/\s+/g, '_')}_final.pdf`;
      doc.fileUrl = `/uploads/${doc.fileName}`;
      doc.uploadedAt = daysAgo(6);
    });
  });

  const p2: Product = {
    id: p2Id,
    clientName: 'Beta BioMedical Inc',
    specs: 'Medical Grade Orthopedic Hip Joint Implants (Batch of 100)',
    customizationNotes: 'Mirror polish finish and ultra-clean room molding.',
    targetDeliveryDate: daysAhead(10),
    currentStage: 'MOLDING',
    currentStatus: 'queued',
    priority: 'normal',
    customizationRequests: [],
    documents: p2Checklists,
    stageTimestamps: {
      SALES: { enteredAt: daysAgo(12), workCompletedAt: daysAgo(11), headCheckedAt: daysAgo(11), managerApprovedAt: daysAgo(10) },
      PDDAF: { enteredAt: daysAgo(10), workCompletedAt: daysAgo(8), headCheckedAt: daysAgo(8), managerApprovedAt: daysAgo(6) },
      MOLDING: { enteredAt: daysAgo(6) }, // Entered 6 days ago! Over the 48-hour stuck threshold!
      CASTING: {}, PRODUCTION: {}, PAINTING: {}, PACKING: {}
    },
    createdAt: daysAgo(12),
    updatedAt: daysAgo(6)
  };

  // Product 3: Overdue Product - Stage 6 (Painting), Rush Priority
  const p3Id = 'prod-003';
  const p3Checklists = initializeAllChecklists();
  ['SALES', 'PDDAF', 'MOLDING', 'CASTING', 'PRODUCTION'].forEach(stg => {
    p3Checklists[stg as Stage].forEach(doc => {
      doc.uploaded = true;
      doc.fileName = `${doc.name.replace(/\s+/g, '_')}_ok.pdf`;
      doc.fileUrl = `/uploads/${doc.fileName}`;
      doc.uploadedAt = daysAgo(2);
    });
  });

  const p3: Product = {
    id: p3Id,
    clientName: 'Gamma Gaskets Ltd',
    specs: 'High-Temperature Silicone Valve Flange Seals (Batch of 500)',
    customizationNotes: 'Special red chemical-resistant sealant coating required.',
    targetDeliveryDate: daysAgo(2), // Delivery date was 2 days ago! OVERDUE!
    currentStage: 'PAINTING',
    currentStatus: 'pending_head_review', // Stuck waiting for Department Head approval
    priority: 'rush',
    customizationRequests: [],
    documents: p3Checklists,
    stageTimestamps: {
      SALES: { enteredAt: daysAgo(15), workCompletedAt: daysAgo(14), headCheckedAt: daysAgo(14), managerApprovedAt: daysAgo(13) },
      PDDAF: { enteredAt: daysAgo(13), workCompletedAt: daysAgo(12), headCheckedAt: daysAgo(11), managerApprovedAt: daysAgo(10) },
      MOLDING: { enteredAt: daysAgo(10), workCompletedAt: daysAgo(9), headCheckedAt: daysAgo(9), managerApprovedAt: daysAgo(8) },
      CASTING: { enteredAt: daysAgo(8), workCompletedAt: daysAgo(6), headCheckedAt: daysAgo(6), managerApprovedAt: daysAgo(5) },
      PRODUCTION: { enteredAt: daysAgo(5), workCompletedAt: daysAgo(3), headCheckedAt: daysAgo(3), managerApprovedAt: daysAgo(2) },
      PAINTING: { enteredAt: daysAgo(2), workStartedAt: daysAgo(1.5), workCompletedAt: daysAgo(1), headCheckedAt: daysAgo(0.5) },
      PACKING: {}
    },
    createdAt: daysAgo(15),
    updatedAt: daysAgo(0.5)
  };

  // Product 4: At-Risk Product (Trending breach) - Stage 2 (PDDAF), High Priority
  const p4Id = 'prod-004';
  const p4Checklists = initializeAllChecklists();
  ['SALES'].forEach(stg => {
    p4Checklists[stg as Stage].forEach(doc => {
      doc.uploaded = true;
      doc.fileName = `${doc.name.replace(/\s+/g, '_')}_submitted.pdf`;
      doc.fileUrl = `/uploads/${doc.fileName}`;
      doc.uploadedAt = daysAgo(2);
    });
  });

  const p4: Product = {
    id: p4Id,
    clientName: 'Delta Dredging Equipments',
    specs: 'Heavy Duty Forged Steel Core Assembly Gearbox',
    customizationNotes: 'Dual customization specs regarding gear-tooth depth profile.',
    targetDeliveryDate: daysAhead(1), // Target delivery is TOMORROW, but it's only in stage 2 (PDDAF)! AT RISK!
    currentStage: 'PDDAF',
    currentStatus: 'queued',
    priority: 'high',
    customizationRequests: [],
    documents: p4Checklists,
    stageTimestamps: {
      SALES: { enteredAt: daysAgo(3), workCompletedAt: daysAgo(2), headCheckedAt: daysAgo(2), managerApprovedAt: daysAgo(1.8) },
      PDDAF: { enteredAt: daysAgo(1.8) },
      MOLDING: {}, CASTING: {}, PRODUCTION: {}, PAINTING: {}, PACKING: {}
    },
    createdAt: daysAgo(3),
    updatedAt: daysAgo(1.8)
  };

  // Product 5: Delivered Product - Fully completed
  const p5Id = 'prod-005';
  const p5Checklists = initializeAllChecklists();
  STAGES.forEach(stg => {
    p5Checklists[stg].forEach(doc => {
      doc.uploaded = true;
      doc.fileName = `${doc.name.replace(/\s+/g, '_')}_verified.pdf`;
      doc.fileUrl = `/uploads/${doc.fileName}`;
      doc.uploadedAt = daysAgo(4);
    });
  });

  const p5: Product = {
    id: p5Id,
    clientName: 'Epsilon Energy Partners',
    specs: 'Subsea Flow-Control Valve Bodies (Batch of 5)',
    customizationNotes: 'Standard specs, expedited packing.',
    targetDeliveryDate: daysAgo(1),
    currentStage: 'PACKING',
    currentStatus: 'delivered',
    priority: 'low',
    customizationRequests: [],
    documents: p5Checklists,
    stageTimestamps: {
      SALES: { enteredAt: daysAgo(12), workCompletedAt: daysAgo(11), headCheckedAt: daysAgo(11), managerApprovedAt: daysAgo(10) },
      PDDAF: { enteredAt: daysAgo(10), workCompletedAt: daysAgo(9), headCheckedAt: daysAgo(9), managerApprovedAt: daysAgo(8) },
      MOLDING: { enteredAt: daysAgo(8), workCompletedAt: daysAgo(7), headCheckedAt: daysAgo(7), managerApprovedAt: daysAgo(6) },
      CASTING: { enteredAt: daysAgo(6), workCompletedAt: daysAgo(5), headCheckedAt: daysAgo(5), managerApprovedAt: daysAgo(4) },
      PRODUCTION: { enteredAt: daysAgo(4), workCompletedAt: daysAgo(3), headCheckedAt: daysAgo(3), managerApprovedAt: daysAgo(3) },
      PAINTING: { enteredAt: daysAgo(3), workCompletedAt: daysAgo(2), headCheckedAt: daysAgo(2), managerApprovedAt: daysAgo(2) },
      PACKING: { 
        enteredAt: daysAgo(2), 
        workCompletedAt: daysAgo(1.5), 
        headCheckedAt: daysAgo(1.2), 
        managerApprovedAt: daysAgo(1.1) 
      }
    },
    deliveredAt: daysAgo(1.1),
    createdAt: daysAgo(12),
    updatedAt: daysAgo(1.1)
  };

  products.push(p1, p2, p3, p4, p5);

  // --- Stall-detection demo board: the 30 in-progress orders from the model's
  // current_orders.csv, seeded as real Products so they appear in the Central
  // Register AND get scored by the XGBoost service. Each carries its verbatim
  // model feature snapshot (Option A) so scores match the Streamlit monitor.
  (stallSeed as StallSeedRecord[]).forEach((rec) => {
    const currentStage = rec.currentStage as Stage;
    const currentIdx = STAGES.indexOf(currentStage);
    const checklists = initializeAllChecklists();

    const stageTimestamps: Product['stageTimestamps'] = {} as Product['stageTimestamps'];
    STAGES.forEach((stage) => {
      const off = rec.stageOffsets[stage];
      const idx = STAGES.indexOf(stage);
      if (!off) {
        stageTimestamps[stage] = {};
        return;
      }
      if (idx < currentIdx) {
        // completed prior stage — mark its checklist uploaded
        checklists[stage].forEach((doc) => {
          doc.uploaded = true;
          doc.fileName = `${doc.name.replace(/\s+/g, '_')}_signed.pdf`;
          doc.fileUrl = `/uploads/${doc.fileName}`;
          doc.uploadedAt = daysAgo(off.enteredDaysAgo);
        });
        stageTimestamps[stage] = {
          enteredAt: daysAgo(off.enteredDaysAgo),
          workCompletedAt: off.completedDaysAgo != null ? daysAgo(off.completedDaysAgo) : undefined,
          headCheckedAt: off.completedDaysAgo != null ? daysAgo(off.completedDaysAgo) : undefined,
          managerApprovedAt: off.completedDaysAgo != null ? daysAgo(off.completedDaysAgo) : undefined,
        };
      } else if (idx === currentIdx) {
        stageTimestamps[stage] = {
          enteredAt: daysAgo(off.enteredDaysAgo),
          workStartedAt: daysAgo(off.enteredDaysAgo),
        };
      } else {
        stageTimestamps[stage] = {};
      }
    });

    products.push({
      id: rec.id,
      clientName: rec.clientName,
      specs: rec.specs,
      customizationNotes: '',
      targetDeliveryDate: daysAhead(rec.daysLeft),
      currentStage,
      currentStatus: 'in-progress',
      priority: rec.priority,
      customizationRequests: [],
      documents: checklists,
      stageTimestamps,
      createdAt: daysAgo(rec.createdDaysAgo),
      updatedAt: daysAgo(rec.stageOffsets[currentStage]?.enteredDaysAgo ?? 0),
      productType: rec.productType,
      deliveryRegion: rec.deliveryRegion,
      quantity: rec.quantity,
      promisedDays: rec.promisedDays,
      modelSnapshot: rec.modelSnapshot,
    });

    historyLogs.push({
      id: `log-${rec.id}`,
      productId: rec.id,
      action: 'REGISTER',
      stage: 'SALES',
      performedByRole: 'Sales',
      performedByUserName: 'sales_agent1',
      timestamp: daysAgo(rec.createdDaysAgo),
      details: `Registered ${rec.productType} order for ${rec.clientName}.`,
    });
  });

  // Write base history logs
  historyLogs.push(
    // Product 1
    { id: 'log-101', productId: p1Id, action: 'REGISTER', stage: 'SALES', performedByRole: 'Sales', performedByUserName: 'sales_rep1', timestamp: daysAgo(10), details: 'Registered order for Alpha Aerospace.' },
    { id: 'log-102', productId: p1Id, action: 'HEAD_SUBMIT', stage: 'SALES', performedByRole: 'Department Head', performedByUserName: 'sales_head', timestamp: daysAgo(9), details: 'Submitted files for Manager approval.' },
    { id: 'log-103', productId: p1Id, action: 'MANAGER_APPROVE', stage: 'SALES', performedByRole: 'Manufacturing Manager', performedByUserName: 'chief_manager', timestamp: daysAgo(8), details: 'Approved order entry. Advanced to PDDAF stage.' },
    { id: 'log-104', productId: p1Id, action: 'MANAGER_APPROVE', stage: 'PDDAF', performedByRole: 'Manufacturing Manager', performedByUserName: 'chief_manager', timestamp: daysAgo(6), details: 'Approved designs. Advanced to MOLDING.' },
    { id: 'log-105', productId: p1Id, action: 'MANAGER_APPROVE', stage: 'MOLDING', performedByRole: 'Manufacturing Manager', performedByUserName: 'chief_manager', timestamp: daysAgo(4), details: 'Approved molds. Advanced to CASTING.' },
    { id: 'log-106', productId: p1Id, action: 'MANAGER_APPROVE', stage: 'CASTING', performedByRole: 'Manufacturing Manager', performedByUserName: 'chief_manager', timestamp: daysAgo(1), details: 'Approved castings. Advanced to PRODUCTION.' },
    { id: 'log-107', productId: p1Id, action: 'WORK_START', stage: 'PRODUCTION', performedByRole: 'Department Staff', performedByUserName: 'production_staff', timestamp: daysAgo(0.8), details: 'Began assembly work on the shop floor.' },

    // Product 2
    { id: 'log-201', productId: p2Id, action: 'REGISTER', stage: 'SALES', performedByRole: 'Sales', performedByUserName: 'sales_rep2', timestamp: daysAgo(12), details: 'Registered order for Beta BioMedical.' },
    { id: 'log-202', productId: p2Id, action: 'MANAGER_APPROVE', stage: 'SALES', performedByRole: 'Manufacturing Manager', performedByUserName: 'chief_manager', timestamp: daysAgo(10), details: 'Approved order entry.' },
    { id: 'log-203', productId: p2Id, action: 'MANAGER_APPROVE', stage: 'PDDAF', performedByRole: 'Manufacturing Manager', performedByUserName: 'chief_manager', timestamp: daysAgo(6), details: 'Approved design blueprints. Advanced to MOLDING.' },

    // Product 3
    { id: 'log-301', productId: p3Id, action: 'REGISTER', stage: 'SALES', performedByRole: 'Sales', performedByUserName: 'sales_rep1', timestamp: daysAgo(15), details: 'Registered rush order for Gamma Gaskets.' },
    { id: 'log-302', productId: p3Id, action: 'MANAGER_APPROVE', stage: 'PRODUCTION', performedByRole: 'Manufacturing Manager', performedByUserName: 'chief_manager', timestamp: daysAgo(2), details: 'Approved production work. Advanced to PAINTING.' },
    { id: 'log-303', productId: p3Id, action: 'WORK_START', stage: 'PAINTING', performedByRole: 'Department Staff', performedByUserName: 'painting_staff', timestamp: daysAgo(1.5), details: 'Began red sealant coating spraying.' },
    { id: 'log-304', productId: p3Id, action: 'WORK_COMPLETE', stage: 'PAINTING', performedByRole: 'Department Staff', performedByUserName: 'painting_staff', timestamp: daysAgo(1), details: 'Spraying complete, documents uploaded.' },
    { id: 'log-305', productId: p3Id, action: 'HEAD_SUBMIT', stage: 'PAINTING', performedByRole: 'Department Head', performedByUserName: 'painting_head', timestamp: daysAgo(0.5), details: 'Verified checklists and submitted to Manager.' },

    // Product 4
    { id: 'log-401', productId: p4Id, action: 'REGISTER', stage: 'SALES', performedByRole: 'Sales', performedByUserName: 'sales_rep1', timestamp: daysAgo(3), details: 'Registered heavy assembly order for Delta Dredging.' },
    { id: 'log-402', productId: p4Id, action: 'MANAGER_APPROVE', stage: 'SALES', performedByRole: 'Manufacturing Manager', performedByUserName: 'chief_manager', timestamp: daysAgo(1.8), details: 'Approved and advanced to PDDAF.' },

    // Product 5
    { id: 'log-501', productId: p5Id, action: 'REGISTER', stage: 'SALES', performedByRole: 'Sales', performedByUserName: 'sales_rep2', timestamp: daysAgo(12), details: 'Registered order for Epsilon Energy.' },
    { id: 'log-502', productId: p5Id, action: 'DELIVER', stage: 'PACKING', performedByRole: 'Manufacturing Manager', performedByUserName: 'chief_manager', timestamp: daysAgo(1.1), details: 'Final packing approved. Shipped and delivered to Epsilon.' }
  );

  // Run initial AI monitor to evaluate and set alerts
  evaluateAlerts();

  // Save to disk
  saveToDisk();
}

// Transaction helper - Appends log and updates model atomic
export function performAtomicAction<T>(
  productId: string,
  action: (product: Product) => T,
  logAction: string,
  logStage: Stage,
  role: Role,
  username: string,
  logDetails: string
): T {
  const product = products.find(p => p.id === productId);
  if (!product) {
    throw new Error(`Product ${productId} not found.`);
  }

  // Execute actual modification
  const result = action(product);
  product.updatedAt = new Date().toISOString();

  // Append history log
  const newLog: HistoryLog = {
    id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    productId,
    action: logAction,
    stage: logStage,
    performedByRole: role,
    performedByUserName: username,
    timestamp: new Date().toISOString(),
    details: logDetails
  };
  historyLogs.push(newLog);

  // Re-evaluate alerts since pipeline state changed
  evaluateAlerts();

  // Save changes
  saveToDisk();

  return result;
}

// Watchdog evaluator (AI Monitor)
export function evaluateAlerts() {
  const newAlerts: Alert[] = [];
  const now = new Date();

  // Rules:
  // 1. Stuck-in-stage threshold: 48 hours (in a real scenario), but let's use custom durations in prototype
  // We can use 48 hours for standard detection, and compare against product.stageTimestamps[currentStage].enteredAt
  const STUCK_THRESHOLD_HOURS = 48;
  const IDLE_THRESHOLD_HOURS = 12;

  products.forEach(product => {
    // Skip delivered
    if (product.currentStatus === 'delivered') return;

    // 4. Rejection alert: If product is rejected by a head or manager, raise alert immediately
    if (product.currentStatus === 'rejected') {
      const stageInfo = product.stageTimestamps[product.currentStage];
      newAlerts.push({
        id: `alert-rejected-${product.id}`,
        productId: product.id,
        productName: `${product.clientName} (${product.specs.slice(0, 30)}...)`,
        type: 'rejected',
        message: `REJECTED: Work order was rejected in stage ${product.currentStage}.${stageInfo?.rejectionReason ? ` Reason: "${stageInfo.rejectionReason}"` : ''} Needs immediate correction.`,
        stage: product.currentStage,
        detectedAt: now.toISOString(),
        resolved: false
      });
    }

    const stageInfo = product.stageTimestamps[product.currentStage];
    const enteredAtStr = stageInfo?.enteredAt;

    if (enteredAtStr) {
      const enteredAt = new Date(enteredAtStr);
      const elapsedHours = (now.getTime() - enteredAt.getTime()) / (1000 * 60 * 60);

      if (elapsedHours >= STUCK_THRESHOLD_HOURS) {
        newAlerts.push({
          id: `alert-stuck-${product.id}`,
          productId: product.id,
          productName: `${product.clientName} (${product.specs.slice(0, 30)}...)`,
          type: 'stuck',
          message: `Product has been stuck in stage ${product.currentStage} for ${elapsedHours.toFixed(1)} hours (Threshold: ${STUCK_THRESHOLD_HOURS}h). Status is currently '${product.currentStatus}'.`,
          stage: product.currentStage,
          detectedAt: now.toISOString(),
          resolved: false
        });
      } else if (product.currentStatus === 'queued' && elapsedHours >= IDLE_THRESHOLD_HOURS) {
        // 5. Idle queue alert: Queued for more than 12 hours without work started
        newAlerts.push({
          id: `alert-idle-${product.id}`,
          productId: product.id,
          productName: `${product.clientName} (${product.specs.slice(0, 30)}...)`,
          type: 'idle',
          message: `Idle Queue Warning: Order has been queued in stage ${product.currentStage} for ${elapsedHours.toFixed(1)} hours without any manufacturing action.`,
          stage: product.currentStage,
          detectedAt: now.toISOString(),
          resolved: false
        });
      }
    }

    // 2. Overdue: targetDeliveryDate has passed
    const targetDate = new Date(product.targetDeliveryDate);
    if (now.getTime() > targetDate.getTime()) {
      newAlerts.push({
        id: `alert-overdue-${product.id}`,
        productId: product.id,
        productName: `${product.clientName} (${product.specs.slice(0, 30)}...)`,
        type: 'overdue',
        message: `Product has breached target delivery date (${targetDate.toLocaleDateString()}). Current stage: ${product.currentStage}.`,
        stage: product.currentStage,
        detectedAt: now.toISOString(),
        resolved: false
      });
    } else {
      // 3. At Risk (early warning): Remaining stages vs. remaining time
      // Simple heuristic: Each remaining stage takes on average 24 hours (1 day).
      // If remaining stages > remaining days * 1.5, mark as "at risk".
      const remainingDays = (targetDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
      const currentStageIndex = STAGES.indexOf(product.currentStage);
      const remainingStagesCount = STAGES.length - currentStageIndex;

      // If remaining stages is 5 and we have only 1 day left, it's highly at risk
      if (remainingStagesCount > remainingDays * 2.0 && remainingDays > 0) {
        newAlerts.push({
          id: `alert-atrisk-${product.id}`,
          productId: product.id,
          productName: `${product.clientName} (${product.specs.slice(0, 30)}...)`,
          type: 'at_risk',
          message: `At Risk of Delay: ${remainingStagesCount} remaining stages but only ${remainingDays.toFixed(1)} days until target delivery (${targetDate.toLocaleDateString()}).`,
          stage: product.currentStage,
          detectedAt: now.toISOString(),
          resolved: false
        });
      }
    }
  });

  // Keep existing resolved states if desired or fully replace alerts cache
  alerts = newAlerts;
}

// DB getters
export function getProducts() {
  products.forEach(p => syncReferenceDocuments(p));
  return products;
}

export function getProductById(id: string) {
  const p = products.find(p => p.id === id);
  if (p) syncReferenceDocuments(p);
  return p;
}

export function getHistoryLogs(productId?: string) {
  if (productId) {
    return historyLogs.filter(log => log.productId === productId).sort((a,b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }
  return historyLogs.sort((a,b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

export function getAlerts() {
  return alerts;
}

export function createProduct(data: Partial<Product>, role: Role, username: string): Product {
  const id = `prod-${Date.now()}`;
  const nowStr = new Date().toISOString();

  const newProduct: Product = {
    id,
    clientName: data.clientName || 'Unnamed Client',
    specs: data.specs || '',
    customizationNotes: data.customizationNotes || '',
    targetDeliveryDate: data.targetDeliveryDate || new Date(Date.now() + 7*24*60*60*1000).toISOString(),
    currentStage: 'SALES',
    currentStatus: 'queued',
    priority: data.priority || 'normal',
    customizationRequests: data.customizationRequests || [],
    documents: initializeAllChecklists(),
    stageTimestamps: {
      SALES: { enteredAt: nowStr },
      PDDAF: {}, MOLDING: {}, CASTING: {}, PRODUCTION: {}, PAINTING: {}, PACKING: {}
    },
    createdAt: nowStr,
    updatedAt: nowStr,
    // Stall-detection attributes so newly created orders are scorable too.
    productType: data.productType || 'standard',
    deliveryRegion: data.deliveryRegion || 'mindanao',
    quantity: data.quantity ?? 50,
    promisedDays: data.promisedDays
  };

  products.push(newProduct);

  // Append history log in a safe manner
  const newLog: HistoryLog = {
    id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    productId: id,
    action: 'REGISTER',
    stage: 'SALES',
    performedByRole: role,
    performedByUserName: username,
    timestamp: nowStr,
    details: `Registered order for ${newProduct.clientName}. Initial stage: SALES.`
  };
  historyLogs.push(newLog);

  evaluateAlerts();
  saveToDisk();

  return newProduct;
}

// Generate Reporting / Performance Metrics
export function getPerformanceMetrics(): PerformanceSummary {
  const now = new Date();
  
  // 1. Calculate Average time per stage based on history or completed stage durations
  // Let's analyze completed stages in products.
  const stageDurations: Record<Stage, number[]> = {
    SALES: [], PDDAF: [], MOLDING: [], CASTING: [], PRODUCTION: [], PAINTING: [], PACKING: []
  };

  products.forEach(p => {
    STAGES.forEach(stg => {
      const ts = p.stageTimestamps[stg];
      if (ts && ts.enteredAt && ts.managerApprovedAt) {
        const start = new Date(ts.enteredAt).getTime();
        const end = new Date(ts.managerApprovedAt).getTime();
        const durationHours = (end - start) / (1000 * 60 * 60);
        stageDurations[stg].push(durationHours);
      } else if (ts && ts.enteredAt && p.currentStage === stg && p.currentStatus !== 'delivered') {
        // Still active in this stage
        const start = new Date(ts.enteredAt).getTime();
        const end = now.getTime();
        const durationHours = (end - start) / (1000 * 60 * 60);
        // Track current active duration too for dynamic bottleneck identification
      }
    });
  });

  const stageMetrics: StageMetrics[] = STAGES.map(stg => {
    const durations = stageDurations[stg];
    const avg = durations.length > 0 ? durations.reduce((a,b) => a+b, 0) / durations.length : 12 + Math.random() * 12; // seeded realistic average if none finished yet
    const max = durations.length > 0 ? Math.max(...durations) : 24 + Math.random() * 12;
    const activeProducts = products.filter(p => p.currentStage === stg && p.currentStatus !== 'delivered');
    const stuck = alerts.filter(a => a.stage === stg && a.type === 'stuck').length;

    // Count document flow metrics for active products in this stage
    let totalInRequired = 0;
    let uploadedInCount = 0;
    let totalOutRequired = 0;
    let uploadedOutCount = 0;

    activeProducts.forEach(p => {
      const checklist = p.documents[stg] || [];
      checklist.forEach(doc => {
        if (doc.direction === 'IN') {
          totalInRequired++;
          if (doc.uploaded) {
            uploadedInCount++;
          }
        } else {
          totalOutRequired++;
          if (doc.uploaded) {
            uploadedOutCount++;
          }
        }
      });
    });

    return {
      stage: stg,
      stageLabel: stg,
      averageTimeHours: parseFloat(avg.toFixed(1)),
      productCount: activeProducts.length,
      maxTimeHours: parseFloat(max.toFixed(1)),
      stuckCount: stuck,
      totalInRequired,
      uploadedInCount,
      totalOutRequired,
      uploadedOutCount
    };
  });

  // Calculate global statistics
  const total = products.length;
  const delivered = products.filter(p => p.currentStatus === 'delivered').length;
  const active = total - delivered;

  // On-time delivery rate
  // Products that are delivered, did they deliver before or on their target date?
  const deliveredProducts = products.filter(p => p.currentStatus === 'delivered');
  let onTime = 0;
  deliveredProducts.forEach(p => {
    const target = new Date(p.targetDeliveryDate).getTime();
    const actual = p.deliveredAt ? new Date(p.deliveredAt).getTime() : target; // fallback
    if (actual <= target) {
      onTime++;
    }
  });
  const onTimeRate = deliveredProducts.length > 0 ? Math.round((onTime / deliveredProducts.length) * 100) : 100;

  // Identify bottleneck stage (the stage with the highest average time OR highest active count)
  let bottleneck: Stage | 'None' = 'None';
  let maxWeight = -1;
  stageMetrics.forEach(m => {
    // Bottleneck weight = avg time * 0.4 + active products count * 2.0 + stuck count * 5.0
    const weight = m.averageTimeHours * 0.1 + m.productCount * 2.5 + m.stuckCount * 4.0;
    if (weight > maxWeight && (m.productCount > 0 || m.stuckCount > 0)) {
      maxWeight = weight;
      bottleneck = m.stage;
    }
  });

  // Global average pipeline time for fully delivered items (hours)
  let totalDeliveredHoursSum = 0;
  deliveredProducts.forEach(p => {
    const start = new Date(p.createdAt).getTime();
    const end = p.deliveredAt ? new Date(p.deliveredAt).getTime() : now.getTime();
    totalDeliveredHoursSum += (end - start) / (1000 * 60 * 60);
  });
  const globalAvgHours = deliveredProducts.length > 0 ? parseFloat((totalDeliveredHoursSum / deliveredProducts.length).toFixed(1)) : 72.5;

  return {
    averageTimeHours: globalAvgHours,
    currentBottleneckStage: bottleneck,
    stagePerformance: stageMetrics,
    totalProductsCount: total,
    activeProductsCount: active,
    deliveredProductsCount: delivered,
    onTimeDeliveryRate: onTimeRate
  };
}
