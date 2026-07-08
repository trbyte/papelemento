/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  ProductCardDetail 
} from './components/ProductCardDetail';
import { 
  ReportsPanel 
} from './components/ReportsPanel';
import { 
  PipelineStepper 
} from './components/PipelineStepper';
import { 
  Header 
} from './components/Header';
import ChatbotWidget from './components/ChatbotWidget';
import { 
  Product,
  HistoryLog,
  PerformanceSummary,
  Role,
  Stage,
  STAGE_LABELS,
  STAGES,
  StallScore,
  StallNotification,
  ProductType,
  DeliveryRegion,
  PRODUCT_TYPES,
  DELIVERY_REGIONS
} from './types';
import { 
  FolderGit, 
  BarChart3, 
  Inbox, 
  Search, 
  RefreshCw,
  Clock,
  ShieldCheck,
  CheckCircle,
  AlertOctagon,
  TrendingUp,
  Cpu,
  Plus,
  FileText,
  User,
  LogOut,
  Sparkles,
  Building,
  Upload,
  ArrowRight,
  Send,
  Sliders,
  CheckCircle2,
  AlertCircle,
  Gauge,
  Flag,
  ChevronDown,
  ChevronRight
} from 'lucide-react';

const STAGE_SHORT_NAMES: Record<Stage, string> = {
  SALES: 'Sales',
  PDDAF: 'PDDAF',
  MOLDING: 'Molding',
  CASTING: 'Casting',
  PRODUCTION: 'Production',
  PAINTING: 'Painting',
  PACKING: 'Packing'
};

const USER_NAMES: Record<string, string> = {
  'Manufacturing Manager': 'Chief Director',
  'Sales': 'Sales Agent',
  'Department Head-PDDAF': 'Elena Alvarez',
  'Department Head-Molding': 'Carlos Ruiz',
  'Department Head-Casting': 'Diana Sison',
  'Department Head-Production': 'Andres Bonifacio',
  'Department Head-Painting': 'Luna Perez',
  'Department Head-Packing': 'Sofia Santos',
  'Department Staff-PDDAF': 'Staff PDDAF',
  'Department Staff-Molding': 'Staff Molding',
  'Department Staff-Casting': 'Staff Casting',
  'Department Staff-Production': 'Staff Production',
  'Department Staff-Painting': 'Staff Painting',
  'Department Staff-Packing': 'Staff Packing'
};

export default function App() {
  // Login & Session states
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [currentRole, setCurrentRole] = useState<Role>('Manufacturing Manager');
  const [currentDept, setCurrentDept] = useState<Stage>('PDDAF');
  const [authToken, setAuthToken] = useState<string>('');

  // Sidebar Tabs
  const [sidebarTab, setSidebarTab] = useState<'overview' | 'incoming' | 'outgoing' | 'create' | 'analytics' | 'register' | 'stall'>('overview');
  
  // Active product details view
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Incoming List Sub-Tabs
  const [incomingSubTab, setIncomingSubTab] = useState<'to_review' | 'endorsed' | 'all'>('to_review');

  // Create document Form states
  const [newDocFile, setNewDocFile] = useState<File | null>(null);
  const [newDocType, setNewDocType] = useState<string>('Purchase Order');
  const [newDocPriority, setNewDocPriority] = useState<'normal' | 'high' | 'rush'>('normal');
  const [newDocDept, setNewDocDept] = useState<Stage>('PDDAF');
  const [newDocRoute, setNewDocRoute] = useState<string>('Department Head');
  const [newDocRemark, setNewDocRemark] = useState<string>('');
  const [newDocClient, setNewDocClient] = useState<string>('');
  const [newDocSpecs, setNewDocSpecs] = useState<string>('');
  const [newDocProductType, setNewDocProductType] = useState<ProductType>('standard');
  const [newDocRegion, setNewDocRegion] = useState<DeliveryRegion>('mindanao');
  const [newDocQuantity, setNewDocQuantity] = useState<number>(50);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState<boolean>(false);

  // Data States
  const [products, setProducts] = useState<Product[]>([]);
  const [historyLogs, setHistoryLogs] = useState<HistoryLog[]>([]);
  const [reports, setReports] = useState<PerformanceSummary | null>(null);
  const [stallScores, setStallScores] = useState<StallScore[]>([]);
  const [stallAvailable, setStallAvailable] = useState<boolean>(true);
  const [expandedStallId, setExpandedStallId] = useState<string | null>(null);
  
  // UI States
  const [systemTime, setSystemTime] = useState<Date>(new Date());
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedRegisterProductId, setExpandedRegisterProductId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);

  // Clock tick
  useEffect(() => {
    const timer = setInterval(() => setSystemTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Show status notification
  const showStatus = (text: string, type: 'success' | 'error' = 'success') => {
    setStatusMessage({ text, type });
    setTimeout(() => setStatusMessage(null), 4500);
  };

  // Auth/Login action
  const handleRoleLogin = useCallback(async (role: Role, department: Stage) => {
    let username = 'chief_manager';
    if (role === 'Sales') username = 'sales_agent1';
    else if (role === 'Department Staff') username = `${department.toLowerCase()}_staff`;
    else if (role === 'Department Head') username = `${department.toLowerCase()}_head`;

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, role, department })
      });
      const data = await response.json();
      if (data.token) {
        setAuthToken(data.token);
        localStorage.setItem('papelemento_token', data.token);
        setIsLoggedIn(true);
        showStatus(`Welcome back, ${USER_NAMES[`${role}-${department}`] || USER_NAMES[role] || 'User'}!`, 'success');
      }
    } catch (error) {
      console.error('Simulated auth failed:', error);
      showStatus('Failed to sign in. Please retry.', 'error');
    }
  }, []);

  // Auto-login on mount from localStorage token
  useEffect(() => {
    const storedToken = localStorage.getItem('papelemento_token');
    if (storedToken) {
      try {
        const decodedPayload = JSON.parse(atob(storedToken));
        if (decodedPayload && decodedPayload.exp > Date.now()) {
          setAuthToken(storedToken);
          setCurrentRole(decodedPayload.role);
          if (decodedPayload.department) {
            setCurrentDept(decodedPayload.department);
          }
          setIsLoggedIn(true);
        } else {
          localStorage.removeItem('papelemento_token');
        }
      } catch (e) {
        console.error('Failed to auto-login:', e);
        localStorage.removeItem('papelemento_token');
      }
    }
  }, []);

  // Global data fetcher
  const fetchData = useCallback(async () => {
    if (!authToken) return;
    setIsLoading(true);
    try {
      const headers = { 'Authorization': `Bearer ${authToken}` };

      // Products
      const prodRes = await fetch('/api/products', { headers });
      const prodData = await prodRes.json();
      if (Array.isArray(prodData)) {
        setProducts(prodData);
        // Sync the open product to its freshest copy via a functional update so
        // fetchData does NOT depend on selectedProduct — otherwise setting it
        // here would recreate fetchData and re-trigger the fetch effect, a
        // feedback loop that compounds across consecutive open/back cycles.
        setSelectedProduct(prev => prev ? (prodData.find(p => p.id === prev.id) || prev) : prev);
      }

      // History Logs (Fetched as single optimized request)
      const logsRes = await fetch('/api/history', { headers });
      const logsData = await logsRes.json();
      if (Array.isArray(logsData)) {
        setHistoryLogs(logsData);
      }

      // Reports
      const reportsRes = await fetch('/api/reports', { headers });
      const reportsData = await reportsRes.json();
      setReports(reportsData);

      // Stall-detection model scores (Python sidecar, fails soft)
      try {
        const stallRes = await fetch('/api/stall/scores', { headers });
        const stallData = await stallRes.json();
        setStallAvailable(!!stallData.available);
        if (Array.isArray(stallData.scores)) {
          setStallScores(stallData.scores);
        }
      } catch {
        setStallAvailable(false);
      }

    } catch (err) {
      console.error('Data sync error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    if (authToken && isLoggedIn) {
      fetchData();
    }
  }, [authToken, isLoggedIn, fetchData]);

  // Polling
  useEffect(() => {
    const pollInterval = setInterval(() => {
      if (authToken && isLoggedIn) {
        fetchData();
      }
    }, 12000);
    return () => clearInterval(pollInterval);
  }, [authToken, isLoggedIn, fetchData]);

  // Handle Form file upload drag events
  const handleFormDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleFormDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setNewDocFile(e.dataTransfer.files[0]);
    }
  };

  const handleFormFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setNewDocFile(e.target.files[0]);
    }
  };

  // Submit and Route action
  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDocClient || !newDocSpecs) {
      alert('Please fill out Client Name and Product Specifications.');
      return;
    }

    try {
      setIsLoading(true);
      const payload = {
        clientName: newDocClient,
        specs: newDocSpecs,
        priority: newDocPriority,
        customizationNotes: newDocRemark,
        initialStage: newDocDept,
        productType: newDocProductType,
        deliveryRegion: newDocRegion,
        quantity: newDocQuantity
      };

      const response = await fetch('/api/products', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        const productCreated = await response.json();
        
        // If a file was selected, upload it to the checklist
        if (newDocFile && productCreated.id) {
          const formData = new FormData();
          formData.append('file', newDocFile);
          formData.append('documentName', 'Sales Order Form');

          await fetch(`/api/products/${productCreated.id}/documents/upload`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${authToken}` },
            body: formData
          });
        }

        showStatus('New Document entered and routed successfully!', 'success');
        
        // Clear fields
        setNewDocClient('');
        setNewDocSpecs('');
        setNewDocRemark('');
        setNewDocFile(null);
        setSidebarTab('incoming');
        fetchData();
      } else {
        const err = await response.json();
        showStatus(err.error || 'Failed to submit document.', 'error');
      }
    } catch (err) {
      showStatus('Network error creating document.', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  // Actions proxied to API
  const handleUploadDocument = async (productId: string, docName: string, file: File) => {
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('documentName', docName);

      const response = await fetch(`/api/products/${productId}/documents/upload`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${authToken}` },
        body: formData
      });
      if (response.ok) {
        showStatus(`Document "${docName}" uploaded successfully.`);
        fetchData();
      } else {
        const errData = await response.json();
        showStatus(errData.error || 'Upload rejected.', 'error');
      }
    } catch (e) {
      showStatus('Network error uploading file.', 'error');
    }
  };

  const handleStartWork = async (productId: string) => {
    try {
      const response = await fetch(`/api/products/${productId}/work/start`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${authToken}` }
      });
      if (response.ok) {
        showStatus('Fabrication work started.');
        fetchData();
      }
    } catch (e) {
      showStatus('Network error.', 'error');
    }
  };

  const handleCompleteWork = async (productId: string) => {
    try {
      const response = await fetch(`/api/products/${productId}/work/complete`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${authToken}` }
      });
      if (response.ok) {
        showStatus('Work submitted for Head endorsement.');
        fetchData();
      } else {
        const errData = await response.json();
        alert(errData.error);
      }
    } catch (e) {
      showStatus('Network error.', 'error');
    }
  };

  const handleHeadSubmit = async (productId: string, action: 'submit' | 'reject', reason?: string) => {
    try {
      const response = await fetch(`/api/products/${productId}/head/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify({ action, rejectionReason: reason })
      });
      if (response.ok) {
        if (action === 'submit') {
          showStatus('Checklists verified. Endorsed and routed to Manager approval.');
        } else {
          showStatus('Flawed package returned to staff queue.');
        }
        fetchData();
      }
    } catch (e) {
      showStatus('Network error.', 'error');
    }
  };

  const handleManagerAction = async (productId: string, action: 'approve' | 'reject', reason?: string) => {
    const endpoint = action === 'approve' ? 'approve' : 'reject';
    try {
      const response = await fetch(`/api/products/${productId}/manager/${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify({ rejectionReason: reason })
      });
      if (response.ok) {
        if (action === 'approve') {
          showStatus('Approved & signed-off. Stage advanced successfully!');
        } else {
          showStatus('Order returned with corrective remarks.');
        }
        fetchData();
      } else {
        const errData = await response.json();
        showStatus(errData.error || 'Action failed.', 'error');
      }
    } catch (e) {
      showStatus('Network error.', 'error');
    }
  };

  // Re-pull the stall-detection model scores (notifications recompute from them).
  const handleRescore = async () => {
    try {
      await fetchData();
      showStatus('Stall-detection model re-scored all orders.');
    } catch (e) {
      console.error(e);
    }
  };

  const handleResetSeed = async () => {
    try {
      const response = await fetch('/api/admin/reset-seed', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${authToken}` }
      });
      if (response.ok) {
        showStatus('Database successfully reset to pristine seed state.');
        fetchData();
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Notifications are derived purely from the stall-detection model: every
  // order the model flags (`flag_as_stale`) becomes a notification, joined to
  // its product for a name/stage and sorted by late probability (highest first).
  const stallNotifications: StallNotification[] = stallScores
    .filter(s => s.flag_as_stale)
    .map(s => {
      const p = products.find(pr => pr.id === s.productId);
      return {
        productId: s.productId,
        productName: p ? `${p.clientName} (${p.specs.slice(0, 30)}...)` : s.productId,
        stage: (p?.currentStage ?? 'SALES') as Stage,
        latePct: Math.round(s.late_probability * 100),
        predictedRemainingDays: s.predicted_remaining_days,
        topReason: s.top_reason,
      };
    })
    .sort((a, b) => b.latePct - a.latePct);
  const flaggedProductIds = new Set(stallNotifications.map(n => n.productId));

  // Count active products by stage
  const getStageCount = (stage: Stage) => {
    return products.filter(p => p.currentStage === stage && p.currentStatus !== 'delivered').length;
  };

  // Switch role and log out
  const handleLogOut = () => {
    setIsLoggedIn(false);
    setAuthToken('');
    setSelectedProduct(null);
  };

  // Main login wrapper render
  if (!isLoggedIn) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col justify-center items-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 shadow-xl rounded-2xl p-8 space-y-6">
          <div className="text-center space-y-1">
            <span className="font-display font-black tracking-widest text-indigo-600 text-sm block">
              PAPELEMENTO DOCFLOW
            </span>
            <h1 className="text-2xl font-bold font-display text-slate-900">
              Welcome back
            </h1>
            <p className="text-slate-500 text-xs">
              Choose how you're signing in today.
            </p>
          </div>

          <div className="space-y-3">
            {/* Dept Head */}
            <button 
              onClick={() => {
                setCurrentRole('Department Head');
              }}
              className={`w-full p-4 rounded-xl border text-left transition-all ${
                currentRole === 'Department Head' 
                  ? 'bg-slate-900 border-slate-900 text-white' 
                  : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <div className="flex justify-between items-center">
                <strong className="text-xs block font-bold">Department Head</strong>
                <span className="text-[10px] uppercase font-mono opacity-60">Auditor</span>
              </div>
              <p className="text-[10.5px] opacity-75 mt-0.5">Review • endorse • return documents</p>
            </button>

            {currentRole === 'Department Head' && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2 animate-fadeIn">
                <label className="text-[10px] font-bold text-slate-500 block uppercase">
                  Select department Head(s) ▾
                </label>
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  {STAGES.map((stg) => (
                    <button
                      key={stg}
                      onClick={() => setCurrentDept(stg)}
                      className={`p-2 rounded-lg font-bold text-[11px] border transition-all ${
                        currentDept === stg 
                          ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm' 
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {STAGE_SHORT_NAMES[stg]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Manager */}
            <button 
              onClick={() => {
                setCurrentRole('Manufacturing Manager');
              }}
              className={`w-full p-4 rounded-xl border text-left transition-all ${
                currentRole === 'Manufacturing Manager' 
                  ? 'bg-slate-900 border-slate-900 text-white' 
                  : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <div className="flex justify-between items-center">
                <strong className="text-xs block font-bold">Manager</strong>
                <span className="text-[10px] uppercase font-mono opacity-60">Authority</span>
              </div>
              <p className="text-[10.5px] opacity-75 mt-0.5">Final approval authority</p>
            </button>

            {/* Staff */}
            <button 
              onClick={() => {
                setCurrentRole('Department Staff');
              }}
              className={`w-full p-4 rounded-xl border text-left transition-all ${
                currentRole === 'Department Staff' 
                  ? 'bg-slate-900 border-slate-900 text-white' 
                  : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <div className="flex justify-between items-center">
                <strong className="text-xs block font-bold">Department Staff</strong>
                <span className="text-[10px] uppercase font-mono opacity-60">Production</span>
              </div>
              <p className="text-[10.5px] opacity-75 mt-0.5">Upload checklists • execute fabrication</p>
            </button>

            {currentRole === 'Department Staff' && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2 animate-fadeIn">
                <label className="text-[10px] font-bold text-slate-500 block uppercase">
                  Select your department ▾
                </label>
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  {STAGES.map((stg) => (
                    <button
                      key={stg}
                      onClick={() => setCurrentDept(stg)}
                      className={`p-2 rounded-lg font-bold text-[11px] border transition-all ${
                        currentDept === stg 
                          ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm' 
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {STAGE_SHORT_NAMES[stg]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Sales */}
            <button 
              onClick={() => {
                setCurrentRole('Sales');
              }}
              className={`w-full p-4 rounded-xl border text-left transition-all ${
                currentRole === 'Sales' 
                  ? 'bg-slate-900 border-slate-900 text-white' 
                  : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <div className="flex justify-between items-center">
                <strong className="text-xs block font-bold">Sales</strong>
                <span className="text-[10px] uppercase font-mono opacity-60">Entry</span>
              </div>
              <p className="text-[10.5px] opacity-75 mt-0.5">Register orders • set priority</p>
            </button>
          </div>

          <button 
            onClick={() => handleRoleLogin(currentRole, currentDept)}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 px-4 rounded-xl shadow-lg transition-all text-xs tracking-wider uppercase flex items-center justify-center space-x-2"
          >
            <span>Continue</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // Active workspace count calculations
  const pendingActionProducts = products.filter(p => {
    if (currentRole === 'Manufacturing Manager') {
      return p.currentStatus === 'pending_manager_approval';
    } else if (currentRole === 'Department Head') {
      return p.currentStage === currentDept && p.currentStatus === 'pending_head_review';
    } else if (currentRole === 'Department Staff') {
      return p.currentStage === currentDept && (p.currentStatus === 'queued' || p.currentStatus === 'in-progress' || p.currentStatus === 'rejected');
    }
    return false;
  });

  const activeAlertCount = stallNotifications.length;
  const completedWeekCount = products.filter(p => p.currentStatus === 'delivered').length;

  return (
    <div className="min-h-screen bg-slate-50/50 flex flex-col font-sans">
      
      {/* Top Header Panel (branding + system status) */}
      <Header
        currentRole={currentRole}
        currentDept={currentDept}
        onRoleChange={handleRoleLogin}
        notifications={stallNotifications}
        onRescore={handleRescore}
        onResetSeed={handleResetSeed}
        systemTime={systemTime}
      />

      {/* Dynamic Status Notifications */}
      {statusMessage && (
        <div className="fixed top-16 right-4 z-50 animate-fadeIn">
          <div className={`px-4 py-3 rounded-xl shadow-lg border text-xs font-bold font-sans flex items-center space-x-2 ${
            statusMessage.type === 'error' 
              ? 'bg-rose-50 border-rose-200 text-rose-700' 
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}>
            <span className={`w-1.5 h-1.5 rounded-full ${statusMessage.type === 'error' ? 'bg-rose-500' : 'bg-emerald-500'}`} />
            <span>{statusMessage.text}</span>
          </div>
        </div>
      )}

      {/* Main Container */}
      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col lg:flex-row gap-6">
        
        {/* Left Column: Persistent Navigation Sidebar */}
        <aside className="w-full lg:w-64 shrink-0 space-y-6">
          
          {/* User Profile info block */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-full bg-slate-900 border border-slate-200 text-white flex items-center justify-center font-bold text-xs shrink-0 font-display">
                {currentRole === 'Manufacturing Manager' ? 'M' : currentRole.substring(11, 12)}
              </div>
              <div className="min-w-0">
                <span className="font-bold text-slate-800 text-xs truncate block leading-tight">
                  {USER_NAMES[`${currentRole}-${currentDept}`] || USER_NAMES[currentRole] || 'User'}
                </span>
                <span className="text-[9px] font-bold text-slate-400 font-mono block tracking-wider uppercase mt-0.5">
                  {currentRole === 'Manufacturing Manager' ? 'Manager' : 
                   currentRole === 'Sales' ? 'Sales Rep' : `${currentRole} • ${currentDept}`}
                </span>
              </div>
            </div>

            <button 
              onClick={handleLogOut}
              className="w-full bg-slate-50 hover:bg-slate-100 border border-slate-200 hover:border-slate-300 text-slate-600 font-semibold text-[11px] py-1.5 rounded-xl transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Switch Perspective</span>
            </button>
          </div>

          {/* Sidebar Menu Items */}
          <nav className="bg-white border border-slate-200 rounded-2xl p-2 shadow-sm space-y-1">
            <button
              onClick={() => { setSelectedProduct(null); setSidebarTab('overview'); }}
              className={`w-full px-4 py-3 rounded-xl text-xs font-bold tracking-tight transition-all flex items-center justify-between ${
                sidebarTab === 'overview' && !selectedProduct
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <Inbox className="w-4 h-4 shrink-0" />
                <span>Overview</span>
              </div>
            </button>

            <button
              onClick={() => { setSelectedProduct(null); setSidebarTab('incoming'); }}
              className={`w-full px-4 py-3 rounded-xl text-xs font-bold tracking-tight transition-all flex items-center justify-between ${
                sidebarTab === 'incoming' && !selectedProduct
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <Inbox className="w-4 h-4 shrink-0" />
                <span>Incoming</span>
              </div>
              {pendingActionProducts.length > 0 && (
                <span className="bg-indigo-600 text-white text-[9px] font-black font-mono w-4 h-4 rounded-full flex items-center justify-center shrink-0">
                  {pendingActionProducts.length}
                </span>
              )}
            </button>

            <button
              onClick={() => { setSelectedProduct(null); setSidebarTab('outgoing'); }}
              className={`w-full px-4 py-3 rounded-xl text-xs font-bold tracking-tight transition-all flex items-center justify-between ${
                sidebarTab === 'outgoing' && !selectedProduct
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <Send className="w-4 h-4 shrink-0" />
                <span>Outgoing</span>
              </div>
            </button>

            <button
              onClick={() => { setSelectedProduct(null); setSidebarTab('create'); }}
              className={`w-full px-4 py-3 rounded-xl text-xs font-bold tracking-tight transition-all flex items-center justify-between ${
                sidebarTab === 'create' && !selectedProduct
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <Plus className="w-4 h-4 shrink-0" />
                <span>Create</span>
              </div>
            </button>

            <hr className="border-slate-100 my-1 mx-2" />

            <button
              onClick={() => { setSelectedProduct(null); setSidebarTab('analytics'); }}
              className={`w-full px-4 py-3 rounded-xl text-xs font-bold tracking-tight transition-all flex items-center justify-between ${
                sidebarTab === 'analytics' && !selectedProduct
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <BarChart3 className="w-4 h-4 shrink-0" />
                <span>Analytics</span>
              </div>
            </button>

            <button
              onClick={() => { setSelectedProduct(null); setSidebarTab('register'); }}
              className={`w-full px-4 py-3 rounded-xl text-xs font-bold tracking-tight transition-all flex items-center justify-between ${
                sidebarTab === 'register' && !selectedProduct
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <FolderGit className="w-4 h-4 shrink-0" />
                <span>Central Register</span>
              </div>
            </button>

            <button
              onClick={() => { setSelectedProduct(null); setSidebarTab('stall'); }}
              className={`w-full px-4 py-3 rounded-xl text-xs font-bold tracking-tight transition-all flex items-center justify-between ${
                sidebarTab === 'stall' && !selectedProduct
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <Gauge className="w-4 h-4 shrink-0" />
                <span>Stall Detection</span>
              </div>
              {stallScores.filter(s => s.flag_as_stale).length > 0 && (
                <span className="bg-rose-600 text-white text-[9px] font-black font-mono w-4 h-4 rounded-full flex items-center justify-center shrink-0">
                  {stallScores.filter(s => s.flag_as_stale).length}
                </span>
              )}
            </button>
          </nav>

        </aside>

        {/* Right Column: Dynamic Main Pane Content */}
        <main className="flex-1 min-w-0">
          
          {/* If a product detail is selected, load the detail page exclusively! */}
          {selectedProduct ? (
            <ProductCardDetail 
              product={selectedProduct}
              userRole={currentRole}
              userDept={currentDept}
              historyLogs={historyLogs}
              onUploadDocument={handleUploadDocument}
              onStartWork={handleStartWork}
              onCompleteWork={handleCompleteWork}
              onHeadSubmit={handleHeadSubmit}
              onManagerAction={handleManagerAction}
              onBack={() => setSelectedProduct(null)}
              stallScore={stallScores.find(s => s.productId === selectedProduct.id)}
            />
          ) : (
            <div className="space-y-6">
              
              {/* SUB-VIEW: OVERVIEW (1b & 2a) */}
              {sidebarTab === 'overview' && (
                <div className="space-y-6">
                  
                  {/* Dynamic welcome headers */}
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h1 className="font-display font-bold text-xl text-slate-900">
                        {currentRole === 'Manufacturing Manager' 
                          ? 'Overview' 
                          : `Good morning, ${USER_NAMES[`${currentRole}-${currentDept}`] || USER_NAMES[currentRole] || 'User'}`}
                      </h1>
                      <p className="text-slate-500 text-xs mt-0.5">
                        {currentRole === 'Manufacturing Manager' 
                          ? 'Everything moving through the shop today.' 
                          : "Here's what needs you today."}
                      </p>
                    </div>

                    <button 
                      onClick={() => setSidebarTab('create')}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs py-2 px-4 rounded-xl shadow-sm transition-all flex items-center space-x-1 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>New document</span>
                    </button>
                  </div>

                  {/* Stall-detection banner for Manufacturing Manager (2a) */}
                  {currentRole === 'Manufacturing Manager' && activeAlertCount > 0 && (
                    <div className="bg-rose-50/50 border border-rose-200 rounded-2xl p-5 flex flex-wrap sm:flex-nowrap items-start justify-between gap-4">
                      <div className="flex items-start space-x-3">
                        <Gauge className="w-5 h-5 text-rose-600 shrink-0 mt-0.5 animate-pulse" />
                        <div>
                          <strong className="text-xs font-bold text-rose-900 font-display block">✦ Stall detection • {activeAlertCount} orders flagged</strong>
                          <p className="text-[11px] text-rose-800 leading-relaxed mt-0.5">
                            {stallNotifications.slice(0, 2).map(n => n.productName).join(' & ')} {stallNotifications.length > 2 ? 'and others ' : ''}are predicted to slip their promised date. Prioritize before the deadline breaches.
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => { setSelectedProduct(null); setSidebarTab('stall'); }}
                        className="bg-white hover:bg-rose-100/50 text-rose-700 font-bold text-[11px] px-3.5 py-1.5 rounded-xl border border-rose-200 transition-colors shrink-0"
                      >
                        Review
                      </button>
                    </div>
                  )}

                  {/* Three Metric Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Card 1 */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-1">
                      <span className="text-[10px] font-mono font-bold tracking-wider text-slate-400 uppercase block">
                        {currentRole === 'Manufacturing Manager' ? 'Awaiting my approval' : 'Pending my action'}
                      </span>
                      <p className="font-display font-black text-3xl text-indigo-600">
                        {pendingActionProducts.length}
                      </p>
                      <p className="text-[10.5px] text-slate-400 font-medium">
                        Documents requiring routing actions
                      </p>
                    </div>

                    {/* Card 2 */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-1">
                      <span className="text-[10px] font-mono font-bold tracking-wider text-slate-400 uppercase block">
                        {currentRole === 'Manufacturing Manager' ? 'Overdue / at risk' : 'Overdue in department'}
                      </span>
                      <p className="font-display font-black text-3xl text-rose-600">
                        {currentRole === 'Manufacturing Manager'
                          ? activeAlertCount
                          : stallNotifications.filter(n => n.stage === currentDept).length}
                      </p>
                      <p className="text-[10.5px] text-slate-400 font-medium">
                        Delayed stage checklists
                      </p>
                    </div>

                    {/* Card 3 */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-1">
                      <span className="text-[10px] font-mono font-bold tracking-wider text-slate-400 uppercase block">
                        {currentRole === 'Manufacturing Manager' ? 'Completed this week' : 'Awaiting others'}
                      </span>
                      <p className="font-display font-black text-3xl text-slate-900">
                        {currentRole === 'Manufacturing Manager' 
                          ? completedWeekCount 
                          : products.filter(p => p.currentStage !== currentDept && p.currentStatus !== 'delivered').length}
                      </p>
                      <p className="text-[10.5px] text-slate-400 font-medium">
                        WIP tracking queue items
                      </p>
                    </div>
                  </div>

                  {/* 2a - PIPELINE OVERVIEW STRIP (Where orders are now) */}
                  {currentRole === 'Manufacturing Manager' && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                        <span className="text-[10.5px] font-bold font-mono text-slate-400 uppercase tracking-widest block">
                          PIPELINE OVERVIEW — WHERE ORDERS ARE NOW
                        </span>
                        <button
                          onClick={handleRescore}
                          className="text-[10px] font-bold text-indigo-600 hover:underline flex items-center space-x-1"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Re-score orders</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                        {STAGES.map((stg, idx) => {
                          const count = getStageCount(stg);
                          const hasStuck = stallNotifications.some(n => n.stage === stg);

                          return (
                            <button
                              key={stg}
                              onClick={() => {
                                setIncomingSubTab('all');
                                setSidebarTab('incoming');
                              }}
                              className="p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 hover:border-slate-300 rounded-xl text-left transition-all relative flex flex-col justify-between"
                            >
                              <div>
                                <span className="text-[8px] font-mono font-black text-slate-400 tracking-wider uppercase block">
                                  STAGE {idx + 1}
                                </span>
                                <h4 className="font-display font-extrabold text-[11px] text-slate-800 truncate mt-0.5">
                                  {STAGE_SHORT_NAMES[stg]}
                                </h4>
                              </div>
                              <div className="flex items-center justify-between mt-3.5">
                                <span className="font-display font-black text-sm text-indigo-600">
                                  {count}
                                </span>
                                {hasStuck && (
                                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" title="Stall-flagged order in this stage" />
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 1b - NEEDS YOUR ATTENTION List (For Heads & Staff) */}
                  {currentRole !== 'Manufacturing Manager' && (
                    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 space-y-4">
                      <span className="text-[10.5px] font-bold font-mono text-slate-400 uppercase tracking-widest block pb-2 border-b border-slate-100">
                        NEEDS YOUR ATTENTION
                      </span>

                      {pendingActionProducts.length === 0 ? (
                        <div className="text-center py-10 text-slate-400 text-xs font-mono">
                          No immediate pending documents. You are all caught up!
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {pendingActionProducts.map((p) => {
                            const isOverdue = flaggedProductIds.has(p.id);
                            return (
                              <div 
                                key={p.id} 
                                className="py-3 flex items-center justify-between gap-4 hover:bg-slate-50/50 px-2 rounded-xl transition-all"
                              >
                                <div className="min-w-0">
                                  <strong className="text-xs font-bold text-slate-800 block truncate">
                                    Purchase Order - PO-{p.id}
                                  </strong>
                                  <span className="text-[11px] text-slate-400 font-mono block mt-0.5">
                                    from {STAGE_SHORT_NAMES[p.currentStage]} · raised by staff · Priority: <span className="font-semibold uppercase">{p.priority}</span>
                                  </span>
                                </div>
                                <div className="flex items-center space-x-2 shrink-0">
                                  {isOverdue ? (
                                    <span className="bg-red-50 text-red-600 text-[9px] font-extrabold font-mono uppercase px-2 py-0.5 rounded border border-red-200">
                                      ✦ Overdue
                                    </span>
                                  ) : (
                                    <span className="bg-blue-50 text-blue-600 text-[9px] font-extrabold font-mono uppercase px-2 py-0.5 rounded border border-blue-100">
                                      {p.currentStatus.replace('_', ' ')}
                                    </span>
                                  )}
                                  <button 
                                    onClick={() => setSelectedProduct(p)}
                                    className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px] px-3 py-1.5 rounded-lg transition-all"
                                  >
                                    Open
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Stall-detection flagged-order feed side widget */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                      <span className="text-[10.5px] font-bold font-mono text-slate-400 uppercase tracking-widest block">
                        STALL-FLAGGED ORDERS ({stallNotifications.length})
                      </span>
                    </div>

                    {!stallAvailable ? (
                      <p className="text-xs text-slate-400 font-mono text-center py-6">
                        Stall-detection service offline — no risk scores available.
                      </p>
                    ) : stallNotifications.length === 0 ? (
                      <p className="text-xs text-slate-400 font-mono text-center py-6">
                        No orders flagged by the stall-detection model.
                      </p>
                    ) : (
                      <div className="space-y-3.5 max-h-[220px] overflow-y-auto pr-1">
                        {stallNotifications.map(note => (
                          <div key={note.productId} className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
                            <div className="flex justify-between items-center">
                              <strong className="text-slate-800 block truncate font-semibold max-w-[150px]">
                                {note.productName}
                              </strong>
                              <span className="text-[8px] font-mono font-extrabold bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded border border-rose-200 uppercase">
                                {note.latePct}% late
                              </span>
                            </div>
                            <p className="text-slate-600 text-[11px] leading-relaxed">{note.topReason}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                </div>
              )}

              {/* SUB-VIEW: INCOMING (1c & 2b) */}
              {sidebarTab === 'incoming' && (
                <div className="space-y-6">
                  
                  {/* Header info */}
                  <div>
                    <h1 className="font-display font-bold text-xl text-slate-900">
                      Incoming
                    </h1>
                    <p className="text-slate-500 text-xs mt-0.5">
                      {currentRole === 'Manufacturing Manager' 
                        ? 'AI surfaces the risky ones to the top — you decide.' 
                        : 'Documents routed to you for review or endorsement.'}
                    </p>
                  </div>

                  {/* Filter tabs */}
                  <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200/80 p-2 rounded-2xl shadow-sm">
                    <div className="flex space-x-1.5">
                      <button
                        onClick={() => setIncomingSubTab('to_review')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                          incomingSubTab === 'to_review' 
                            ? 'bg-slate-900 text-white shadow-sm' 
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        To review • {pendingActionProducts.length}
                      </button>
                      
                      <button
                        onClick={() => setIncomingSubTab('endorsed')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                          incomingSubTab === 'endorsed' 
                            ? 'bg-slate-900 text-white shadow-sm' 
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        Endorsed / Complete • {
                          products.filter(p => {
                            if (currentRole === 'Manufacturing Manager') {
                              return p.currentStatus === 'delivered';
                            } else {
                              return p.currentStage === currentDept && p.currentStatus === 'pending_manager_approval';
                            }
                          }).length
                        }
                      </button>

                      <button
                        onClick={() => setIncomingSubTab('all')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                          incomingSubTab === 'all' 
                            ? 'bg-slate-900 text-white shadow-sm' 
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        All WIP items
                      </button>
                    </div>

                    {/* Simple search box */}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input 
                        type="text" 
                        placeholder="Search document..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="bg-slate-50 border border-slate-200 text-xs rounded-xl pl-8 pr-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-slate-900 w-44"
                      />
                    </div>
                  </div>

                  {/* Incoming table list */}
                  <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                    
                    {/* Filtering local list */}
                    {(() => {
                      const list = products.filter(p => {
                        const matchesSearch = p.clientName.toLowerCase().includes(searchTerm.toLowerCase()) || 
                                              p.specs.toLowerCase().includes(searchTerm.toLowerCase());
                        if (!matchesSearch) return false;

                        if (incomingSubTab === 'to_review') {
                          if (currentRole === 'Manufacturing Manager') {
                            return p.currentStatus === 'pending_manager_approval';
                          } else if (currentRole === 'Department Head') {
                            return p.currentStage === currentDept && p.currentStatus === 'pending_head_review';
                          } else if (currentRole === 'Department Staff') {
                            return p.currentStage === currentDept && (p.currentStatus === 'queued' || p.currentStatus === 'in-progress' || p.currentStatus === 'rejected');
                          } else if (currentRole === 'Sales') {
                            return p.currentStage === 'SALES' && (p.currentStatus === 'queued' || p.currentStatus === 'in-progress' || p.currentStatus === 'rejected');
                          } else {
                            return p.currentStage === currentDept && p.currentStatus === 'pending_head_review';
                          }
                        } else if (incomingSubTab === 'endorsed') {
                          if (currentRole === 'Manufacturing Manager') {
                            return p.currentStatus === 'delivered';
                          } else {
                            const currentStageIndex = STAGES.indexOf(currentDept);
                            const productStageIndex = STAGES.indexOf(p.currentStage);
                            
                            if (productStageIndex > currentStageIndex) {
                              return true;
                            }
                            
                            if (p.currentStage === currentDept) {
                              if (currentRole === 'Department Head') {
                                return p.currentStatus === 'pending_manager_approval' || p.currentStatus === 'delivered';
                              } else if (currentRole === 'Department Staff') {
                                return p.currentStatus === 'pending_head_review' || p.currentStatus === 'pending_manager_approval' || p.currentStatus === 'delivered';
                              } else if (currentRole === 'Sales') {
                                return p.currentStatus !== 'queued' && p.currentStatus !== 'in-progress';
                              }
                            }
                            return false;
                          }
                        }
                        // 'all' WIP items
                        return p.currentStatus !== 'delivered';
                      });

                      if (list.length === 0) {
                        return (
                          <div className="text-center py-16 text-slate-400 text-xs font-mono">
                            No incoming items match this filter.
                          </div>
                        );
                      }

                      return (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-100 font-mono text-slate-400 font-semibold uppercase tracking-wider">
                                <th className="px-5 py-3">Document / Order</th>
                                <th className="px-5 py-3">From Department</th>
                                <th className="px-5 py-3 text-center">Priority</th>
                                <th className="px-5 py-3 text-center">Status</th>
                                <th className="px-5 py-3 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 font-sans text-slate-600">
                              {list.map((p) => {
                                const isOverdue = flaggedProductIds.has(p.id);
                                
                                return (
                                  <tr key={p.id} className="hover:bg-indigo-50/10 transition-colors">
                                    <td className="px-5 py-4">
                                      <span className="font-bold text-slate-800 text-xs block">
                                        Purchase Order - PO-{p.id}
                                      </span>
                                      <span className="text-[10.5px] text-slate-400 block mt-0.5 font-mono max-w-xs truncate">
                                        {p.specs} • Client: {p.clientName}
                                      </span>
                                    </td>
                                    <td className="px-5 py-4 font-mono font-semibold text-indigo-600 text-[11px]">
                                      {STAGE_SHORT_NAMES[p.currentStage]} department
                                    </td>
                                    <td className="px-5 py-4 text-center">
                                      <span className={`text-[9px] font-extrabold font-mono uppercase px-2 py-0.5 rounded ${
                                        p.priority === 'rush' ? 'bg-red-100 text-red-700' :
                                        p.priority === 'high' ? 'bg-amber-100 text-amber-700' :
                                        p.priority === 'normal' ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600'
                                      }`}>
                                        {p.priority}
                                      </span>
                                    </td>
                                    <td className="px-5 py-4 text-center">
                                      {isOverdue ? (
                                        <span className="bg-red-50 text-red-600 text-[9px] font-black font-mono uppercase px-2 py-0.5 rounded border border-red-200 animate-pulse">
                                          ✦ Overdue
                                        </span>
                                      ) : (
                                        <span className={`text-[9px] font-extrabold font-mono uppercase px-2 py-0.5 rounded ${
                                          p.currentStatus === 'delivered' ? 'bg-emerald-100 text-emerald-700' :
                                          p.currentStatus === 'pending_manager_approval' ? 'bg-purple-100 text-purple-700' :
                                          'bg-slate-100 text-slate-600'
                                        }`}>
                                          {p.currentStatus.replace('_', ' ')}
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-5 py-4 text-right">
                                      <button 
                                        onClick={() => setSelectedProduct(p)}
                                        className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] px-3.5 py-1.5 rounded-xl shadow-sm transition-all cursor-pointer"
                                      >
                                        Open
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      );
                    })()}
                  </div>

                </div>
              )}

              {/* SUB-VIEW: OUTGOING (1e) */}
              {sidebarTab === 'outgoing' && (
                <div className="space-y-6">
                  
                  {/* Header */}
                  <div>
                    <h1 className="font-display font-bold text-xl text-slate-900">
                      Outgoing
                    </h1>
                    <p className="text-slate-500 text-xs mt-0.5">
                      Documents you've sent or endorsed onward — see who has them now.
                    </p>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                    {(() => {
                      // Outgoing products: if they were previously handled, or showing active queue distribution
                      const outgoingList = products.filter(p => {
                        const matchesSearch = p.clientName.toLowerCase().includes(searchTerm.toLowerCase()) || 
                                              p.specs.toLowerCase().includes(searchTerm.toLowerCase());
                        if (!matchesSearch) return false;

                        // Manager views everything completed or forwarded
                        if (currentRole === 'Manufacturing Manager') {
                          return p.currentStatus === 'delivered' || p.currentStage !== 'SALES';
                        }
                        
                        const currentStageIndex = STAGES.indexOf(currentDept);
                        const productStageIndex = STAGES.indexOf(p.currentStage);
                        
                        // Case 1: Product is in a stage that is strictly after currentDept
                        if (productStageIndex > currentStageIndex) {
                          return true;
                        }
                        
                        // Case 2: Product is in the same stage, but has been submitted/endorsed onward
                        if (p.currentStage === currentDept) {
                          if (currentRole === 'Department Staff') {
                            // Staff has sent it to head for review
                            return p.currentStatus === 'pending_head_review' || 
                                   p.currentStatus === 'pending_manager_approval' || 
                                   p.currentStatus === 'delivered';
                          } else if (currentRole === 'Department Head') {
                            // Head has sent it to manager
                            return p.currentStatus === 'pending_manager_approval' || 
                                   p.currentStatus === 'delivered';
                          } else if (currentRole === 'Sales') {
                            // Sales has entered it and it is now queued or in-progress or further
                            return p.currentStatus !== 'queued' && p.currentStatus !== 'in-progress';
                          }
                        }
                        
                        return false;
                      });

                      if (outgoingList.length === 0) {
                        return (
                          <div className="text-center py-16 text-slate-400 text-xs font-mono">
                            No outgoing items on record yet. Run a checklist submission to forward items!
                          </div>
                        );
                      }

                      return (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-100 font-mono text-slate-400 font-semibold uppercase tracking-wider">
                                <th className="px-5 py-3">Document</th>
                                <th className="px-5 py-3">Now With</th>
                                <th className="px-5 py-3 text-center">Status</th>
                                <th className="px-5 py-3 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 font-sans text-slate-600">
                              {outgoingList.map((p) => {
                                let nowWithLabel = 'done';
                                if (p.currentStatus === 'pending_manager_approval') {
                                  nowWithLabel = 'Manager (Approval)';
                                } else if (p.currentStatus === 'pending_head_review') {
                                  nowWithLabel = `${STAGE_SHORT_NAMES[p.currentStage]} Head`;
                                } else if (p.currentStatus === 'in-progress' || p.currentStatus === 'queued' || p.currentStatus === 'rejected') {
                                  nowWithLabel = `${STAGE_SHORT_NAMES[p.currentStage]} Staff`;
                                }

                                return (
                                  <tr key={p.id} className="hover:bg-indigo-50/10 transition-colors">
                                    <td className="px-5 py-4">
                                      <strong className="text-xs font-bold text-slate-800 block">
                                        Purchase Order - PO-{p.id}
                                      </strong>
                                      <span className="text-[10.5px] text-slate-400 block mt-0.5">
                                        Client: {p.clientName} · Spec: {p.specs}
                                      </span>
                                    </td>
                                    <td className="px-5 py-4 font-mono font-semibold text-slate-700 text-[11.5px]">
                                      {nowWithLabel}
                                    </td>
                                    <td className="px-5 py-4 text-center">
                                      <span className={`text-[9px] font-extrabold font-mono uppercase px-2 py-0.5 rounded ${
                                        p.currentStatus === 'delivered' ? 'bg-emerald-100 text-emerald-700' :
                                        p.currentStatus === 'pending_manager_approval' ? 'bg-purple-100 text-purple-700' :
                                        'bg-blue-100 text-blue-700'
                                      }`}>
                                        {p.currentStatus === 'delivered' ? 'Approved' : 'Forwarded'}
                                      </span>
                                    </td>
                                    <td className="px-5 py-4 text-right">
                                      <button 
                                        onClick={() => setSelectedProduct(p)}
                                        className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-[11px] px-3.5 py-1.5 rounded-lg transition-colors"
                                      >
                                        Track
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      );
                    })()}
                  </div>

                </div>
              )}

              {/* SUB-VIEW: CREATE (1f) */}
              {sidebarTab === 'create' && (
                <div className="space-y-6">
                  
                  {/* Header */}
                  <div>
                    <h1 className="font-display font-bold text-xl text-slate-900">
                      New document
                    </h1>
                    <p className="text-slate-500 text-xs mt-0.5">
                      Enter a document into the system and route it for action.
                    </p>
                  </div>

                  <form onSubmit={handleSubmitForm} className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 space-y-6">
                    
                    {/* Drag-and-drop file attachment container */}
                    <div>
                      <span className="text-[10px] font-bold font-mono text-slate-400 uppercase tracking-wider block mb-2">
                        ATTACHMENT
                      </span>

                      <div 
                        onDragEnter={handleFormDrag}
                        onDragOver={handleFormDrag}
                        onDragLeave={handleFormDrag}
                        onDrop={handleFormDrop}
                        className={`border-2 border-dashed rounded-xl p-8 text-center transition-all relative ${
                          dragActive 
                            ? 'border-indigo-600 bg-indigo-50/20 text-indigo-700' 
                            : newDocFile 
                              ? 'border-emerald-500 bg-emerald-50/10'
                              : 'border-slate-300 hover:border-slate-400 bg-slate-50/50'
                        }`}
                      >
                        <input 
                          type="file" 
                          ref={fileInputRef}
                          onChange={handleFormFileSelect}
                          className="hidden"
                          accept=".pdf"
                        />
                        
                        <div className="space-y-2">
                          <Upload className={`w-8 h-8 mx-auto ${newDocFile ? 'text-emerald-500' : 'text-slate-400'}`} />
                          
                          {newDocFile ? (
                            <div>
                              <strong className="text-xs text-slate-800 block">
                                {newDocFile.name} ({(newDocFile.size / (1024 * 1024)).toFixed(2)} MB)
                              </strong>
                              <button 
                                type="button" 
                                onClick={() => setNewDocFile(null)}
                                className="text-[10px] text-red-600 font-bold hover:underline mt-1 block mx-auto"
                              >
                                Remove file
                              </button>
                            </div>
                          ) : (
                            <div>
                              <p className="text-xs font-bold text-slate-700">
                                Drop a file or <span className="text-indigo-600 cursor-pointer hover:underline" onClick={() => fileInputRef.current?.click()}>click to upload</span>
                              </p>
                              <span className="text-[10px] text-slate-400 font-mono block mt-1">
                                PDF (up to 10MB) • Supports drag & drop
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Metadata fields */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 font-mono block mb-1.5 uppercase">
                          DOCUMENT TYPE
                        </label>
                        <select 
                          value={newDocType} 
                          onChange={(e) => setNewDocType(e.target.value)}
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        >
                          <option>Purchase Order</option>
                          <option>Design Specs Checklist</option>
                          <option>Audit Checklist Deliverables</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-400 font-mono block mb-1.5 uppercase">
                          PRIORITY
                        </label>
                        <select 
                          value={newDocPriority} 
                          onChange={(e) => setNewDocPriority(e.target.value as any)}
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        >
                          <option value="normal">Normal</option>
                          <option value="high">High</option>
                          <option value="rush">Rush</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-400 font-mono block mb-1.5 uppercase">
                          RECIPIENT DEPARTMENT
                        </label>
                        <select 
                          value={newDocDept} 
                          onChange={(e) => setNewDocDept(e.target.value as Stage)}
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        >
                          {STAGES.map((stg) => (
                            <option key={stg} value={stg}>{STAGE_LABELS[stg]}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-400 font-mono block mb-1.5 uppercase">
                          ROUTE TO
                        </label>
                        <select 
                          value={newDocRoute} 
                          onChange={(e) => setNewDocRoute(e.target.value)}
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        >
                          <option>Department Head</option>
                          <option>Manufacturing Manager</option>
                          <option>Department Staff</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-400 font-mono block mb-1.5 uppercase">
                          CLIENT NAME
                        </label>
                        <input 
                          type="text" 
                          placeholder="e.g., Davao Metal Crafts, Butuan City LGU"
                          value={newDocClient} 
                          onChange={(e) => setNewDocClient(e.target.value)}
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-400 font-mono block mb-1.5 uppercase">
                          PRODUCT SPECIFICATIONS
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., EcoCast Plaque Lot 50-A, 100x Glass Brackets"
                          value={newDocSpecs}
                          onChange={(e) => setNewDocSpecs(e.target.value)}
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      {/* Stall-detection attributes — fed to the AI risk model */}
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 font-mono block mb-1.5 uppercase">
                          PRODUCT TYPE
                        </label>
                        <select
                          value={newDocProductType}
                          onChange={(e) => setNewDocProductType(e.target.value as ProductType)}
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        >
                          {PRODUCT_TYPES.map((t) => (
                            <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-400 font-mono block mb-1.5 uppercase">
                          DELIVERY REGION
                        </label>
                        <select
                          value={newDocRegion}
                          onChange={(e) => setNewDocRegion(e.target.value as DeliveryRegion)}
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        >
                          {DELIVERY_REGIONS.map((r) => (
                            <option key={r} value={r}>{r.charAt(0).toUpperCase() + r.slice(1)}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-400 font-mono block mb-1.5 uppercase">
                          QUANTITY
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={newDocQuantity}
                          onChange={(e) => setNewDocQuantity(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-400 font-mono block mb-1.5 uppercase">
                        REMARK / NOTE
                      </label>
                      <textarea 
                        rows={3} 
                        placeholder="Short note for the recipient..."
                        value={newDocRemark} 
                        onChange={(e) => setNewDocRemark(e.target.value)}
                        className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>

                    <div className="flex items-center justify-end space-x-3.5 pt-3 border-t border-slate-100">
                      <button 
                        type="button"
                        onClick={() => {
                          alert('Draft saved locally.');
                        }}
                        className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs px-4 py-2.5 rounded-xl transition-colors cursor-pointer"
                      >
                        Save draft
                      </button>
                      
                      <button 
                        type="submit"
                        className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-5 py-2.5 rounded-xl shadow-md transition-all flex items-center space-x-2 cursor-pointer"
                      >
                        <span>Submit & route</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>

                  </form>
                </div>
              )}

              {/* SUB-VIEW: ANALYTICS */}
              {sidebarTab === 'analytics' && reports && (
                <ReportsPanel metrics={reports} />
              )}

              {/* SUB-VIEW: CENTRAL REGISTER */}
              {sidebarTab === 'register' && (
                <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 space-y-6">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display font-bold text-lg text-slate-900">Central Register</h2>
                      <p className="text-slate-500 text-xs mt-0.5">
                        Full operational history log of all manufacturing lots inside the shop floor.
                      </p>
                    </div>

                    {/* Search Bar */}
                    <div className="relative w-full md:w-80">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search client, specs, stage or priority..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 focus:outline-none focus:ring-1 focus:ring-slate-900 focus:bg-white transition-all"
                      />
                    </div>
                  </div>

                  {/* Table */}
                  {(() => {
                    const searchFilteredProducts = products.filter(p => {
                      const term = searchTerm.toLowerCase();
                      return (
                        p.clientName.toLowerCase().includes(term) ||
                        p.specs.toLowerCase().includes(term) ||
                        p.id.toLowerCase().includes(term) ||
                        p.currentStage.toLowerCase().includes(term) ||
                        p.priority.toLowerCase().includes(term)
                      );
                    });

                    if (searchFilteredProducts.length === 0) {
                      return (
                        <div className="text-center py-12 border border-dashed border-slate-200 rounded-2xl text-slate-400 text-sm">
                          No manufacturing lots found matching search query.
                        </div>
                      );
                    }

                    return (
                      <div className="overflow-x-auto border border-slate-100 rounded-xl">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-100 font-mono text-slate-400 font-semibold uppercase tracking-wider">
                              <th className="px-5 py-3">Lot ID</th>
                              <th className="px-5 py-3">Client / Product</th>
                              <th className="px-5 py-3">Current Stage</th>
                              <th className="px-5 py-3 text-center">Status</th>
                              <th className="px-5 py-3 text-center">Priority</th>
                              <th className="px-5 py-3 text-right">Target Date</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-sans text-slate-600">
                            {searchFilteredProducts.map((p) => {
                              const daysLeft = Math.ceil(
                                (new Date(p.targetDeliveryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
                              );

                              return (
                                <tr 
                                  key={p.id} 
                                  onClick={() => setSelectedProduct(p)}
                                  className="hover:bg-indigo-50/20 cursor-pointer transition-colors"
                                >
                                  <td className="px-5 py-4 font-mono font-bold text-slate-400">
                                    #{p.id}
                                  </td>
                                  <td className="px-5 py-4">
                                    <div className="font-bold text-slate-800 text-xs">{p.clientName}</div>
                                    <div className="text-[11px] text-slate-500 line-clamp-1 max-w-xs">{p.specs}</div>
                                  </td>
                                  <td className="px-5 py-4 font-mono text-[11px] font-bold text-indigo-600">
                                    {STAGE_LABELS[p.currentStage]}
                                  </td>
                                  <td className="px-5 py-4 text-center">
                                    <span className={`text-[9px] font-extrabold font-mono uppercase px-2 py-0.5 rounded ${
                                      p.currentStatus === 'delivered' ? 'bg-emerald-100 text-emerald-700' :
                                      p.currentStatus === 'rejected' ? 'bg-red-100 text-red-700' :
                                      p.currentStatus === 'pending_manager_approval' ? 'bg-purple-100 text-purple-700' :
                                      'bg-slate-100 text-slate-600'
                                    }`}>
                                      {p.currentStatus.replace('_', ' ')}
                                    </span>
                                  </td>
                                  <td className="px-5 py-4 text-center">
                                    <span className={`text-[9px] font-extrabold font-mono uppercase px-2 py-0.5 rounded ${
                                      p.priority === 'rush' ? 'bg-red-100 text-red-700' :
                                      p.priority === 'high' ? 'bg-amber-100 text-amber-700' :
                                      p.priority === 'normal' ? 'bg-sky-100 text-sky-700' :
                                      'bg-slate-100 text-slate-600'
                                    }`}>
                                      {p.priority}
                                    </span>
                                  </td>
                                  <td className="px-5 py-4 text-right font-mono text-[11px]">
                                    <div className="font-semibold text-slate-700">
                                      {new Date(p.targetDeliveryDate).toLocaleDateString()}
                                    </div>
                                    <div className={`text-[10px] font-bold ${
                                      daysLeft < 0 ? 'text-red-500' : daysLeft <= 2 ? 'text-amber-500' : 'text-slate-400'
                                    }`}>
                                      {daysLeft < 0 ? 'Overdue' : `${daysLeft} days left`}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* SUB-VIEW: STALL DETECTION (AI model monitor) */}
              {sidebarTab === 'stall' && (
                <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 space-y-6">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <Gauge className="w-5 h-5 text-indigo-600" />
                        <h2 className="font-display font-bold text-lg text-slate-900">Stall Detection</h2>
                      </div>
                      <p className="text-slate-500 text-xs mt-0.5">
                        XGBoost model scoring every in-progress order — flags the ones to prioritize
                        before their promised date slips.
                      </p>
                    </div>

                    <div className="relative w-full md:w-80">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search client, specs, stage..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 focus:outline-none focus:ring-1 focus:ring-slate-900 focus:bg-white transition-all"
                      />
                    </div>
                  </div>

                  {!stallAvailable && (
                    <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
                      <AlertOctagon className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-xs font-bold text-amber-900 block">Scoring service offline</strong>
                        <p className="text-[11px] text-amber-800 leading-relaxed mt-0.5">
                          The Python stall-detection sidecar isn't reachable. Start it with{' '}
                          <code className="font-mono bg-amber-100 px-1 rounded">uvicorn scoring_service:app --port 8000</code>{' '}
                          from the <code className="font-mono bg-amber-100 px-1 rounded">stall_detection/</code> folder.
                        </p>
                      </div>
                    </div>
                  )}

                  {(() => {
                    const scoreById: Record<string, StallScore> = {};
                    stallScores.forEach(s => { scoreById[s.productId] = s; });

                    const term = searchTerm.toLowerCase();
                    const rows = products
                      .filter(p => scoreById[p.id])
                      .filter(p =>
                        p.clientName.toLowerCase().includes(term) ||
                        p.specs.toLowerCase().includes(term) ||
                        p.id.toLowerCase().includes(term) ||
                        p.currentStage.toLowerCase().includes(term)
                      )
                      .map(p => ({ product: p, score: scoreById[p.id] }))
                      .sort((a, b) =>
                        // Highest late probability first — a clean monotonic ramp
                        // from most-likely-late down to safest.
                        b.score.late_probability - a.score.late_probability
                      );

                    const flaggedCount = stallScores.filter(s => s.flag_as_stale).length;
                    const scoredCount = stallScores.length;

                    return (
                      <>
                        {/* Summary chips */}
                        <div className="grid grid-cols-3 gap-4">
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                            <span className="text-[10px] font-mono font-bold tracking-wider text-slate-400 uppercase block">Orders scored</span>
                            <p className="font-display font-black text-2xl text-slate-900 mt-1">{scoredCount}</p>
                          </div>
                          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4">
                            <span className="text-[10px] font-mono font-bold tracking-wider text-rose-500 uppercase block">Flagged to prioritize</span>
                            <p className="font-display font-black text-2xl text-rose-600 mt-1">{flaggedCount}</p>
                          </div>
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                            <span className="text-[10px] font-mono font-bold tracking-wider text-slate-400 uppercase block">Share flagged</span>
                            <p className="font-display font-black text-2xl text-slate-900 mt-1">
                              {scoredCount ? Math.round((flaggedCount / scoredCount) * 100) : 0}%
                            </p>
                          </div>
                        </div>

                        {rows.length === 0 ? (
                          <div className="text-center py-12 border border-dashed border-slate-200 rounded-2xl text-slate-400 text-sm">
                            {stallAvailable ? 'No scored in-progress orders match this search.' : 'No scores available while the service is offline.'}
                          </div>
                        ) : (
                          <div className="overflow-x-auto border border-slate-100 rounded-xl">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-100 font-mono text-slate-400 font-semibold uppercase tracking-wider">
                                  <th className="px-4 py-3 w-8"></th>
                                  <th className="px-4 py-3">Lot / Client</th>
                                  <th className="px-4 py-3">Current stage</th>
                                  <th className="px-4 py-3 text-center">Days left</th>
                                  <th className="px-4 py-3 text-center">Pred. remaining</th>
                                  <th className="px-4 py-3 text-center">Late %</th>
                                  <th className="px-4 py-3 text-center">Model call</th>
                                  <th className="px-4 py-3">Top reason</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 font-sans text-slate-600">
                                {rows.map(({ product: p, score }) => {
                                  const daysLeft = Math.ceil(
                                    (new Date(p.targetDeliveryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
                                  );
                                  const latePct = Math.round(score.late_probability * 100);
                                  const isOpen = expandedStallId === p.id;
                                  return (
                                    <React.Fragment key={p.id}>
                                      <tr
                                        onClick={() => setExpandedStallId(isOpen ? null : p.id)}
                                        className={`cursor-pointer transition-colors ${score.flag_as_stale ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50'}`}
                                      >
                                        <td className="px-4 py-3.5 text-slate-400">
                                          {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                        </td>
                                        <td className="px-4 py-3.5">
                                          <div className="font-bold text-slate-800 text-xs">{p.clientName}</div>
                                          <div className="text-[10.5px] text-slate-400 font-mono">#{p.id} · {p.specs}</div>
                                        </td>
                                        <td className="px-4 py-3.5 font-mono text-[11px] font-bold text-indigo-600">
                                          {STAGE_SHORT_NAMES[p.currentStage]}
                                        </td>
                                        <td className={`px-4 py-3.5 text-center font-mono font-bold ${daysLeft < 0 ? 'text-rose-600' : daysLeft <= 2 ? 'text-amber-600' : 'text-slate-600'}`}>
                                          {daysLeft < 0 ? `${Math.abs(daysLeft)}d over` : `${daysLeft}d`}
                                        </td>
                                        <td className="px-4 py-3.5 text-center font-mono text-slate-700">
                                          {score.predicted_remaining_days.toFixed(1)}d
                                        </td>
                                        <td className="px-4 py-3.5 text-center">
                                          <span className={`font-mono font-bold ${latePct >= 60 ? 'text-rose-600' : latePct >= 40 ? 'text-amber-600' : 'text-emerald-600'}`}>
                                            {latePct}%
                                          </span>
                                        </td>
                                        <td className="px-4 py-3.5 text-center">
                                          {score.flag_as_stale ? (
                                            <span className="inline-flex items-center gap-1 bg-rose-100 text-rose-700 text-[9px] font-black font-mono uppercase px-2 py-0.5 rounded border border-rose-200">
                                              <Flag className="w-3 h-3" /> Prioritize
                                            </span>
                                          ) : (
                                            <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-700 text-[9px] font-black font-mono uppercase px-2 py-0.5 rounded border border-emerald-200">
                                              <CheckCircle className="w-3 h-3" /> On track
                                            </span>
                                          )}
                                        </td>
                                        <td className="px-4 py-3.5 text-[11px] text-slate-500 max-w-[180px] truncate">
                                          {score.top_reason}
                                        </td>
                                      </tr>
                                      {isOpen && (
                                        <tr className="bg-slate-50/60">
                                          <td colSpan={8} className="px-6 py-4">
                                            <div className="space-y-3">
                                              <div className="flex items-center gap-2 text-[10px] font-mono font-bold text-slate-400 uppercase tracking-widest">
                                                <span>Why the model made this call</span>
                                              </div>
                                              <ul className="space-y-1.5">
                                                {score.reasons.map((r, i) => (
                                                  <li key={i} className="text-[12px] text-slate-700 leading-relaxed">{r}</li>
                                                ))}
                                              </ul>
                                              <div className="flex flex-wrap gap-4 pt-2 border-t border-slate-200 mt-2 text-[11px] font-mono text-slate-500">
                                                <span>Predicted remaining: <strong className="text-slate-800">{score.predicted_remaining_days.toFixed(1)} days</strong></span>
                                                <span>Late probability: <strong className="text-slate-800">{latePct}%</strong></span>
                                                <span>Product: <strong className="text-slate-800">{p.productType ?? '—'}</strong></span>
                                                <span>Region: <strong className="text-slate-800">{p.deliveryRegion ?? '—'}</strong></span>
                                                <span>Qty: <strong className="text-slate-800">{p.quantity ?? '—'}</strong></span>
                                              </div>
                                              <button
                                                onClick={(e) => { e.stopPropagation(); setSelectedProduct(p); }}
                                                className="mt-1 bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] px-3.5 py-1.5 rounded-lg transition-colors"
                                              >
                                                Open order
                                              </button>
                                            </div>
                                          </td>
                                        </tr>
                                      )}
                                    </React.Fragment>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}

            </div>
          )}

        </main>

      </div>

      {/* Footer system status */}
      <footer className="bg-white border-t border-slate-200 py-6 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between text-[11px] font-mono text-slate-400 gap-4">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-slate-400" />
            <span>PAPELEMENTO DOCFLOW WORKFLOW CONTROL PANEL</span>
          </div>
          <div>
            <span>SYSTEM MONITOR SECURED • ZERO PROTOCOL EXECUTOR</span>
          </div>
        </div>
      </footer>

      {isLoggedIn && authToken && (
        <ChatbotWidget authToken={authToken} onRefreshData={fetchData} />
      )}

    </div>
  );
}
