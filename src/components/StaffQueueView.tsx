/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Package, ShieldAlert, CheckSquare } from 'lucide-react';
import { Product, Stage, STAGE_LABELS, HistoryLog } from '../types';
import { ProductCardDetail } from './ProductCardDetail';

interface StaffQueueViewProps {
  products: Product[];
  department: Stage;
  historyLogs: HistoryLog[];
  onUploadDocument: (productId: string, docName: string, file: File) => Promise<void>;
  onStartWork: (productId: string) => Promise<void>;
  onCompleteWork: (productId: string) => Promise<void>;
}

export const StaffQueueView: React.FC<StaffQueueViewProps> = ({
  products,
  department,
  historyLogs,
  onUploadDocument,
  onStartWork,
  onCompleteWork
}) => {
  // Staff only see products currently in their department
  const filteredProducts = products.filter(
    p => p.currentStage === department && p.currentStatus !== 'delivered'
  );

  return (
    <div className="space-y-6">
      
      {/* Header Info */}
      <div className="bg-slate-900 text-white rounded-2xl shadow-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-amber-400 text-xs font-mono font-bold tracking-wider uppercase block mb-1">
            Department Staff Terminal
          </span>
          <h2 className="font-display font-bold text-xl">{STAGE_LABELS[department]}</h2>
          <p className="text-slate-300 text-xs mt-1">
            Pick up items in sequence, execute fabrication, upload checklists, and push to Head review.
          </p>
        </div>
        <div className="bg-white/10 px-4 py-2.5 rounded-xl border border-white/10 text-center shrink-0">
          <p className="text-[10px] text-slate-300 font-mono uppercase">Queue Capacity</p>
          <p className="font-display font-bold text-lg text-white">
            {filteredProducts.length} Active Product{filteredProducts.length !== 1 ? 's' : ''}
          </p>
        </div>
      </div>

      {/* Main Queue Container */}
      <div className="space-y-4">
        <h3 className="text-xs font-bold font-mono uppercase text-slate-400 tracking-wider flex items-center space-x-1.5">
          <CheckSquare className="w-4 h-4 text-indigo-600" />
          <span>Active Operations Queue</span>
        </h3>

        {filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl py-12 px-6 text-center border-dashed text-slate-400 text-sm flex flex-col items-center justify-center space-y-3">
            <Package className="w-8 h-8 text-slate-300" />
            <div>
              <p className="font-semibold text-slate-600">Your department's queue is empty!</p>
              <p className="text-xs text-slate-400 mt-0.5">When orders are advanced by the Manufacturing Manager, they will appear here.</p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredProducts
              .sort((a, b) => {
                // Priority ranking: rush = 3, high = 2, normal = 1, low = 0
                const rank = (p: string) => (p === 'rush' ? 3 : p === 'high' ? 2 : p === 'normal' ? 1 : 0);
                return rank(b.priority) - rank(a.priority);
              })
              .map(product => (
                <ProductCardDetail
                  key={product.id}
                  product={product}
                  userRole="Department Staff"
                  userDept={department}
                  historyLogs={historyLogs}
                  onUploadDocument={onUploadDocument}
                  onStartWork={onStartWork}
                  onCompleteWork={onCompleteWork}
                />
              ))}
          </div>
        )}
      </div>

    </div>
  );
};
