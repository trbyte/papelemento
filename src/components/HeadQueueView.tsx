/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Shield, Package, CheckSquare } from 'lucide-react';
import { Product, Stage, STAGE_LABELS, HistoryLog } from '../types';
import { ProductCardDetail } from './ProductCardDetail';

interface HeadQueueViewProps {
  products: Product[];
  department: Stage;
  historyLogs: HistoryLog[];
  onUploadDocument: (productId: string, docName: string, file: File) => Promise<void>;
  onHeadSubmit: (productId: string, action: 'submit' | 'reject', reason?: string) => Promise<void>;
}

export const HeadQueueView: React.FC<HeadQueueViewProps> = ({
  products,
  department,
  historyLogs,
  onUploadDocument,
  onHeadSubmit
}) => {
  // Head only sees products currently in their department that require review/work
  const filteredProducts = products.filter(
    p => p.currentStage === department && p.currentStatus !== 'delivered'
  );

  return (
    <div className="space-y-6">
      
      {/* Header Info */}
      <div className="bg-indigo-950 text-white rounded-2xl shadow-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-indigo-400 text-xs font-mono font-bold tracking-wider uppercase block mb-1">
            Department Head Auditor Terminal
          </span>
          <h2 className="font-display font-bold text-xl">{STAGE_LABELS[department]} (Head)</h2>
          <p className="text-indigo-200 text-xs mt-1">
            Audit required document checklists. Endorse complete orders for Manager approval, or send flawed packages back to staff.
          </p>
        </div>
        <div className="bg-white/10 px-4 py-2.5 rounded-xl border border-white/10 text-center shrink-0">
          <p className="text-[10px] text-indigo-200 font-mono uppercase">Pending Review</p>
          <p className="font-display font-bold text-lg text-white">
            {filteredProducts.filter(p => p.currentStatus === 'pending_head_review').length} Product{filteredProducts.filter(p => p.currentStatus === 'pending_head_review').length !== 1 ? 's' : ''}
          </p>
        </div>
      </div>

      {/* Main Review Container */}
      <div className="space-y-4">
        <h3 className="text-xs font-bold font-mono uppercase text-slate-400 tracking-wider flex items-center space-x-1.5">
          <CheckSquare className="w-4 h-4 text-indigo-600" />
          <span>Department Review Queue</span>
        </h3>

        {filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl py-12 px-6 text-center border-dashed text-slate-400 text-sm flex flex-col items-center justify-center space-y-3">
            <Package className="w-8 h-8 text-slate-300" />
            <div>
              <p className="font-semibold text-slate-600">No active products in your department queue.</p>
              <p className="text-xs text-slate-400 mt-0.5">Staff work items in progress will show here once they mark their tasks complete.</p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredProducts
              .sort((a, b) => {
                // Sorting: prioritize pending_head_review first, then high priority levels
                if (a.currentStatus === 'pending_head_review' && b.currentStatus !== 'pending_head_review') return -1;
                if (a.currentStatus !== 'pending_head_review' && b.currentStatus === 'pending_head_review') return 1;
                
                const rank = (p: string) => (p === 'rush' ? 3 : p === 'high' ? 2 : p === 'normal' ? 1 : 0);
                return rank(b.priority) - rank(a.priority);
              })
              .map(product => (
                <ProductCardDetail
                  key={product.id}
                  product={product}
                  userRole="Department Head"
                  userDept={department}
                  historyLogs={historyLogs}
                  onUploadDocument={onUploadDocument}
                  onHeadSubmit={onHeadSubmit}
                />
              ))}
          </div>
        )}
      </div>

    </div>
  );
};
