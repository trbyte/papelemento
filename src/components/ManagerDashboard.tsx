/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { 
  ShieldAlert, 
  CheckSquare, 
  AlertTriangle, 
  Layers, 
  Clock, 
  ArrowRight,
  Sparkles,
  Inbox
} from 'lucide-react';
import { Product, Stage, STAGES, STAGE_LABELS, HistoryLog, Alert } from '../types';
import { ProductCardDetail } from './ProductCardDetail';

interface ManagerDashboardProps {
  products: Product[];
  historyLogs: HistoryLog[];
  alerts: Alert[];
  onUploadDocument: (productId: string, docName: string, file: File) => Promise<void>;
  onManagerAction: (productId: string, action: 'approve' | 'reject', reason?: string) => Promise<void>;
  onTriggerWatchdog: () => void;
}

export const ManagerDashboard: React.FC<ManagerDashboardProps> = ({
  products,
  historyLogs,
  alerts,
  onUploadDocument,
  onManagerAction,
  onTriggerWatchdog
}) => {
  const [selectedStageFilter, setSelectedStageFilter] = useState<Stage | 'ALL'>('ALL');

  // Filter products waiting for Manager Approval
  const pendingApprovals = products.filter(p => p.currentStatus === 'pending_manager_approval');

  // Filter alerts
  const activeAlerts = alerts.filter(a => !a.resolved);

  // Group active products count by stage
  const getStageCount = (stage: Stage) => {
    return products.filter(p => p.currentStage === stage && p.currentStatus !== 'delivered').length;
  };

  // Filtered product listing based on column filter selection
  const activeProducts = products.filter(p => p.currentStatus !== 'delivered');
  const filteredProducts = selectedStageFilter === 'ALL'
    ? activeProducts
    : activeProducts.filter(p => p.currentStage === selectedStageFilter);

  return (
    <div className="space-y-8">
      
      {/* 7-Stage Pipeline Board Visualizer */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
        <h3 className="font-display font-bold text-base text-slate-900 mb-2 flex items-center space-x-2">
          <Layers className="w-5 h-5 text-indigo-600" />
          <span>7-Stage Manufacturing Pipeline Queues</span>
        </h3>
        <p className="text-xs text-slate-500 mb-6">
          Overview of active products inside the shop floor. Click any stage card to filter the grid below.
        </p>

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
          {STAGES.map((stg) => {
            const count = getStageCount(stg);
            const isSelected = selectedStageFilter === stg;
            const hasStuck = activeAlerts.some(a => a.stage === stg && a.type === 'stuck');

            return (
              <button
                key={stg}
                onClick={() => setSelectedStageFilter(isSelected ? 'ALL' : stg)}
                className={`relative p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                  isSelected 
                    ? 'bg-slate-900 border-slate-900 text-white shadow-md scale-[1.02]' 
                    : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100 hover:border-slate-300'
                }`}
              >
                <span className="text-[10px] font-mono font-bold tracking-wider uppercase block mb-1">
                  STAGE {STAGES.indexOf(stg) + 1}
                </span>
                
                <h4 className={`font-display font-bold text-xs truncate ${isSelected ? 'text-white' : 'text-slate-900'}`}>
                  {stg}
                </h4>

                <div className="mt-3 flex items-center justify-between">
                  <span className={`text-base font-black font-display ${isSelected ? 'text-emerald-300' : 'text-indigo-600'}`}>
                    {count}
                  </span>
                  
                  {hasStuck && (
                    <span className="w-2.5 h-2.5 bg-amber-500 rounded-full animate-ping" title="Stuck product alert inside stage" />
                  )}
                </div>

                {isSelected && (
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-slate-900 rotate-45" />
                )}
              </button>
            );
          })}
        </div>

        {selectedStageFilter !== 'ALL' && (
          <div className="mt-4 flex items-center justify-between text-xs text-slate-500 bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200">
            <span>Filtering listing by: <strong>{STAGE_LABELS[selectedStageFilter]}</strong></span>
            <button 
              onClick={() => setSelectedStageFilter('ALL')}
              className="text-indigo-600 font-bold hover:underline"
            >
              Clear Filter
            </button>
          </div>
        )}
      </div>

      {/* Immediate Attention Needed: Alerts and Pendings */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left/Middle: Pendings Review Panel */}
        <div className="lg:col-span-2 space-y-4">
          <h3 className="text-xs font-bold font-mono uppercase text-slate-400 tracking-wider flex items-center space-x-1.5">
            <Inbox className="w-4 h-4 text-purple-600" />
            <span>Pending Manager Approval ({pendingApprovals.length})</span>
          </h3>

          {pendingApprovals.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl py-12 px-6 text-center text-slate-400 text-sm flex flex-col items-center justify-center space-y-3 shadow-sm">
              <CheckSquare className="w-8 h-8 text-emerald-400" />
              <div>
                <p className="font-semibold text-slate-700">All complete work orders are fully audited!</p>
                <p className="text-xs text-slate-400 mt-0.5">When Department Heads endorse checklists, orders will queue here for signature.</p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {pendingApprovals.map(product => (
                <ProductCardDetail
                  key={product.id}
                  product={product}
                  userRole="Manufacturing Manager"
                  historyLogs={historyLogs}
                  onUploadDocument={onUploadDocument}
                  onManagerAction={onManagerAction}
                />
              ))}
            </div>
          )}
        </div>

        {/* Right: AI Alerts Feed */}
        <div className="lg:col-span-1 space-y-4">
          <h3 className="text-xs font-bold font-mono uppercase text-slate-400 tracking-wider flex items-center space-x-1.5">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <span>AI Watchdog Diagnostics</span>
          </h3>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
              <div className="space-y-0.5">
                <span className="font-semibold text-slate-800 text-xs block">Active Alerts Feed</span>
                <span className="text-[9px] font-mono text-slate-400 flex items-center space-x-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Proactive Watchdog Active</span>
                </span>
              </div>
              <button 
                onClick={onTriggerWatchdog}
                className="text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-2.5 py-1 rounded-lg shrink-0 transition-colors"
                title="Proactive scanning occurs automatically. Click to force check."
              >
                Scan Now
              </button>
            </div>

            {activeAlerts.length === 0 ? (
              <div className="text-center py-10 text-slate-400 text-xs font-mono">
                No pipeline bottlenecks or delivery breaches flagged.
              </div>
            ) : (
              <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
                {activeAlerts.map(alert => (
                  <div 
                    key={alert.id} 
                    className={`p-3 rounded-xl border text-xs space-y-1.5 transition-all ${
                      alert.type === 'overdue' ? 'bg-rose-50/50 border-rose-200' :
                      alert.type === 'stuck' ? 'bg-amber-50/50 border-amber-200' :
                      alert.type === 'rejected' ? 'bg-red-50/50 border-red-200 animate-pulse' :
                      alert.type === 'idle' ? 'bg-purple-50/50 border-purple-200' :
                      'bg-sky-50/50 border-sky-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 truncate block max-w-[120px]" title={alert.productName}>
                        {alert.productName}
                      </span>
                      <span className={`text-[9px] font-bold font-mono uppercase px-1.5 py-0.5 rounded shrink-0 ${
                        alert.type === 'overdue' ? 'bg-rose-100 text-rose-700' :
                        alert.type === 'stuck' ? 'bg-amber-100 text-amber-700' :
                        alert.type === 'rejected' ? 'bg-red-150 text-red-850 bg-red-100 text-red-700 font-extrabold' :
                        alert.type === 'idle' ? 'bg-purple-100 text-purple-700' :
                        'bg-sky-100 text-sky-700'
                      }`}>
                        {alert.type.replace('_', ' ')}
                      </span>
                    </div>

                    <p className="text-slate-600 leading-relaxed text-[11px]">
                      {alert.message}
                    </p>

                    <div className="flex items-center justify-between text-[9px] font-mono text-slate-400 pt-1 border-t border-slate-100">
                      <span>Detected: {new Date(alert.detectedAt).toLocaleTimeString()}</span>
                      <span className="font-semibold text-slate-500">Stage: {alert.stage}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

      </div>

      {/* Column Filtered Pipeline Listing */}
      <div className="space-y-4">
        <h3 className="text-xs font-bold font-mono uppercase text-slate-400 tracking-wider flex items-center space-x-1.5">
          <Layers className="w-4 h-4 text-slate-600" />
          <span>Active Workshop Operations Listing ({filteredProducts.length})</span>
        </h3>

        {filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl py-12 px-6 text-center text-slate-400 text-sm">
            No active orders inside selected filter stage.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredProducts
              .sort((a, b) => {
                const rank = (p: string) => (p === 'rush' ? 3 : p === 'high' ? 2 : p === 'normal' ? 1 : 0);
                return rank(b.priority) - rank(a.priority);
              })
              .map(product => (
                <ProductCardDetail
                  key={product.id}
                  product={product}
                  userRole="Manufacturing Manager"
                  historyLogs={historyLogs}
                  onUploadDocument={onUploadDocument}
                  onManagerAction={onManagerAction}
                />
              ))}
          </div>
        )}
      </div>

    </div>
  );
};
