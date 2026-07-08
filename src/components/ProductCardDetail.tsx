/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  FileText, 
  Upload, 
  Clock, 
  CheckCircle, 
  AlertTriangle, 
  XCircle, 
  FileCheck, 
  Users, 
  Calendar, 
  Info,
  ChevronDown,
  ChevronUp,
  Lock,
  Shield,
  ArrowLeft,
  FileCode,
  Sparkles,
  CheckCircle2
} from 'lucide-react';
import { Product, HistoryLog, STAGE_LABELS, Stage, STAGES, STAGE_LABELS as FULL_STAGE_LABELS } from '../types';
import { PipelineStepper } from './PipelineStepper';

interface ProductCardDetailProps {
  product: Product;
  userRole: string;
  userDept?: Stage;
  historyLogs: HistoryLog[];
  onUploadDocument: (productId: string, docName: string, file: File) => Promise<void>;
  onStartWork?: (productId: string) => Promise<void>;
  onCompleteWork?: (productId: string) => Promise<void>;
  onHeadSubmit?: (productId: string, action: 'submit' | 'reject', reason?: string) => Promise<void>;
  onManagerAction?: (productId: string, action: 'approve' | 'reject', reason?: string) => Promise<void>;
  onBack?: () => void;
}

const STAGE_SHORT_NAMES: Record<Stage, string> = {
  SALES: 'Sales',
  PDDAF: 'PDDAF',
  MOLDING: 'Molding',
  CASTING: 'Casting',
  PRODUCTION: 'Production',
  PAINTING: 'Painting',
  PACKING: 'Packing'
};

export const ProductCardDetail: React.FC<ProductCardDetailProps> = ({
  product,
  userRole,
  userDept,
  historyLogs,
  onUploadDocument,
  onStartWork,
  onCompleteWork,
  onHeadSubmit,
  onManagerAction,
  onBack
}) => {
  const [dragActive, setDragActive] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [localLogs, setLocalLogs] = useState<HistoryLog[]>([]);
  const [showRejectInput, setShowRejectInput] = useState(false);

  // Filter logs for this product
  useEffect(() => {
    setLocalLogs(historyLogs.filter(log => log.productId === product.id));
  }, [historyLogs, product.id]);

  const currentStageIndex = STAGES.indexOf(product.currentStage);
  const isDelivered = product.currentStatus === 'delivered';

  // Role permissions
  const isManager = userRole === 'Manufacturing Manager';
  const isAuthorizedHead = (userRole === 'Department Head' && userDept === product.currentStage) || (userRole === 'Sales' && product.currentStage === 'SALES');
  const isAuthorizedStaff = (userRole === 'Department Staff' && userDept === product.currentStage) || (userRole === 'Sales' && product.currentStage === 'SALES');

  // Documents checklists
  const currentChecklist = product.documents[product.currentStage] || [];
  const allRequiredUploaded = currentChecklist
    .filter(item => item.required)
    .every(item => item.uploaded);

  // Calculate days left
  const daysLeft = Math.ceil(
    (new Date(product.targetDeliveryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
  );

  // Drag and drop handlers
  const handleDrag = (e: React.DragEvent, docName: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(docName);
    } else if (e.type === "dragleave") {
      setDragActive(null);
    }
  };

  const handleDrop = async (e: React.DragEvent, docName: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(null);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      await handleFileUpload(docName, file);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>, docName: string) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      await handleFileUpload(docName, file);
    }
  };

  const handleFileUpload = async (docName: string, file: File) => {
    setIsActionLoading(true);
    try {
      await onUploadDocument(product.id, docName, file);
    } catch (err) {
      console.error(err);
    } finally {
      setIsActionLoading(false);
    }
  };

  // Helper to format ISO strings
  const formatDate = (isoStr?: string) => {
    if (!isoStr) return '';
    const date = new Date(isoStr);
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) + ' ' +
           date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: true });
  };

  // Get active AI flags if any
  const getAiWatchdogFlags = () => {
    if (daysLeft < 0) {
      return {
        type: 'overdue',
        message: `✦ AI note — this order PO-${product.id} has breached its delivery date by ${Math.abs(daysLeft)} day(s). Flagged so it receives high-priority dispatch.`
      };
    } else if (product.currentStatus === 'queued' && daysLeft <= 2) {
      return {
        type: 'at_risk',
        message: `✦ AI note — PO-${product.id} has only ${daysLeft} day(s) remaining, but is currently stuck in queue. Flagged so it doesn't slip.`
      };
    } else if (product.currentStatus === 'rejected') {
      return {
        type: 'rejected',
        message: `✦ AI note — This document has been returned with remarks. Corrective file uploads are required by staff.`
      };
    }
    return null;
  };

  const aiFlag = getAiWatchdogFlags();

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      
      {/* Top Header Selector & Back Action */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-2 border-b border-slate-100">
        <button 
          onClick={onBack}
          className="group text-xs font-bold text-slate-500 hover:text-slate-900 transition-colors flex items-center space-x-1.5 py-1"
        >
          <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
          <span>Back to documents list</span>
        </button>

        {/* Action Controls for Quick Sign-Off (aligned 1d & 2c top-right) */}
        <div className="flex items-center space-x-2">
          {/* Staff Buttons */}
          {product.currentStatus !== 'delivered' && isAuthorizedStaff && (
            <>
              {(product.currentStatus === 'queued' || product.currentStatus === 'rejected') && (
                <button
                  onClick={async () => {
                    setIsActionLoading(true);
                    if (onStartWork) await onStartWork(product.id);
                    setIsActionLoading(false);
                  }}
                  disabled={isActionLoading}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs px-4 py-2 rounded-xl shadow-sm transition-all cursor-pointer"
                >
                  Start Work
                </button>
              )}
              {product.currentStatus === 'in-progress' && (
                <button
                  onClick={async () => {
                    if (!allRequiredUploaded) {
                      alert('Please upload all required stage checklist documents first.');
                      return;
                    }
                    setIsActionLoading(true);
                    if (onCompleteWork) await onCompleteWork(product.id);
                    setIsActionLoading(false);
                  }}
                  disabled={isActionLoading || !allRequiredUploaded}
                  className={`font-semibold text-xs px-4 py-2 rounded-xl shadow-sm transition-all cursor-pointer ${
                    allRequiredUploaded 
                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white' 
                      : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  {product.currentStage === 'SALES' ? 'Submit Order to Manager Approval' : 'Complete Fabrication & Submit to Head Review'}
                </button>
              )}
            </>
          )}

          {/* Department Head Buttons */}
          {product.currentStatus === 'pending_head_review' && isAuthorizedHead && (
            <div className="flex items-center space-x-2">
              {showRejectInput ? (
                <div className="flex items-center space-x-2 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1">
                  <input
                    type="text"
                    placeholder="Enter reason..."
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    className="text-xs bg-transparent border-none focus:outline-none focus:ring-0 w-44"
                  />
                  <button
                    onClick={async () => {
                      if (!rejectReason) {
                        alert('Please input a rejection reason.');
                        return;
                      }
                      setIsActionLoading(true);
                      if (onHeadSubmit) await onHeadSubmit(product.id, 'reject', rejectReason);
                      setRejectReason('');
                      setShowRejectInput(false);
                      setIsActionLoading(false);
                    }}
                    className="text-[10px] text-red-600 font-bold hover:underline"
                  >
                    Confirm
                  </button>
                  <button
                    onClick={() => {
                      setShowRejectInput(false);
                      setRejectReason('');
                    }}
                    className="text-[10px] text-slate-400 font-bold hover:underline"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setShowRejectInput(true)}
                  className="bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 font-semibold text-xs px-3.5 py-2 rounded-xl transition-all cursor-pointer"
                >
                  Return with remarks
                </button>
              )}
              
              <button
                onClick={async () => {
                  setIsActionLoading(true);
                  if (onHeadSubmit) await onHeadSubmit(product.id, 'submit');
                  setIsActionLoading(false);
                }}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs px-4 py-2 rounded-xl shadow-sm transition-all cursor-pointer"
              >
                Endorse upward →
              </button>
            </div>
          )}

          {/* Manufacturing Manager Buttons (3b) */}
          {product.currentStatus === 'pending_manager_approval' && isManager && (
            <div className="flex items-center space-x-2">
              {showRejectInput ? (
                <div className="flex items-center space-x-2 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1">
                  <input
                    type="text"
                    placeholder="Enter reason..."
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    className="text-xs bg-transparent border-none focus:outline-none focus:ring-0 w-44"
                  />
                  <button
                    onClick={async () => {
                      if (!rejectReason) {
                        alert('Rejection reason is mandatory.');
                        return;
                      }
                      setIsActionLoading(true);
                      if (onManagerAction) await onManagerAction(product.id, 'reject', rejectReason);
                      setRejectReason('');
                      setShowRejectInput(false);
                      setIsActionLoading(false);
                    }}
                    className="text-[10px] text-red-600 font-bold hover:underline"
                  >
                    Confirm
                  </button>
                  <button
                    onClick={() => {
                      setShowRejectInput(false);
                      setRejectReason('');
                    }}
                    className="text-[10px] text-slate-400 font-bold hover:underline"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <>
                  <button
                    onClick={() => {
                      setShowRejectInput(true);
                    }}
                    className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 font-semibold text-xs px-3.5 py-2 rounded-xl transition-all cursor-pointer"
                  >
                    Return
                  </button>
                  <button
                    onClick={() => {
                      setShowRejectInput(true);
                    }}
                    className="bg-white hover:bg-rose-50 border border-rose-200 text-rose-600 font-semibold text-xs px-3.5 py-2 rounded-xl transition-all cursor-pointer"
                  >
                    Reject
                  </button>
                </>
              )}

              <button
                onClick={async () => {
                  setIsActionLoading(true);
                  if (onManagerAction) await onManagerAction(product.id, 'approve');
                  setIsActionLoading(false);
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs px-4 py-2 rounded-xl shadow-sm transition-all cursor-pointer"
              >
                ✓ Approve
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Document Detail Block (1d / 2c) */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 space-y-6">
        
        {/* Detail Title Header Row */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[10px] text-slate-400 font-mono tracking-widest block uppercase mb-1">
                ← Incoming
              </span>
              <h1 className="font-display font-bold text-xl text-slate-900 flex items-center gap-2">
                <span>Purchase Order • PO-{product.id}</span>
                <span className={`text-[10px] font-extrabold font-mono uppercase px-2.5 py-1 rounded-full ${
                  product.currentStatus === 'delivered' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                  product.currentStatus === 'rejected' ? 'bg-red-50 text-red-700 border border-red-200' :
                  product.currentStatus === 'pending_manager_approval' ? 'bg-purple-50 text-purple-700 border border-purple-200' :
                  'bg-blue-50 text-blue-700 border border-blue-100'
                }`}>
                  {product.currentStatus.replace('_', ' ')}
                </span>
              </h1>
            </div>
          </div>
          
          <p className="text-slate-500 text-xs mt-1 leading-relaxed">
            From <span className="font-semibold text-slate-700">{STAGE_SHORT_NAMES[product.currentStage]} department</span> • for {
              product.currentStatus === 'pending_manager_approval' ? 'Manager Approval' :
              product.currentStatus === 'pending_head_review' ? 'Department Head Audit' : 'Staff Fabrication'
            } • raised by staff • Client: <span className="font-semibold text-slate-700">{product.clientName}</span>
          </p>
        </div>

        {/* 7-Stage Pipeline Visual Pill Indicator (2c) */}
        <div>
          <span className="text-[10px] font-bold font-mono text-slate-400 uppercase tracking-wider block mb-2.5">
            PIPELINE STAGE
          </span>
          <div className="grid grid-cols-7 gap-1 bg-slate-50 border border-slate-200/60 p-1.5 rounded-xl">
            {STAGES.map((stage, idx) => {
              const isActive = product.currentStage === stage && !isDelivered;
              const isPassed = STAGES.indexOf(product.currentStage) > idx || isDelivered;
              
              return (
                <div 
                  key={stage} 
                  className={`text-center py-2 px-1.5 rounded-lg text-[10px] font-bold tracking-tight uppercase border transition-all ${
                    isActive 
                      ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm' 
                      : isPassed
                        ? 'bg-emerald-50 border-emerald-100 text-emerald-700 font-semibold'
                        : 'bg-white border-slate-200 text-slate-400'
                  }`}
                >
                  <span className="hidden md:inline">{idx + 1}. {STAGE_SHORT_NAMES[stage]}</span>
                  <span className="md:hidden">{STAGE_SHORT_NAMES[stage].substring(0, 3)}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* AI Watchdog Warning Banner (2c) */}
        {aiFlag && (
          <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-4 text-xs text-amber-800 flex items-start space-x-3">
            <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 animate-pulse" />
            <div>
              <p className="font-bold text-amber-900 font-display">AI Watchdog Alert</p>
              <p className="mt-0.5 font-medium leading-relaxed">{aiFlag.message}</p>
            </div>
          </div>
        )}

        {/* Customization Details carried through */}
        {product.customizationNotes && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-700">
            <strong className="text-slate-900 font-display block mb-1">Customization Requirements</strong>
            <p className="leading-relaxed">{product.customizationNotes}</p>
          </div>
        )}

        {/* Main Content Layout (Timeline vs Details) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-2">
          
          {/* Column Left: TRACKING TIMELINE (45%) */}
          <div className="lg:col-span-5 space-y-4">
            <h4 className="text-[11px] font-mono font-bold text-slate-400 uppercase tracking-widest pb-1 border-b border-slate-100">
              TRACKING TIMELINE
            </h4>

            <div className="relative pl-6 border-l border-slate-200 space-y-6 py-2 ml-2">
              
              {/* Submission Node */}
              <div className="relative">
                <span className="absolute -left-[30px] top-1 w-4 h-4 rounded-full bg-emerald-500 border-2 border-white shadow flex items-center justify-center">
                  <CheckCircle className="w-2.5 h-2.5 text-white" />
                </span>
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-800">Submitted by staff</p>
                  <p className="text-[10px] text-slate-500 font-mono">
                    {STAGE_SHORT_NAMES[product.currentStage]} · {formatDate(product.stageTimestamps[product.currentStage]?.enteredAt || product.createdAt)}
                  </p>
                </div>
              </div>

              {/* Head Review Node */}
              <div className="relative">
                <span className={`absolute -left-[30px] top-1 w-4 h-4 rounded-full border-2 border-white shadow ${
                  product.currentStatus === 'pending_manager_approval' || product.currentStatus === 'delivered'
                    ? 'bg-emerald-500' 
                    : product.currentStatus === 'pending_head_review'
                      ? 'bg-indigo-600 animate-pulse'
                      : 'bg-slate-300'
                }`} />
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-800">Under review by Department Head</p>
                  <p className="text-[10px] text-slate-500 font-mono">
                    {product.stageTimestamps[product.currentStage]?.headCheckedAt ? (
                      <>Endorsed upward · "Specs verified" · {formatDate(product.stageTimestamps[product.currentStage].headCheckedAt)}</>
                    ) : product.currentStatus === 'pending_head_review' ? (
                      <span className="text-indigo-600 font-bold">You are here · Awaiting endorsement</span>
                    ) : (
                      <>Pending Staff completion</>
                    )}
                  </p>
                </div>
              </div>

              {/* Manager Approval Node */}
              <div className="relative">
                <span className={`absolute -left-[30px] top-1 w-4 h-4 rounded-full border-2 border-white shadow ${
                  isDelivered 
                    ? 'bg-emerald-500' 
                    : product.currentStatus === 'pending_manager_approval'
                      ? 'bg-purple-600 animate-pulse'
                      : 'bg-slate-300'
                }`} />
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-800">Awaiting Manager approval</p>
                  <p className="text-[10px] text-slate-500 font-mono">
                    {product.currentStatus === 'pending_manager_approval' ? (
                      <span className="text-purple-600 font-bold">You are here · Awaiting Manager review</span>
                    ) : isDelivered ? (
                      <>Approve → forward to Casting</>
                    ) : (
                      <>Approve → forward to next department</>
                    )}
                  </p>
                </div>
              </div>

            </div>

            {/* Render Immutable Audit Trail (History) */}
            <div className="pt-4">
              <h5 className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-widest pb-1 border-b border-slate-100 mb-3">
                IMMUTABLE AUDIT LOGS
              </h5>
              <div className="space-y-3.5 max-h-[220px] overflow-y-auto pr-1">
                {localLogs.length === 0 ? (
                  <p className="text-[11px] text-slate-400 font-mono">No actions logged yet.</p>
                ) : (
                  localLogs.map((log) => (
                    <div key={log.id} className="border-l border-slate-200 pl-3.5 py-0.5">
                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span className="font-bold text-slate-700 uppercase">
                          {log.action.replace('_', ' ')}
                        </span>
                        <span className="text-slate-400">
                          {new Date(log.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="text-slate-600 text-xs mt-0.5 leading-snug">{log.details}</p>
                      <span className="text-[9px] text-slate-400 block font-mono">By: {log.performedByUserName} ({log.performedByRole})</span>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>

          {/* Column Right: DETAILS & ATTACHMENTS (55%) */}
          <div className="lg:col-span-7 space-y-6">
            
            {/* Details Panel */}
            <div className="bg-slate-50/50 border border-slate-200/80 rounded-2xl p-5 space-y-4">
              <h4 className="text-[11px] font-mono font-bold text-slate-400 uppercase tracking-widest pb-1 border-b border-slate-200">
                DETAILS
              </h4>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 font-mono block">DOCUMENT TYPE</span>
                  <strong className="text-slate-800 font-semibold">Purchase Order</strong>
                </div>
                <div>
                  <span className="text-slate-400 font-mono block">PRIORITY</span>
                  <span className={`inline-block font-extrabold uppercase mt-0.5 ${
                    product.priority === 'rush' ? 'text-red-600' :
                    product.priority === 'high' ? 'text-amber-600' :
                    product.priority === 'normal' ? 'text-blue-600' : 'text-slate-500'
                  }`}>
                    {product.priority}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-mono block">ROUTED TO</span>
                  <strong className="text-slate-800 font-semibold uppercase">
                    {product.currentStatus === 'pending_manager_approval' ? 'Manufacturing Manager' : 
                     product.currentStatus === 'pending_head_review' ? 'Department Head' : 'Department Staff'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 font-mono block">TARGET DELIVERY</span>
                  <strong className="text-slate-800 font-semibold">
                    {new Date(product.targetDeliveryDate).toLocaleDateString()} ({daysLeft < 0 ? 'Overdue' : `${daysLeft} days remaining`})
                  </strong>
                </div>
              </div>
            </div>

            {/* Checklists and Attachment Box */}
            <div className="space-y-4">
              <h4 className="text-[11px] font-mono font-bold text-slate-400 uppercase tracking-widest pb-1 border-b border-slate-100">
                CHECKLISTS & ATTACHMENTS
              </h4>

              {/* View Attachment Container (1d) */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-4 hover:border-slate-300 transition-colors">
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="bg-indigo-50 p-2.5 rounded-xl border border-indigo-100/40 text-indigo-600 shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-800 text-xs block truncate">PO-{product.id}-checklist_specs.pdf</span>
                    <span className="text-[10px] text-slate-400 font-mono block">PDF Document • Click to view file attachment</span>
                  </div>
                </div>
                <button 
                  onClick={() => alert(`Simulated document viewer for file PO-${product.id}-checklist_specs.pdf`)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs px-3 py-1.5 rounded-lg shrink-0 transition-colors"
                >
                  view attachment
                </button>
              </div>

              {/* Checklist file uploads list for Current Stage */}
              <div className="space-y-3.5 pt-1">
                <span className="text-xs font-bold text-slate-800 block">Required Stage Document Deliverables:</span>
                {currentChecklist.map((doc, idx) => {
                  const isActiveDrop = dragActive === doc.name;

                  return (
                    <div 
                      key={idx}
                      className={`p-3.5 border rounded-xl transition-all ${
                        doc.uploaded ? 'bg-emerald-50/20 border-emerald-100/60' : 'bg-slate-50/50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div className="flex items-start space-x-2.5 min-w-0">
                          {doc.uploaded ? (
                            <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 mt-0.5 shrink-0" />
                          ) : (
                            <Clock className="w-4.5 h-4.5 text-slate-400 mt-0.5 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-800 text-xs block">
                              {doc.name} {doc.required && <span className="text-red-500 font-bold">*</span>}
                            </span>
                            {doc.uploaded && (
                              <p className="text-[9px] text-slate-400 font-mono mt-0.5 truncate">
                                Uploaded by {doc.uploadedByUserName} · {new Date(doc.uploadedAt || '').toLocaleDateString()}
                              </p>
                            )}
                          </div>
                        </div>

                        {doc.uploaded && doc.fileUrl && (
                          <a
                            href={doc.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bg-white hover:bg-slate-50 border border-slate-200 text-indigo-600 text-[10px] font-semibold px-2 py-1 rounded-lg shrink-0 transition-colors flex items-center space-x-1"
                          >
                            <FileCheck className="w-3.5 h-3.5" />
                            <span>View</span>
                          </a>
                        )}
                      </div>

                      {/* Dropzone field for Uploading (authorized staff) */}
                      {!doc.uploaded && isAuthorizedStaff && (
                        <div
                          onDragEnter={(e) => handleDrag(e, doc.name)}
                          onDragOver={(e) => handleDrag(e, doc.name)}
                          onDragLeave={(e) => handleDrag(e, doc.name)}
                          onDrop={(e) => handleDrop(e, doc.name)}
                          className={`border-2 border-dashed rounded-lg p-3 text-center transition-all relative mt-2 ${
                            isActiveDrop 
                              ? 'border-indigo-500 bg-indigo-50/30 text-indigo-600' 
                              : 'border-slate-300 hover:border-slate-400 bg-white'
                          }`}
                        >
                          <label className="cursor-pointer block">
                            <Upload className="w-4 h-4 text-slate-400 mx-auto mb-1" />
                            <span className="text-[10px] font-semibold text-slate-600 block">
                              Drag & drop or click to upload PDF
                            </span>
                            <input
                              type="file"
                              accept=".pdf,.doc,.docx,.jpg,.png"
                              className="hidden"
                              onChange={(e) => handleFileChange(e, doc.name)}
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

            </div>

          </div>

        </div>

      </div>

    </div>
  );
};
