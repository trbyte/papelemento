/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Bell, RefreshCw, ShieldCheck } from 'lucide-react';
import { Role, Stage, Alert, STAGE_LABELS } from '../types';

interface HeaderProps {
  currentRole: Role;
  currentDept: Stage;
  onRoleChange: (role: Role, department: Stage) => void;
  alerts: Alert[];
  onTriggerWatchdog: () => void;
  onResetSeed: () => void;
  systemTime: Date;
}

export const Header: React.FC<HeaderProps> = ({
  currentRole,
  currentDept,
  onRoleChange,
  alerts,
  onTriggerWatchdog,
  onResetSeed,
  systemTime
}) => {
  const [showAlertPanel, setShowAlertPanel] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  // Simulated users/departments
  const roleOptions = [
    { label: 'Sales Representative', role: 'Sales' as Role, dept: 'SALES' as Stage },
    { label: 'PDDAF Staff (Design)', role: 'Department Staff' as Role, dept: 'PDDAF' as Stage },
    { label: 'PDDAF Department Head', role: 'Department Head' as Role, dept: 'PDDAF' as Stage },
    { label: 'Molding Staff', role: 'Department Staff' as Role, dept: 'MOLDING' as Stage },
    { label: 'Molding Department Head', role: 'Department Head' as Role, dept: 'MOLDING' as Stage },
    { label: 'Casting Staff', role: 'Department Staff' as Role, dept: 'CASTING' as Stage },
    { label: 'Casting Department Head', role: 'Department Head' as Role, dept: 'CASTING' as Stage },
    { label: 'Production Staff', role: 'Department Staff' as Role, dept: 'PRODUCTION' as Stage },
    { label: 'Production Department Head', role: 'Department Head' as Role, dept: 'PRODUCTION' as Stage },
    { label: 'Painting Staff', role: 'Department Staff' as Role, dept: 'PAINTING' as Stage },
    { label: 'Painting Department Head', role: 'Department Head' as Role, dept: 'PAINTING' as Stage },
    { label: 'Packing Staff', role: 'Department Staff' as Role, dept: 'PACKING' as Stage },
    { label: 'Packing Department Head', role: 'Department Head' as Role, dept: 'PACKING' as Stage },
    { label: 'Manufacturing Manager', role: 'Manufacturing Manager' as Role, dept: 'SALES' as Stage }
  ];

  const handleEvaluate = async () => {
    setIsEvaluating(true);
    await onTriggerWatchdog();
    setTimeout(() => setIsEvaluating(false), 500);
  };

  const handleReset = async () => {
    if (confirm('Are you sure you want to reset the database? All custom modifications will be replaced with seeded prototype values.')) {
      setIsResetting(true);
      await onResetSeed();
      setTimeout(() => setIsResetting(false), 500);
    }
  };

  const activeAlerts = alerts.filter(a => !a.resolved);

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        
        {/* Brand Name (Logo) */}
        <div className="flex items-center space-x-3.5">
          <div className="relative flex-shrink-0">
            <svg className="w-10 h-10" viewBox="0 0 160 160" fill="none" xmlns="http://www.w3.org/2000/svg">
              {/* 1. Bottom-most Orange/Gold Ribbon Accent (pointy tail of the P) */}
              <path 
                d="M20 144 L36 160 L36 128 L20 112 Z" 
                fill="#F7931E" 
              />
              
              {/* 2. Lowest Black Ribbon Band sloping upwards */}
              <path 
                d="M20 112 L36 128 L112 76 L96 60 Z" 
                fill="#1E1E1E" 
              />
              
              {/* 3. Middle Black Ribbon Band parallel, shifted up */}
              <path 
                d="M20 80 L36 96 L124 38 L108 22 Z" 
                fill="#111111" 
              />
              
              {/* 4. Top-most Black Ribbon Band forming the top-most roof slope of the P */}
              <path 
                d="M20 48 L76 12 L144 56 L128 72 L76 38 L36 64 Z" 
                fill="#1E1E1E" 
              />
              
              {/* 5. Gold Highlight Ribbon Layer on the topmost slope of the P */}
              <path 
                d="M20 48 L76 12 L84 17 L28 53 Z" 
                fill="#F7931E" 
              />
              <path 
                d="M76 12 L144 56 L136 61 L76 22 Z" 
                fill="#D97706" 
              />
            </svg>
          </div>
          <div>
            <h1 className="font-display font-black text-xl leading-none tracking-[0.08em] text-[#F7931E]">
              PAPELEMENTO
            </h1>
            <p className="text-[9px] text-slate-400 font-mono tracking-widest uppercase mt-0.5">Production Control</p>
          </div>
        </div>

        {/* Notification Status Bell */}
        <div className="flex items-center space-x-4">
          <div className="relative">
            <button
              onClick={() => setShowAlertPanel(!showAlertPanel)}
              className="relative p-2 text-slate-500 hover:text-slate-800 rounded-full hover:bg-slate-100 transition-all focus:outline-none"
              id="alerts-bell"
            >
              <Bell className="w-5 h-5" />
              {activeAlerts.length > 0 && (
                <span className="absolute top-1.5 right-1.5 w-4 h-4 bg-red-500 text-[9px] text-white font-bold rounded-full flex items-center justify-center animate-bounce">
                  {activeAlerts.length}
                </span>
              )}
            </button>

            {/* Alerts Dropdown Panel */}
            {showAlertPanel && (
              <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 shadow-xl rounded-xl z-50 overflow-hidden">
                <div className="bg-slate-900 px-4 py-3 text-white flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span className="font-display font-semibold text-sm">AI Watchdog Alerts</span>
                  </div>
                  <span className="bg-red-500/20 text-red-300 font-mono text-[10px] px-1.5 py-0.5 rounded border border-red-500/30">
                    {activeAlerts.length} Active
                  </span>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {activeAlerts.length === 0 ? (
                    <div className="p-6 text-center text-slate-400 text-xs">
                      All systems operating normally. No alerts triggered.
                    </div>
                  ) : (
                    activeAlerts.map(alert => (
                      <div key={alert.id} className="p-3 hover:bg-slate-50 transition-colors">
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-semibold text-slate-800 text-xs truncate">
                            {alert.productName}
                          </span>
                          <span className={`text-[9px] font-bold font-mono uppercase px-1.5 py-0.5 rounded ${
                            alert.type === 'overdue' ? 'bg-rose-100 text-rose-700 font-extrabold' :
                            alert.type === 'stuck' ? 'bg-amber-100 text-amber-700' :
                            alert.type === 'rejected' ? 'bg-red-100 text-red-700 font-extrabold animate-pulse' :
                            alert.type === 'idle' ? 'bg-purple-100 text-purple-700' :
                            'bg-sky-100 text-sky-700'
                          }`}>
                            {alert.type.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                          {alert.message}
                        </p>
                        <div className="mt-1 flex items-center justify-between text-[10px] font-mono text-slate-400">
                          <span>Stage: {STAGE_LABELS[alert.stage].split('.')[1].trim()}</span>
                          <span>{new Date(alert.detectedAt).toLocaleTimeString()}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="bg-slate-50 px-3 py-2.5 text-center border-t border-slate-100 space-y-1.5">
                  <div className="text-[9px] text-slate-400 font-mono flex items-center justify-center space-x-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span>Watchdog Auto-Scanning Active (15s Loop)</span>
                  </div>
                  <button
                    onClick={handleEvaluate}
                    className="text-[11px] text-indigo-600 font-semibold hover:underline flex items-center justify-center mx-auto space-x-1"
                  >
                    <RefreshCw className="w-3 h-3 text-indigo-500" />
                    <span>Trigger Manual Diagnostic Scan</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

      </div>
    </header>
  );
};
