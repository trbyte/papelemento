/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { 
  Check, 
  Clock, 
  AlertTriangle, 
  Truck, 
  ArrowRight,
  Sparkles
} from 'lucide-react';
import { Product, Stage, STAGES, STAGE_LABELS } from '../types';

interface PipelineStepperProps {
  product: Product;
}

const STAGE_SHORT_NAMES: Record<Stage, string> = {
  SALES: 'Sales Order',
  PDDAF: 'Design & Dev',
  MOLDING: 'Molding',
  CASTING: 'Casting',
  PRODUCTION: 'Production',
  PAINTING: 'Painting',
  PACKING: 'Packing'
};

export const PipelineStepper: React.FC<PipelineStepperProps> = ({ product }) => {
  const currentStageIndex = STAGES.indexOf(product.currentStage);
  const isDelivered = product.currentStatus === 'delivered';

  // Helper to format timestamps gracefully
  const formatTime = (isoString?: string) => {
    if (!isoString) return '';
    const date = new Date(isoString);
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + 
           date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
  };

  // Helper to calculate stage duration
  const getStageDuration = (stage: Stage, idx: number) => {
    const timestamps = product.stageTimestamps[stage];
    if (!timestamps || !timestamps.enteredAt) return null;

    const enteredTime = new Date(timestamps.enteredAt).getTime();
    
    // If completed (next stage has enteredAt, or this stage has managerApprovedAt/deliveredAt)
    let completedTime: number | null = null;
    
    if (timestamps.managerApprovedAt) {
      completedTime = new Date(timestamps.managerApprovedAt).getTime();
    } else if (idx < STAGES.length - 1) {
      // Look at next stage's enteredAt as fallback
      const nextStage = STAGES[idx + 1];
      const nextEnteredAt = product.stageTimestamps[nextStage]?.enteredAt;
      if (nextEnteredAt) {
        completedTime = new Date(nextEnteredAt).getTime();
      }
    } else if (isDelivered && product.deliveredAt) {
      completedTime = new Date(product.deliveredAt).getTime();
    }

    const endTime = completedTime || Date.now();
    const diffMs = endTime - enteredTime;
    const diffHours = diffMs / (1000 * 60 * 60);

    if (diffHours < 1) {
      const mins = Math.max(1, Math.round(diffMs / (1000 * 60)));
      return `${mins}m`;
    }
    if (diffHours < 24) {
      return `${diffHours.toFixed(1)}h`;
    }
    const days = Math.floor(diffHours / 24);
    const remHours = diffHours % 24;
    return `${days}d ${remHours.toFixed(0)}h`;
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6">
      
      {/* Dynamic Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-100 pb-4 gap-3">
        <div className="space-y-1">
          <span className="text-[10px] text-indigo-600 font-mono font-extrabold uppercase tracking-widest flex items-center space-x-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Interactive Workflow Progress Tracker</span>
          </span>
          <h4 className="font-display font-black text-slate-950 text-base">
            7-Stage Manufacturing Sequential Flow
          </h4>
        </div>
        <div className="flex items-center space-x-2 bg-slate-50 border border-slate-150 px-3 py-1.5 rounded-xl font-mono text-[11px] text-slate-500">
          <span>Current Queue:</span>
          <strong className="text-indigo-600 uppercase font-extrabold">
            {isDelivered ? 'Delivered' : STAGE_SHORT_NAMES[product.currentStage]}
          </strong>
        </div>
      </div>

      {/* Main Stepper Component (Grid on desktop, Stack on mobile) */}
      <div className="hidden lg:grid grid-cols-8 gap-4 relative pt-2">
        
        {/* Connecting Line Backing Layer */}
        <div className="absolute top-[34px] left-[6%] right-[6%] h-[2px] bg-slate-100 -z-0" />
        
        {/* Completed Line Backing Highlight */}
        {!isDelivered && currentStageIndex > 0 && (
          <div 
            className="absolute top-[34px] left-[6%] h-[2px] bg-emerald-500 -z-0 transition-all duration-500" 
            style={{ width: `${(currentStageIndex / 7) * 88}%` }}
          />
        )}
        {isDelivered && (
          <div className="absolute top-[34px] left-[6%] right-[6%] h-[2px] bg-emerald-500 -z-0 transition-all duration-500" />
        )}

        {/* Sequential Nodes */}
        {STAGES.map((stage, idx) => {
          const isCompleted = isDelivered || idx < currentStageIndex;
          const isActive = !isDelivered && idx === currentStageIndex;
          const isUpcoming = !isDelivered && idx > currentStageIndex;
          const isStageRejected = isActive && product.currentStatus === 'rejected';
          const isStageInProgress = isActive && product.currentStatus === 'in-progress';
          const isPendingApproval = isActive && (product.currentStatus === 'pending_head_review' || product.currentStatus === 'pending_manager_approval');
          const duration = getStageDuration(stage, idx);

          return (
            <div key={stage} className="flex flex-col items-center text-center space-y-3 z-10">
              
              {/* Step indicator circle */}
              <div className={`w-12 h-12 rounded-full flex items-center justify-center border-2 transition-all shadow-sm ${
                isCompleted 
                  ? 'bg-emerald-550 border-emerald-500 text-white bg-emerald-500 shadow-emerald-100' 
                  : isStageRejected
                    ? 'bg-red-50 border-red-500 text-red-600 animate-pulse'
                    : isStageInProgress
                      ? 'bg-blue-50 border-blue-600 text-blue-700 ring-4 ring-blue-50 animate-pulse'
                      : isPendingApproval
                        ? 'bg-purple-50 border-purple-600 text-purple-700 ring-4 ring-purple-50'
                        : isActive
                          ? 'bg-indigo-50 border-indigo-600 text-indigo-700 ring-4 ring-indigo-50 animate-pulse'
                          : 'bg-white border-slate-200 text-slate-400'
              }`}>
                {isCompleted ? (
                  <Check className="w-5 h-5 font-bold" />
                ) : isStageRejected ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : isActive ? (
                  <Clock className="w-5 h-5" />
                ) : (
                  <span className="font-mono text-xs font-bold">{idx + 1}</span>
                )}
              </div>

              {/* Step Info Text */}
              <div className="space-y-1">
                <span className={`text-[11px] font-bold block leading-tight ${
                  isActive ? 'text-slate-900 font-extrabold' : isCompleted ? 'text-emerald-700' : 'text-slate-400'
                }`}>
                  {STAGE_SHORT_NAMES[stage]}
                </span>
                
                {/* Visual Status micro-label */}
                {isActive && (
                  <span className={`text-[9px] font-mono font-extrabold uppercase px-1.5 py-0.5 rounded block mx-auto w-max ${
                    isStageRejected ? 'bg-red-100 text-red-700' :
                    isStageInProgress ? 'bg-blue-100 text-blue-700' :
                    isPendingApproval ? 'bg-purple-100 text-purple-700' :
                    'bg-slate-100 text-slate-600'
                  }`}>
                    {product.currentStatus === 'queued' ? 'Queued' : product.currentStatus.replace('_', ' ')}
                  </span>
                )}

                {/* Processing duration */}
                {duration && (
                  <span className="text-[10px] font-mono text-slate-500 font-medium block">
                    {isCompleted ? 'Took ' : 'Active: '} {duration}
                  </span>
                )}

                {/* Entry or approval timestamp */}
                {product.stageTimestamps[stage]?.enteredAt && (
                  <span className="text-[9px] font-mono text-slate-400 block max-w-[110px] truncate" title={formatTime(product.stageTimestamps[stage]?.enteredAt)}>
                    In: {new Date(product.stageTimestamps[stage]?.enteredAt || '').toLocaleDateString()}
                  </span>
                )}
              </div>
            </div>
          );
        })}

        {/* 8th Final Node: DELIVERY */}
        <div className="flex flex-col items-center text-center space-y-3 z-10">
          <div className={`w-12 h-12 rounded-full flex items-center justify-center border-2 transition-all shadow-sm ${
            isDelivered 
              ? 'bg-emerald-600 border-emerald-600 text-white shadow-emerald-100' 
              : 'bg-white border-slate-200 text-slate-400'
          }`}>
            <Truck className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <span className={`text-[11px] font-bold block leading-tight ${
              isDelivered ? 'text-emerald-700 font-extrabold' : 'text-slate-400'
            }`}>
              Delivered
            </span>
            {isDelivered && product.deliveredAt && (
              <>
                <span className="text-[10px] font-mono text-slate-500 font-medium block">
                  Shipped
                </span>
                <span className="text-[9px] font-mono text-slate-400 block">
                  {new Date(product.deliveredAt).toLocaleDateString()}
                </span>
              </>
            )}
            {!isDelivered && (
              <span className="text-[9px] font-mono text-slate-350 block">
                Pending Final QA
              </span>
            )}
          </div>
        </div>

      </div>

      {/* Mobile-Friendly Vertical Flow Stepper */}
      <div className="lg:hidden space-y-4 pt-1">
        {STAGES.map((stage, idx) => {
          const isCompleted = isDelivered || idx < currentStageIndex;
          const isActive = !isDelivered && idx === currentStageIndex;
          const isUpcoming = !isDelivered && idx > currentStageIndex;
          const isStageRejected = isActive && product.currentStatus === 'rejected';
          const isStageInProgress = isActive && product.currentStatus === 'in-progress';
          const isPendingApproval = isActive && (product.currentStatus === 'pending_head_review' || product.currentStatus === 'pending_manager_approval');
          const duration = getStageDuration(stage, idx);

          return (
            <div key={stage} className="flex items-start space-x-4 border-l-2 border-slate-100 pl-4 ml-3.5 relative">
              
              {/* Dot indicator aligned left */}
              <div className={`w-8 h-8 rounded-full flex items-center justify-center border-2 absolute -left-4 top-0 transition-all ${
                isCompleted 
                  ? 'bg-emerald-500 border-emerald-500 text-white' 
                  : isStageRejected
                    ? 'bg-red-50 border-red-500 text-red-600'
                    : isActive
                      ? 'bg-indigo-50 border-indigo-600 text-indigo-700 ring-2 ring-indigo-50'
                      : 'bg-white border-slate-200 text-slate-400'
              }`}>
                {isCompleted ? (
                  <Check className="w-4 h-4 font-bold" />
                ) : isStageRejected ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : isActive ? (
                  <Clock className="w-4 h-4" />
                ) : (
                  <span className="font-mono text-[10px] font-bold">{idx + 1}</span>
                )}
              </div>

              {/* Info text box on right */}
              <div className="flex-1 min-w-0 flex items-center justify-between pb-2 border-b border-slate-50 gap-4">
                <div className="space-y-0.5">
                  <h5 className={`text-xs font-bold ${
                    isActive ? 'text-slate-900 font-extrabold' : isCompleted ? 'text-slate-700' : 'text-slate-400'
                  }`}>
                    Stage {idx + 1}: {STAGE_LABELS[stage].split('.')[1].trim()}
                  </h5>
                  
                  {isActive && (
                    <div className="flex items-center space-x-2 pt-0.5">
                      <span className={`text-[9px] font-mono font-extrabold uppercase px-1.5 py-0.5 rounded ${
                        isStageRejected ? 'bg-red-100 text-red-700' :
                        isStageInProgress ? 'bg-blue-100 text-blue-700' :
                        isPendingApproval ? 'bg-purple-100 text-purple-700' :
                        'bg-slate-100 text-slate-600'
                      }`}>
                        {product.currentStatus === 'queued' ? 'Queued' : product.currentStatus.replace('_', ' ')}
                      </span>
                      {duration && (
                        <span className="text-[10px] font-mono text-slate-500">
                          Elapsed: {duration}
                        </span>
                      )}
                    </div>
                  )}

                  {isCompleted && duration && (
                    <p className="text-[10px] font-mono text-slate-500">
                      Processing duration: <span className="font-semibold text-slate-700">{duration}</span>
                    </p>
                  )}
                </div>

                {product.stageTimestamps[stage]?.enteredAt && (
                  <span className="text-[9px] font-mono text-slate-400 text-right shrink-0">
                    Entered: {new Date(product.stageTimestamps[stage]?.enteredAt || '').toLocaleDateString()}
                  </span>
                )}
              </div>
            </div>
          );
        })}

        {/* 8th Delivery stage */}
        <div className="flex items-start space-x-4 pl-4 ml-3.5 relative">
          <div className={`w-8 h-8 rounded-full flex items-center justify-center border-2 absolute -left-4 top-0 transition-all ${
            isDelivered 
              ? 'bg-emerald-600 border-emerald-600 text-white' 
              : 'bg-white border-slate-200 text-slate-400'
          }`}>
            <Truck className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0 flex items-center justify-between pb-2 gap-4">
            <div className="space-y-0.5">
              <h5 className={`text-xs font-bold ${isDelivered ? 'text-emerald-700 font-extrabold' : 'text-slate-400'}`}>
                Stage 8: Final Customer Shipment
              </h5>
              {isDelivered && product.deliveredAt && (
                <p className="text-[10px] font-mono text-slate-500">
                  Shipped & Handed Over successfully.
                </p>
              )}
            </div>
            {isDelivered && product.deliveredAt && (
              <span className="text-[9px] font-mono text-slate-400 text-right shrink-0">
                Delivered: {new Date(product.deliveredAt).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>
      </div>

    </div>
  );
};
