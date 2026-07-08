/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { PlusCircle, HelpCircle, Flame, ArrowUpRight, ShieldAlert, ArrowDown } from 'lucide-react';
import { Product, PriorityLevel, STAGE_LABELS } from '../types';

interface SalesDashboardProps {
  products: Product[];
  onCreateProduct: (data: any) => Promise<void>;
  onUpdatePriority: (id: string, priority: PriorityLevel) => Promise<void>;
}

export const SalesDashboard: React.FC<SalesDashboardProps> = ({
  products,
  onCreateProduct,
  onUpdatePriority
}) => {
  // Form state
  const [clientName, setClientName] = useState('');
  const [specs, setSpecs] = useState('');
  const [customizationNotes, setCustomizationNotes] = useState('');
  const [targetDeliveryDate, setTargetDeliveryDate] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('normal');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!clientName || !specs || !targetDeliveryDate) {
      setError('Please fill in all required fields (Client Name, Specifications, Target Date).');
      return;
    }

    setIsSubmitting(true);
    try {
      await onCreateProduct({
        clientName,
        specs,
        customizationNotes,
        targetDeliveryDate: new Date(targetDeliveryDate).toISOString(),
        priority
      });

      // Clear form
      setClientName('');
      setSpecs('');
      setCustomizationNotes('');
      setTargetDeliveryDate('');
      setPriority('normal');
      setSuccess('Production order successfully registered and queued into SALES.');
      setTimeout(() => setSuccess(''), 4000);
    } catch (e: any) {
      setError(e.response?.data?.error || 'Failed to register production order.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePriorityToggle = async (productId: string, level: PriorityLevel) => {
    try {
      await onUpdatePriority(productId, level);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      
      {/* Registration Form */}
      <div className="lg:col-span-1 bg-white border border-slate-200 rounded-2xl shadow-sm p-6 self-start">
        <h2 className="font-display font-bold text-lg text-slate-900 mb-1 flex items-center space-x-2">
          <PlusCircle className="w-5 h-5 text-indigo-600" />
          <span>New Production Order</span>
        </h2>
        <p className="text-slate-500 text-xs mb-6">
          Register clients specs and schedule work directly into the shop pipeline.
        </p>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-600 font-medium">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-700 font-medium">
            {success}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="client-name">
              Client Name <span className="text-red-500">*</span>
            </label>
            <input
              id="client-name"
              type="text"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="e.g. Lockheed Martin, GE Power"
              className="w-full text-sm bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white transition-all"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="specs">
              Product Specifications <span className="text-red-500">*</span>
            </label>
            <textarea
              id="specs"
              rows={3}
              required
              value={specs}
              onChange={(e) => setSpecs(e.target.value)}
              placeholder="e.g. Standard Core Housing, Batch 25 Nickel-Alloy Turbine Blades..."
              className="w-full text-sm bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white transition-all resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="customization-notes">
              Customization Requirements (Carried through stages)
            </label>
            <textarea
              id="customization-notes"
              rows={2}
              value={customizationNotes}
              onChange={(e) => setCustomizationNotes(e.target.value)}
              placeholder="e.g. Thread tapping spec 2B, mirror polish required, etc."
              className="w-full text-sm bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white transition-all resize-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="target-date">
                Target Delivery Date <span className="text-red-500">*</span>
              </label>
              <input
                id="target-date"
                type="date"
                required
                value={targetDeliveryDate}
                onChange={(e) => setTargetDeliveryDate(e.target.value)}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="priority">
                Initial Priority
              </label>
              <select
                id="priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white transition-all"
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="rush">Rush 🔥</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-slate-900 text-white hover:bg-slate-800 font-semibold text-sm py-3 rounded-xl shadow-sm hover:shadow transition-all flex items-center justify-center space-x-2"
          >
            {isSubmitting ? (
              <span>Queueing Order...</span>
            ) : (
              <>
                <PlusCircle className="w-4 h-4" />
                <span>Queue Order to Pipeline</span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* Priority Management List */}
      <div className="lg:col-span-2 space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="font-display font-bold text-lg text-slate-900">Active Order Priority Manager</h2>
              <p className="text-slate-500 text-xs">
                Dynamically re-order stages queues by adjusting order priority in real time.
              </p>
            </div>
            <div className="bg-amber-50 text-amber-800 text-[11px] font-medium font-mono px-2 py-1 rounded border border-amber-200 flex items-center space-x-1">
              <Flame className="w-3.5 h-3.5" />
              <span>Real-Time Sorting</span>
            </div>
          </div>

          {products.filter(p => p.currentStatus !== 'delivered').length === 0 ? (
            <div className="text-center py-12 border border-dashed border-slate-200 rounded-xl text-slate-400 text-sm">
              No active manufacturing orders found. Use the panel on the left to add one!
            </div>
          ) : (
            <div className="space-y-4">
              {products
                .filter(p => p.currentStatus !== 'delivered')
                .map(product => {
                  const daysLeft = Math.ceil(
                    (new Date(product.targetDeliveryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
                  );

                  return (
                    <div
                      key={product.id}
                      className="border border-slate-100 hover:border-slate-300 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 transition-all"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2 flex-wrap">
                          <span className="font-bold text-slate-900 text-sm">{product.clientName}</span>
                          <span className="text-[10px] font-mono text-slate-400 bg-slate-50 border border-slate-100 px-1.5 py-0.5 rounded">
                            ID: {product.id}
                          </span>
                          <span className={`text-[10px] font-semibold font-mono uppercase px-2 py-0.5 rounded ${
                            product.priority === 'rush' ? 'bg-red-100 text-red-700 border border-red-200' :
                            product.priority === 'high' ? 'bg-amber-100 text-amber-700 border border-amber-200' :
                            product.priority === 'normal' ? 'bg-sky-100 text-sky-700 border border-sky-200' :
                            'bg-slate-100 text-slate-700'
                          }`}>
                            {product.priority}
                          </span>
                        </div>
                        <p className="text-slate-600 text-xs line-clamp-1">{product.specs}</p>
                        
                        <div className="flex items-center space-x-4 text-[11px] text-slate-400 pt-1 font-mono">
                          <div className="flex items-center space-x-1">
                            <span className="font-semibold text-slate-600">Stage:</span>
                            <span className="text-indigo-600">{STAGE_LABELS[product.currentStage]}</span>
                          </div>
                          <div>
                            <span className="font-semibold text-slate-600">Status:</span>
                            <span className="capitalize text-slate-500">{product.currentStatus.replace('_', ' ')}</span>
                          </div>
                          <div className="flex items-center space-x-1">
                            <span className="font-semibold text-slate-600">Target:</span>
                            <span className={daysLeft < 0 ? 'text-red-500 font-bold' : daysLeft <= 2 ? 'text-amber-600' : ''}>
                              {new Date(product.targetDeliveryDate).toLocaleDateString()} ({daysLeft}d left)
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Control Panel to edit Priority */}
                      <div className="flex items-center space-x-1 bg-slate-50 p-1.5 rounded-xl border border-slate-100 self-end md:self-center">
                        {(['low', 'normal', 'high', 'rush'] as PriorityLevel[]).map(level => (
                          <button
                            key={level}
                            onClick={() => handlePriorityToggle(product.id, level)}
                            className={`px-3 py-1 text-xs font-semibold rounded-lg uppercase tracking-wider transition-all cursor-pointer ${
                              product.priority === level
                                ? level === 'rush' ? 'bg-red-500 text-white shadow-sm' :
                                  level === 'high' ? 'bg-amber-500 text-white shadow-sm' :
                                  level === 'normal' ? 'bg-sky-500 text-white shadow-sm' :
                                  'bg-slate-600 text-white shadow-sm'
                                : 'text-slate-400 hover:text-slate-700'
                            }`}
                          >
                            {level === 'rush' ? 'Rush 🔥' : level}
                          </button>
                        ))}
                      </div>

                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>

    </div>
  );
};
