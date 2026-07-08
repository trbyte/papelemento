/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { 
  TrendingUp, 
  Clock, 
  AlertOctagon, 
  CheckCircle, 
  Layers, 
  TrendingDown,
  Percent,
  FileText
} from 'lucide-react';
import { PerformanceSummary, STAGE_LABELS, Stage } from '../types';

interface ReportsPanelProps {
  metrics: PerformanceSummary;
}

export const ReportsPanel: React.FC<ReportsPanelProps> = ({ metrics }) => {
  const getBottleneckLabel = () => {
    if (metrics.currentBottleneckStage === 'None') return 'None (Normal operations)';
    return STAGE_LABELS[metrics.currentBottleneckStage];
  };

  return (
    <div className="space-y-8">
      
      {/* Metric Scorecards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        
        {/* Total Pipeline Average Time */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex items-start justify-between">
          <div className="space-y-1">
            <span className="text-[10px] text-slate-400 font-mono font-bold uppercase block tracking-wider">
              Avg. Pipeline Lead Time
            </span>
            <span className="text-2xl font-black text-slate-900 font-display block">
              {metrics.averageTimeHours.toFixed(1)} hrs
            </span>
            <p className="text-[11px] text-slate-500 flex items-center space-x-1 font-mono pt-1">
              <TrendingDown className="w-3.5 h-3.5 text-emerald-500" />
              <span>Average cycle duration</span>
            </p>
          </div>
          <div className="bg-slate-100 text-slate-700 p-2.5 rounded-xl">
            <Clock className="w-5 h-5 text-indigo-600" />
          </div>
        </div>

        {/* Current Pipeline Bottleneck */}
        <div className={`border rounded-2xl p-5 shadow-sm flex items-start justify-between ${
          metrics.currentBottleneckStage !== 'None' 
            ? 'bg-rose-50/20 border-rose-200' 
            : 'bg-white border-slate-200'
        }`}>
          <div className="space-y-1 flex-1 min-w-0">
            <span className="text-[10px] text-slate-400 font-mono font-bold uppercase block tracking-wider">
              Active Bottleneck Stage
            </span>
            <span className={`text-base font-black truncate block font-display ${
              metrics.currentBottleneckStage !== 'None' ? 'text-red-700' : 'text-slate-900'
            }`}>
              {metrics.currentBottleneckStage === 'None' ? 'None' : metrics.currentBottleneckStage}
            </span>
            <p className="text-[11px] text-slate-500 leading-tight pt-1 font-mono truncate">
              {getBottleneckLabel()}
            </p>
          </div>
          <div className={`p-2.5 rounded-xl ${
            metrics.currentBottleneckStage !== 'None' ? 'bg-rose-100' : 'bg-slate-100'
          }`}>
            <AlertOctagon className={`w-5 h-5 ${
              metrics.currentBottleneckStage !== 'None' ? 'text-rose-600' : 'text-slate-500'
            }`} />
          </div>
        </div>

        {/* On-Time Delivery Rate */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex items-start justify-between">
          <div className="space-y-1">
            <span className="text-[10px] text-slate-400 font-mono font-bold uppercase block tracking-wider">
              On-Time Delivery Rate
            </span>
            <span className="text-2xl font-black text-slate-900 font-display block">
              {metrics.onTimeDeliveryRate}%
            </span>
            {/* Visual Mini Progress Bar */}
            <div className="w-28 bg-slate-100 h-1.5 rounded-full mt-2.5 overflow-hidden">
              <div 
                className="bg-emerald-500 h-full rounded-full transition-all" 
                style={{ width: `${metrics.onTimeDeliveryRate}%` }}
              />
            </div>
          </div>
          <div className="bg-slate-100 text-slate-700 p-2.5 rounded-xl">
            <Percent className="w-5 h-5 text-emerald-600" />
          </div>
        </div>

        {/* Global Volume Stats */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex items-start justify-between">
          <div className="space-y-1">
            <span className="text-[10px] text-slate-400 font-mono font-bold uppercase block tracking-wider">
              Product Volume Ratio
            </span>
            <span className="text-2xl font-black text-slate-900 font-display block">
              {metrics.activeProductsCount} / {metrics.deliveredProductsCount}
            </span>
            <p className="text-[11px] text-slate-500 flex items-center space-x-1 font-mono pt-1">
              <span>WIP / Shipped Delivered</span>
            </p>
          </div>
          <div className="bg-slate-100 text-slate-700 p-2.5 rounded-xl">
            <Layers className="w-5 h-5 text-slate-500" />
          </div>
        </div>

      </div>

      {/* SVG Bar Chart Visualization */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
        <h3 className="font-display font-bold text-base text-slate-900 mb-6 flex items-center space-x-2">
          <TrendingUp className="w-5 h-5 text-indigo-600" />
          <span>Average Stage Processing Duration (Hours)</span>
        </h3>

        {/* Responsive Flex / Bar Chart */}
        <div className="space-y-5">
          {metrics.stagePerformance.map((item) => {
            // Find max hours to calculate percentage width safely
            const maxVal = Math.max(...metrics.stagePerformance.map(i => i.averageTimeHours), 1);
            const percentageWidth = Math.max(8, (item.averageTimeHours / maxVal) * 100);
            const isBottleneck = metrics.currentBottleneckStage === item.stage;

            return (
              <div key={item.stage} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="font-bold text-slate-800">
                    {STAGE_LABELS[item.stage].split('.')[1].trim()}
                  </span>
                  <div className="space-x-3 text-slate-500 font-semibold">
                    <span>{item.averageTimeHours.toFixed(1)} hrs avg</span>
                    <span>•</span>
                    <span>{item.productCount} in queue</span>
                  </div>
                </div>
                
                <div className="w-full bg-slate-100 h-7 rounded-xl overflow-hidden relative flex items-center">
                  <div 
                    className={`h-full rounded-l-xl transition-all duration-500 ${
                      isBottleneck 
                        ? 'bg-rose-500' 
                        : item.stuckCount > 0 
                          ? 'bg-amber-500' 
                          : 'bg-indigo-600'
                    }`}
                    style={{ width: `${percentageWidth}%` }}
                  />
                  {/* Subtle textual label layered if bar width permits */}
                  {item.stuckCount > 0 && (
                    <span className="absolute left-3 text-[10px] text-white font-bold font-mono uppercase bg-black/25 px-1.5 py-0.5 rounded">
                      {item.stuckCount} STUCK ALERT{item.stuckCount !== 1 ? 'S' : ''}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Document Flow & Compliance Analysis Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div className="space-y-1">
            <h3 className="font-display font-bold text-base text-slate-900 flex items-center space-x-2">
              <FileText className="w-5 h-5 text-indigo-600" />
              <span>Document Flow & Deliverables Compliance</span>
            </h3>
            <p className="text-xs text-slate-500">
              Analysis of input references (<span className="text-blue-600 font-bold">IN</span>) and stage deliverables (<span className="text-amber-600 font-bold">OUT</span>) required for active work-in-progress.
            </p>
          </div>
          
          <div className="flex gap-4">
            <div className="bg-blue-50/50 border border-blue-100 rounded-xl p-3 text-center min-w-[100px]">
              <span className="text-[9px] font-mono font-bold text-blue-500 uppercase block">Active Inputs (IN)</span>
              <span className="text-lg font-black text-blue-700 font-mono">
                {metrics.stagePerformance.reduce((acc, i) => acc + (i.uploadedInCount || 0), 0)} / {metrics.stagePerformance.reduce((acc, i) => acc + (i.totalInRequired || 0), 0)}
              </span>
            </div>
            <div className="bg-amber-50/50 border border-amber-100 rounded-xl p-3 text-center min-w-[100px]">
              <span className="text-[9px] font-mono font-bold text-amber-500 uppercase block">Active Outputs (OUT)</span>
              <span className="text-lg font-black text-amber-700 font-mono">
                {metrics.stagePerformance.reduce((acc, i) => acc + (i.uploadedOutCount || 0), 0)} / {metrics.stagePerformance.reduce((acc, i) => acc + (i.totalOutRequired || 0), 0)}
              </span>
            </div>
          </div>
        </div>

        {/* Visual grid showing the stage-by-stage pipeline with IN/OUT flows */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-4">
          {metrics.stagePerformance.map((item) => {
            const hasWIP = item.productCount > 0;
            const inPct = item.totalInRequired && item.totalInRequired > 0 
              ? Math.round(((item.uploadedInCount || 0) / item.totalInRequired) * 100) 
              : 100;
            const outPct = item.totalOutRequired && item.totalOutRequired > 0 
              ? Math.round(((item.uploadedOutCount || 0) / item.totalOutRequired) * 100) 
              : 100;

            return (
              <div 
                key={item.stage} 
                className={`p-3.5 rounded-xl border flex flex-col justify-between h-44 transition-all ${
                  hasWIP 
                    ? 'bg-slate-50/50 border-slate-200 shadow-sm' 
                    : 'bg-slate-50/20 border-slate-100 opacity-60'
                }`}
              >
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-400 block tracking-tight">
                    {item.stage}
                  </span>
                  <span className="font-sans font-bold text-xs text-slate-900 block truncate leading-tight mt-0.5" title={STAGE_LABELS[item.stage]}>
                    {STAGE_LABELS[item.stage].split('.')[1].trim()}
                  </span>
                  <span className="text-[9px] text-slate-400 font-mono mt-1 block">
                    {item.productCount} active orders
                  </span>
                </div>

                <div className="space-y-2 mt-4">
                  {/* IN docs progress */}
                  <div>
                    <div className="flex justify-between text-[9px] font-mono text-slate-500 mb-0.5">
                      <span className="font-semibold text-blue-600">↙ IN</span>
                      <span>{item.uploadedInCount}/{item.totalInRequired}</span>
                    </div>
                    <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                      <div 
                        className="bg-blue-500 h-full rounded-full transition-all duration-500"
                        style={{ width: `${inPct}%` }}
                      />
                    </div>
                  </div>

                  {/* OUT docs progress */}
                  <div>
                    <div className="flex justify-between text-[9px] font-mono text-slate-500 mb-0.5">
                      <span className="font-semibold text-amber-600">↗ OUT</span>
                      <span>{item.uploadedOutCount}/{item.totalOutRequired}</span>
                    </div>
                    <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                      <div 
                        className="bg-amber-500 h-full rounded-full transition-all duration-500"
                        style={{ width: `${outPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Detailed Per-Department Audit Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="bg-slate-900 px-6 py-4 flex items-center justify-between text-white">
          <h3 className="font-display font-semibold text-sm flex items-center space-x-1.5">
            <CheckCircle className="w-4 h-4 text-emerald-400" />
            <span>Per-Department Performance Summary Table</span>
          </h3>
          <span className="text-[10px] font-mono text-slate-300">Updated Real-Time</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 font-mono text-slate-400 font-semibold uppercase tracking-wider">
                <th className="px-6 py-3">Manufacturing Department</th>
                <th className="px-6 py-3 text-center">Active Queue (WIP)</th>
                <th className="px-6 py-3 text-center">Avg Processing Time</th>
                <th className="px-6 py-3 text-center">Max Record Time</th>
                <th className="px-6 py-3 text-center">Document Flow (WIP)</th>
                <th className="px-6 py-3 text-center">Active Stuck Flags</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-slate-600">
              {metrics.stagePerformance.map((item) => (
                <tr key={item.stage} className="hover:bg-slate-50/50 transition-colors">
                  <td className="px-6 py-3.5 font-sans font-bold text-slate-900">
                    {STAGE_LABELS[item.stage]}
                  </td>
                  <td className="px-6 py-3.5 text-center font-bold text-slate-800">
                    {item.productCount}
                  </td>
                  <td className="px-6 py-3.5 text-center">
                    {item.averageTimeHours.toFixed(1)} hrs
                  </td>
                  <td className="px-6 py-3.5 text-center text-slate-400">
                    {item.maxTimeHours.toFixed(1)} hrs
                  </td>
                  <td className="px-6 py-3.5 text-center font-mono">
                    <div className="flex items-center justify-center space-x-2">
                      {item.productCount > 0 ? (
                        <>
                          <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-150 text-[10px]">
                            <span className="font-bold">IN:</span>
                            <span>{item.uploadedInCount}/{item.totalInRequired}</span>
                          </span>
                          <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-150 text-[10px]">
                            <span className="font-bold">OUT:</span>
                            <span>{item.uploadedOutCount}/{item.totalOutRequired}</span>
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-400 text-[10px]">—</span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-3.5 text-center">
                    {item.stuckCount > 0 ? (
                      <span className="bg-amber-100 text-amber-800 text-[10px] font-extrabold px-2 py-0.5 rounded border border-amber-200">
                        {item.stuckCount} Stuck
                      </span>
                    ) : (
                      <span className="text-emerald-500 font-semibold">• Normal</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};
