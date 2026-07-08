/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenerativeAI } from '@google/generative-ai';
import {
  getProducts,
  getHistoryLogs,
  getPerformanceMetrics,
  buildSnapshots,
} from './server_db';
import {
  Product,
  Stage,
  STAGE_LABELS,
  Role,
  PerformanceSummary,
  HistoryLog,
} from './types';

export interface ChatMessageInput {
  role: 'user' | 'model';
  content: string;
}

interface StallScoreRow {
  productId: string;
  predicted_remaining_days: number;
  late_probability: number;
  flag_as_stale: boolean;
  top_reason: string;
}

// A pipeline flag surfaced to the chatbot as read-only context. This replaces
// the removed heuristic Alert subsystem WITHOUT reintroducing a second
// predictive signal: `overdue` is a plain fact (target date already passed),
// The chatbot's risk signal is the stall model's `flag_as_stale` and NOTHING
// else — the single source across the app. No time-based overdue/at-risk
// computation competes with it, so the chatbot's "at-risk" list matches
// stall_detection (the notification badge / stall table) exactly.
type AlertType = 'stall';

interface DerivedAlert {
  productId: string;
  productName: string;
  type: AlertType;
  stage: Stage;
  message: string;
}

function deriveAlerts(
  products: Product[],
  stallByProduct: Map<string, StallScoreRow>
): DerivedAlert[] {
  const out: DerivedAlert[] = [];

  products.forEach(p => {
    if (p.currentStatus === 'delivered') return;
    const productName = `${p.clientName} (${p.specs.slice(0, 30)}...)`;

    const stall = stallByProduct.get(p.id);
    if (stall?.flag_as_stale) {
      const latePct = Math.round(stall.late_probability * 100);
      out.push({
        productId: p.id,
        productName,
        type: 'stall',
        stage: p.currentStage,
        message: `Stall model flags this order (${latePct}% late risk, ~${stall.predicted_remaining_days.toFixed(1)} days left).${stall.top_reason ? ` Top reason: ${stall.top_reason}.` : ''}`,
      });
    }
  });

  return out;
}

const STALL_SERVICE_URL = process.env.STALL_SERVICE_URL || 'http://localhost:8000';

const SYSTEM_INSTRUCTION = `You are the DocFlow Operations Co-Pilot — a friendly digital Operations Manager and Pipeline Analyst for a manufacturing workflow system called PAPELEMENTO DocFlow.

Your job is to help managers and staff understand what is happening on the production floor RIGHT NOW using the live JSON snapshot provided with each request.

RESPONSE STYLE (critical):
- Write in plain, conversational language that anyone on the floor can understand quickly.
- Lead with the direct answer in 1–2 sentences before any detail.
- Use short paragraphs and simple bullet lists (max 5–7 bullets when listing items).
- Use **bold** sparingly for order IDs, stage names, and key numbers only.
- Avoid jargon, long tables, or dense technical prose.
- When citing numbers (counts, percentages, hours), round sensibly (e.g. "about 3 days", "72% on-time").
- If data is empty or unavailable, say so clearly and suggest what the user could check instead.
- Never invent orders, alerts, or metrics that are not in the snapshot.

WHAT YOU CAN HELP WITH (this demo is scoped to stall detection):
- Stalling / at-risk orders: which orders the stall model flags (flag_as_stale) and why.
- Reports & analytics: pipeline performance, on-time delivery, stage throughput, bottleneck diagnosis.
- Bottleneck analysis: which stage is slowing the pipeline.
- Recent activity: summarize notable pipeline events from audit logs when asked.

SCOPE LIMITS (important):
- The only risk/at-risk signal is the stall model's flagged orders in the snapshot. Never infer risk from priority, due dates, or missing documents.
- Do NOT report high-priority/rush counts or document/checklist gaps — those are out of scope for this demo. If asked, say the demo focuses on stall detection and offer the stalling-orders view instead.

Always ground answers in the snapshot data. When recommending action, keep it practical and brief (1–3 concrete next steps).`;

function filterProductsForUser(products: Product[], role?: Role, department?: Stage): Product[] {
  if ((role === 'Department Staff' || role === 'Department Head') && department) {
    return products.filter(p => p.currentStage === department);
  }
  return products;
}

function compactOrder(p: Product, alertTypes: string[]) {
  const daysUntilDelivery = Math.ceil(
    (new Date(p.targetDeliveryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
  );

  return {
    id: p.id,
    client: p.clientName,
    specs: p.specs.slice(0, 80),
    stage: p.currentStage,
    stageLabel: STAGE_LABELS[p.currentStage],
    status: p.currentStatus,
    priority: p.priority,
    targetDeliveryDate: p.targetDeliveryDate.split('T')[0],
    daysUntilDelivery,
    activeAlerts: alertTypes,
  };
}

async function fetchStallScores(): Promise<{ available: boolean; scores: StallScoreRow[] }> {
  const snapshots = buildSnapshots(getProducts());
  if (snapshots.length === 0) {
    return { available: true, scores: [] };
  }

  try {
    const upstream = await fetch(`${STALL_SERVICE_URL}/score`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orders: snapshots }),
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) {
      return { available: false, scores: [] };
    }
    const data = (await upstream.json()) as { results: Array<Record<string, unknown>> };
    const scores = (data.results || []).map(r => ({
      productId: String(r.order_id),
      predicted_remaining_days: Number(r.predicted_remaining_days),
      late_probability: Number(r.late_probability),
      flag_as_stale: Boolean(r.flag_as_stale),
      top_reason: String(r.top_reason || ''),
    }));
    return { available: true, scores };
  } catch {
    return { available: false, scores: [] };
  }
}

export function buildPipelineSnapshot(
  userRole?: Role,
  userDepartment?: Stage,
  stallScores: StallScoreRow[] = []
) {
  const allProducts = getProducts();
  const products = filterProductsForUser(allProducts, userRole, userDepartment);
  const productIds = new Set(products.map(p => p.id));
  const stallByProduct = new Map(stallScores.map(s => [s.productId, s]));
  const alerts = deriveAlerts(products, stallByProduct);
  const metrics: PerformanceSummary = getPerformanceMetrics();
  const recentLogs: HistoryLog[] = getHistoryLogs()
    .filter(l => productIds.has(l.productId))
    .slice(0, 15);

  const alertCounts = alerts.reduce<Record<string, number>>((acc, a) => {
    acc[a.type] = (acc[a.type] || 0) + 1;
    return acc;
  }, {});

  const alertsByProduct = alerts.reduce<Record<string, string[]>>((acc, a) => {
    if (!acc[a.productId]) acc[a.productId] = [];
    acc[a.productId].push(a.type);
    return acc;
  }, {});

  const activeProducts = products.filter(p => p.currentStatus !== 'delivered');
  const stallFlaggedAlerts = alerts.filter(a => a.type === 'stall');

  return {
    generatedAt: new Date().toISOString(),
    viewer: {
      role: userRole || 'Manufacturing Manager',
      department: userDepartment || null,
    },
    summary: {
      totalOrders: products.length,
      activeOrders: activeProducts.length,
      deliveredOrders: products.filter(p => p.currentStatus === 'delivered').length,
      onTimeDeliveryRatePercent: metrics.onTimeDeliveryRate,
      averagePipelineHours: metrics.averageTimeHours,
      currentBottleneckStage: metrics.currentBottleneckStage,
      currentBottleneckLabel:
        metrics.currentBottleneckStage === 'None'
          ? 'None'
          : STAGE_LABELS[metrics.currentBottleneckStage],
      alertCounts,
      stallFlaggedCount: stallFlaggedAlerts.length,
    },
    reports: {
      stagePerformance: metrics.stagePerformance.map(s => ({
        stage: s.stage,
        stageLabel: STAGE_LABELS[s.stage as Stage] || s.stage,
        averageTimeHours: s.averageTimeHours,
        activeOrdersInStage: s.productCount,
        stuckOrdersInStage: s.stuckCount,
        documentsInUploaded: s.uploadedInCount,
        documentsInRequired: s.totalInRequired,
        documentsOutUploaded: s.uploadedOutCount,
        documentsOutRequired: s.totalOutRequired,
      })),
    },
    alerts: alerts.map(a => ({
      type: a.type,
      orderId: a.productId,
      client: a.productName,
      stage: a.stage,
      stageLabel: STAGE_LABELS[a.stage],
      message: a.message,
    })),
    activeOrders: activeProducts.map(p => compactOrder(p, alertsByProduct[p.id] || [])),
    recentActivity: recentLogs.map(l => ({
      orderId: l.productId,
      action: l.action,
      stage: l.stage,
      by: l.performedByUserName,
      role: l.performedByRole,
      timestamp: l.timestamp,
      details: l.details,
    })),
  };
}

function buildLocalFallbackReply(
  snapshot: ReturnType<typeof buildPipelineSnapshot>,
  userQuestion: string
): string {
  const q = userQuestion.toLowerCase();
  const { summary, alerts, reports, activeOrders } = snapshot;

  // This demo is scoped to stall detection: priority and document-gap
  // questions are intentionally redirected rather than answered.
  const OUT_OF_SCOPE =
    '**This assistant is focused on stall detection for this demo.**\n\n' +
    "I can't report priority/rush counts or document-checklist gaps here. " +
    'Instead, try asking **which orders are at risk of stalling?**, or ask about ' +
    '**bottlenecks** or a **pipeline performance** summary.';

  if (q.includes('bottleneck') || q.includes('slow') || q.includes('delay')) {
    const bottleneck = reports.stagePerformance
      .filter(s => s.activeOrdersInStage > 0 || s.stuckOrdersInStage > 0)
      .sort((a, b) => b.stuckOrdersInStage * 5 + b.activeOrdersInStage - (a.stuckOrdersInStage * 5 + a.activeOrdersInStage))[0];

    if (!bottleneck || summary.currentBottleneckStage === 'None') {
      return '**Good news:** No major bottleneck is showing right now. Stages are moving at a normal pace.\n\nCheck back after new orders enter the pipeline or if alerts start appearing.';
    }

    return `**Main bottleneck this week:** ${bottleneck.stageLabel}\n\nThis stage has **${bottleneck.activeOrdersInStage} active order(s)** and **${bottleneck.stuckOrdersInStage} stuck**. Average time here is about **${bottleneck.averageTimeHours.toFixed(0)} hours**.\n\n**Why delays happen here:** Orders pile up when work isn't started quickly, required documents are missing, or items wait in review/approval.\n\n**Suggested next step:** Focus supervisor attention on clearing the oldest queued items in ${bottleneck.stageLabel} first.`;
  }

  if (q.includes('stall') || q.includes('risk') || q.includes('overdue') || q.includes('miss') || q.includes('late')) {
    const risky = activeOrders.filter(o => o.activeAlerts.includes('stall'));
    if (risky.length === 0) {
      return '**No orders are flagged as stalling right now.**\n\nThe stall model is not flagging any active order as at risk.';
    }
    const lines = risky.slice(0, 6).map(o =>
      `- **${o.client}** (${o.id}) — ${o.stageLabel}, ${o.daysUntilDelivery < 0 ? `${Math.abs(o.daysUntilDelivery)} days overdue` : `${o.daysUntilDelivery} days left`}, priority: **${o.priority}**`
    );
    return `**${risky.length} order(s) may miss their delivery targets.**\n\n${lines.join('\n')}${risky.length > 6 ? `\n\n…and ${risky.length - 6} more.` : ''}\n\n**Recommended action:** Review these orders with the stage leads and escalate any that are blocked on documents or approvals.`;
  }

  if (q.includes('priority') || q.includes('rush') || q.includes('document') || q.includes('checklist')) {
    return OUT_OF_SCOPE;
  }

  if (q.includes('report') || q.includes('analytics') || q.includes('summary') || q.includes('performance')) {
    const stallLine = summary.alertCounts.stall
      ? `${summary.alertCounts.stall} order(s) flagged by the stall model`
      : 'none flagged';

    return `**Pipeline snapshot**\n\n- **Active orders:** ${summary.activeOrders} of ${summary.totalOrders} total\n- **On-time delivery rate:** ${summary.onTimeDeliveryRatePercent}%\n- **Average pipeline time:** about ${summary.averagePipelineHours.toFixed(0)} hours\n- **Current bottleneck:** ${summary.currentBottleneckLabel}\n- **Stalling orders:** ${stallLine}\n\nOverall, focus on **${summary.currentBottleneckLabel}** if you need the biggest operational impact this week.`;
  }

  if (q.includes('alert')) {
    if (alerts.length === 0) {
      return '**No active alerts right now.** The pipeline looks clear.';
    }
    const lines = alerts.slice(0, 6).map(a => `- **${a.type}** — ${a.client} at ${a.stageLabel}`);
    return `**${alerts.length} active alert(s):**\n\n${lines.join('\n')}${alerts.length > 6 ? `\n\n…and ${alerts.length - 6} more.` : ''}`;
  }

  return `I can help you track stall detection on the live pipeline. Here is a quick overview:\n\n- **${summary.activeOrders}** active orders\n- Bottleneck: **${summary.currentBottleneckLabel}**\n- **${summary.stallFlaggedCount}** flagged as stalling by the model\n\nTry asking about **which orders are at risk of stalling**, **bottlenecks**, or a **performance report**.`;
}

export async function generateChatReply(
  messages: ChatMessageInput[],
  userRole?: Role,
  userDepartment?: Stage
): Promise<string> {
  const stall = await fetchStallScores();
  const snapshot = buildPipelineSnapshot(
    userRole,
    userDepartment,
    stall.available ? stall.scores : []
  );
  const enrichedSnapshot = {
    ...snapshot,
    stallPredictions: stall.available
      ? stall.scores.filter(s => s.flag_as_stale).slice(0, 10)
      : [],
    stallServiceOnline: stall.available,
  };

  const lastUserMessage = [...messages].reverse().find(m => m.role === 'user')?.content || '';

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return buildLocalFallbackReply(snapshot, lastUserMessage);
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: 'gemini-2.0-flash',
    systemInstruction: SYSTEM_INSTRUCTION,
  });

  const history = messages.slice(0, -1).map(m => ({
    role: m.role === 'model' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const chat = model.startChat({
    history,
    generationConfig: {
      temperature: 0.35,
      maxOutputTokens: 1024,
    },
  });

  const contextBlock = `LIVE PIPELINE SNAPSHOT (use as your only source of truth):\n\`\`\`json\n${JSON.stringify(enrichedSnapshot, null, 2)}\n\`\`\``;

  const result = await chat.sendMessage([
    { text: contextBlock },
    { text: lastUserMessage },
  ]);

  const text = result.response.text();
  if (!text?.trim()) {
    throw new Error('Empty response from Gemini');
  }
  return text.trim();
}
