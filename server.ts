/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  loadFromDisk,
  getProducts,
  getProductById,
  getHistoryLogs,
  getAlerts,
  evaluateAlerts,
  createProduct,
  getPerformanceMetrics,
  performAtomicAction,
  seedDatabase,
  buildSnapshots
} from './src/server_db';
import { Stage, Role, PriorityLevel, STAGES } from './src/types';
import { generateChatReply } from './src/chat_service';

// Create uploads directory on server startup
const uploadsDir = path.join(process.cwd(), 'public', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});
const upload = multer({ storage });

async function startServer() {
  // Load database
  loadFromDisk();

  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Static serving for uploaded documents
  app.use('/uploads', express.static(uploadsDir));

  // --- JWT Simulation Middleware ---
  // Decodes a base64 simulation token representing role-based credentials.
  interface AuthRequest extends Request {
    user?: {
      username: string;
      role: Role;
      department?: Stage;
    };
  }

  const authMiddleware = (req: AuthRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      // In prototype mode, allow fallback via query parameter or headers for easier frontend testing
      const queryToken = req.query.token as string;
      if (queryToken) {
        try {
          const decoded = JSON.parse(Buffer.from(queryToken, 'base64').toString('utf8'));
          req.user = decoded;
          return next();
        } catch (e) {
          // Fallback to anonymous
        }
      }
      return next();
    }

    const token = authHeader.split(' ')[1];
    try {
      const decoded = JSON.parse(Buffer.from(token, 'base64').toString('utf8'));
      req.user = decoded;
      next();
    } catch (error) {
      return res.status(401).json({ error: 'Invalid authentication token.' });
    }
  };

  app.use(authMiddleware as express.RequestHandler);

  // Helper guard for Role authorization
  const requireRoles = (roles: Role[]) => {
    return (req: AuthRequest, res: Response, next: NextFunction) => {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      if (!roles.includes(req.user.role)) {
        return res.status(403).json({ error: `Permission denied. Requires one of roles: ${roles.join(', ')}` });
      }
      next();
    };
  };

  // --- Background AI Watchdog (Every 15s) ---
  setInterval(() => {
    console.log('[AI Watchdog] Running routine pipeline evaluation...');
    evaluateAlerts();
  }, 15000);

  // --- API Endpoints ---

  // Auth Simulation login
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { username, role, department } = req.body;
    if (!username || !role) {
      return res.status(400).json({ error: 'Username and Role are required.' });
    }

    const tokenPayload = { username, role, department, exp: Date.now() + 24 * 60 * 60 * 1000 };
    const token = Buffer.from(JSON.stringify(tokenPayload)).toString('base64');

    res.json({
      token,
      user: { username, role, department }
    });
  });

  // Seed Reset
  app.post('/api/admin/reset-seed', (req: Request, res: Response) => {
    seedDatabase();
    res.json({ message: 'Database reset to seed state successfully!', products: getProducts() });
  });

  // GET all products (filterable by role department queue)
  app.get('/api/products', (req: AuthRequest, res: Response) => {
    evaluateAlerts();
    let result = getProducts();

    // If Department Staff or Department Head, filter by their department queue automatically
    // unless manager or sales which sees everything
    if (req.user) {
      if ((req.user.role === 'Department Staff' || req.user.role === 'Department Head') && req.user.department) {
        result = result.filter(p => p.currentStage === req.user?.department);
      }
    }

    res.json(result);
  });

  // GET product by ID
  app.get('/api/products/:id', (req: Request, res: Response) => {
    const product = getProductById(req.params.id);
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    res.json(product);
  });

  // POST Create Product (Sales only)
  app.post('/api/products', requireRoles(['Sales', 'Manufacturing Manager']), (req: AuthRequest, res: Response) => {
    const { clientName, specs, customizationNotes, targetDeliveryDate, priority,
            productType, deliveryRegion, quantity, promisedDays } = req.body;

    if (!clientName || !specs) {
      return res.status(400).json({ error: 'Client name and specifications are required.' });
    }

    const user = req.user || { username: 'Sales Rep', role: 'Sales' as Role };
    const newProduct = createProduct(
      {
        clientName,
        specs,
        customizationNotes,
        targetDeliveryDate,
        priority,
        productType,
        deliveryRegion,
        quantity: quantity != null ? Number(quantity) : undefined,
        promisedDays: promisedDays != null ? Number(promisedDays) : undefined
      },
      user.role,
      user.username
    );

    res.status(211).json(newProduct);
  });

  // PATCH Set Priority (Sales only)
  app.patch('/api/products/:id/priority', requireRoles(['Sales', 'Manufacturing Manager']), (req: AuthRequest, res: Response) => {
    const { priority } = req.body;
    if (!priority) {
      return res.status(400).json({ error: 'Priority is required.' });
    }

    const user = req.user || { username: 'Sales Rep', role: 'Sales' as Role };
    try {
      const product = performAtomicAction(
        req.params.id,
        (prod) => {
          prod.priority = priority as PriorityLevel;
          return prod;
        },
        'PRIORITY_CHANGE',
        'SALES',
        user.role,
        user.username,
        `Updated product priority level to: ${priority.toUpperCase()}`
      );
      res.json(product);
    } catch (e: any) {
      res.status(404).json({ error: e.message });
    }
  });

  // POST Upload checklists document (Staff uploads files)
  app.post(
    '/api/products/:id/documents/upload',
    upload.single('file'),
    (req: AuthRequest, res: Response) => {
      const productId = req.params.id;
      const { documentName } = req.body;

      if (!documentName) {
        return res.status(400).json({ error: 'documentName is required.' });
      }

      if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded.' });
      }

      const user = req.user || { username: 'Staff User', role: 'Department Staff' as Role, department: 'PDDAF' as Stage };

      try {
        const product = performAtomicAction(
          productId,
          (prod) => {
            const currentStage = prod.currentStage;
            const checklist = prod.documents[currentStage];
            const item = checklist.find(i => i.name === documentName);
            if (!item) {
              throw new Error(`Checklist item "${documentName}" not found in stage ${currentStage}.`);
            }

            item.uploaded = true;
            item.fileName = req.file?.originalname;
            // Link static route
            item.fileUrl = `/uploads/${req.file?.filename}`;
            item.uploadedAt = new Date().toISOString();
            item.uploadedByRole = user.role;
            item.uploadedByUserName = user.username;

            return prod;
          },
          'DOCUMENT_UPLOAD',
          getProductById(productId)?.currentStage || 'SALES',
          user.role,
          user.username,
          `Uploaded checklist document: ${documentName}`
        );

        res.json(product);
      } catch (e: any) {
        res.status(400).json({ error: e.message });
      }
    }
  );

  // POST Staff Start Work
  app.post('/api/products/:id/work/start', requireRoles(['Department Staff', 'Sales']), (req: AuthRequest, res: Response) => {
    const user = req.user || { username: 'Staff User', role: 'Department Staff' as Role };
    try {
      const product = performAtomicAction(
        req.params.id,
        (prod) => {
          if (user.role === 'Sales' && prod.currentStage !== 'SALES') {
            throw new Error('Sales Representative can only start work for SALES stage.');
          }
          if (prod.currentStatus !== 'queued' && prod.currentStatus !== 'rejected') {
            throw new Error(`Cannot start work when status is ${prod.currentStatus}`);
          }
          prod.currentStatus = 'in-progress';
          prod.stageTimestamps[prod.currentStage].workStartedAt = new Date().toISOString();
          return prod;
        },
        'WORK_START',
        getProductById(req.params.id)?.currentStage || 'SALES',
        user.role,
        user.username,
        `Started department manufacturing operations.`
      );
      res.json(product);
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // POST Staff Complete Work (Sends to Head Review)
  app.post('/api/products/:id/work/complete', requireRoles(['Department Staff', 'Sales']), (req: AuthRequest, res: Response) => {
    const user = req.user || { username: 'Staff User', role: 'Department Staff' as Role };
    try {
      const product = performAtomicAction(
        req.params.id,
        (prod) => {
          if (user.role === 'Sales' && prod.currentStage !== 'SALES') {
            throw new Error('Sales Representative can only complete work for SALES stage.');
          }
          const checklist = prod.documents[prod.currentStage];
          const incomplete = checklist.filter(item => item.required && !item.uploaded);
          if (incomplete.length > 0) {
            throw new Error(`Cannot complete work. Unsubmitted required checklists: ${incomplete.map(i => i.name).join(', ')}`);
          }

          if (prod.currentStage === 'SALES') {
            prod.currentStatus = 'pending_manager_approval';
            prod.stageTimestamps[prod.currentStage].headCheckedAt = new Date().toISOString(); // acts as endorsement
          } else {
            prod.currentStatus = 'pending_head_review';
          }
          prod.stageTimestamps[prod.currentStage].workCompletedAt = new Date().toISOString();
          return prod;
        },
        'WORK_COMPLETE',
        getProductById(req.params.id)?.currentStage || 'SALES',
        user.role,
        user.username,
        getProductById(req.params.id)?.currentStage === 'SALES'
          ? `Completed sales details. Submitted order directly to Manager approval.`
          : `Completed fabrication work. Checklist requirements verified.`
      );
      res.json(product);
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // POST Department Head Action (Submit to Manager or Send back to Staff)
  app.post('/api/products/:id/head/submit', requireRoles(['Department Head']), (req: AuthRequest, res: Response) => {
    const { action, rejectionReason } = req.body; // 'submit' or 'reject'
    const user = req.user || { username: 'Head User', role: 'Department Head' as Role };

    try {
      if (action === 'submit') {
        const product = performAtomicAction(
          req.params.id,
          (prod) => {
            // Re-verify checklists
            const checklist = prod.documents[prod.currentStage];
            const incomplete = checklist.filter(item => item.required && !item.uploaded);
            if (incomplete.length > 0) {
              throw new Error(`Incomplete required checklists: ${incomplete.map(i => i.name).join(', ')}`);
            }

            prod.currentStatus = 'pending_manager_approval';
            prod.stageTimestamps[prod.currentStage].headCheckedAt = new Date().toISOString();
            return prod;
          },
          'HEAD_SUBMIT',
          getProductById(req.params.id)?.currentStage || 'SALES',
          user.role,
          user.username,
          `Department Head verified checklists and submitted request to Manufacturing Manager.`
        );
        res.json(product);
      } else if (action === 'reject') {
        const reason = rejectionReason || 'Documents checklist review failed.';
        const product = performAtomicAction(
          req.params.id,
          (prod) => {
            prod.currentStatus = 'rejected';
            prod.stageTimestamps[prod.currentStage].rejectedAt = new Date().toISOString();
            prod.stageTimestamps[prod.currentStage].rejectionReason = reason;
            return prod;
          },
          'HEAD_REJECT',
          getProductById(req.params.id)?.currentStage || 'SALES',
          user.role,
          user.username,
          `Department Head rejected work back to staff. Reason: ${reason}`
        );
        res.json(product);
      } else {
        res.status(400).json({ error: 'Action must be either "submit" or "reject"' });
      }
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // POST Manager Approve (Advances Stage)
  app.post('/api/products/:id/manager/approve', requireRoles(['Manufacturing Manager']), (req: AuthRequest, res: Response) => {
    const user = req.user || { username: 'Manager', role: 'Manufacturing Manager' as Role };

    try {
      const product = performAtomicAction(
        req.params.id,
        (prod) => {
          if (prod.currentStatus !== 'pending_manager_approval') {
            throw new Error(`Product is not waiting for manager approval (status: ${prod.currentStatus})`);
          }

          const currentStageIndex = STAGES.indexOf(prod.currentStage);
          const isLastStage = currentStageIndex === STAGES.length - 1;

          prod.stageTimestamps[prod.currentStage].managerApprovedAt = new Date().toISOString();

          if (isLastStage) {
            prod.currentStatus = 'delivered';
            prod.deliveredAt = new Date().toISOString();
          } else {
            const nextStage = STAGES[currentStageIndex + 1];
            prod.currentStage = nextStage;
            prod.currentStatus = 'queued';
            prod.stageTimestamps[nextStage] = {
              enteredAt: new Date().toISOString()
            };
          }

          return prod;
        },
        'MANAGER_APPROVE',
        getProductById(req.params.id)?.currentStage || 'SALES',
        user.role,
        user.username,
        getProductById(req.params.id)?.currentStage === 'PACKING' 
          ? `Manufacturing Manager approved final packing. Product dispatched for delivery.`
          : `Manufacturing Manager approved work. Advanced order to stage: ${STAGES[STAGES.indexOf(getProductById(req.params.id)!.currentStage) + 1]}`
      );
      res.json(product);
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // POST Manager Reject (Returns to Department Staff Queue)
  app.post('/api/products/:id/manager/reject', requireRoles(['Manufacturing Manager']), (req: AuthRequest, res: Response) => {
    const { rejectionReason } = req.body;
    if (!rejectionReason) {
      return res.status(400).json({ error: 'Rejection reason is mandatory.' });
    }

    const user = req.user || { username: 'Manager', role: 'Manufacturing Manager' as Role };

    try {
      const product = performAtomicAction(
        req.params.id,
        (prod) => {
          if (prod.currentStatus !== 'pending_manager_approval') {
            throw new Error(`Product is not waiting for manager approval (status: ${prod.currentStatus})`);
          }

          prod.currentStatus = 'rejected';
          prod.stageTimestamps[prod.currentStage].rejectedAt = new Date().toISOString();
          prod.stageTimestamps[prod.currentStage].rejectionReason = rejectionReason;
          return prod;
        },
        'MANAGER_REJECT',
        getProductById(req.params.id)?.currentStage || 'SALES',
        user.role,
        user.username,
        `Manufacturing Manager rejected work. Returned to staff. Reason: ${rejectionReason}`
      );
      res.json(product);
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // GET Alerts
  app.get('/api/alerts', (req: Request, res: Response) => {
    evaluateAlerts();
    res.json(getAlerts());
  });

  // POST Manual AI evaluation trigger
  app.post('/api/alerts/evaluate', (req: Request, res: Response) => {
    evaluateAlerts();
    res.json(getAlerts());
  });

  // GET Product History Log
  app.get('/api/products/:id/history', (req: Request, res: Response) => {
    res.json(getHistoryLogs(req.params.id));
  });

  // GET Unified All History Logs
  app.get('/api/history', (req: Request, res: Response) => {
    res.json(getHistoryLogs());
  });

  // GET Reports / Performance summary
  app.get('/api/reports', (req: Request, res: Response) => {
    evaluateAlerts();
    res.json(getPerformanceMetrics());
  });

  // POST AI Chat — Operations Co-Pilot (server-side Gemini + live pipeline snapshot)
  app.post('/api/chat', async (req: AuthRequest, res: Response) => {
    const { messages } = req.body as { messages?: Array<{ role: string; content: string }> };

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'messages array is required.' });
    }

    const sanitized = messages
      .filter(m => m && typeof m.content === 'string' && m.content.trim())
      .map(m => ({
        role: (m.role === 'model' ? 'model' : 'user') as 'user' | 'model',
        content: m.content.trim(),
      }));

    if (sanitized.length === 0) {
      return res.status(400).json({ error: 'At least one valid message is required.' });
    }

    try {
      const reply = await generateChatReply(
        sanitized,
        req.user?.role,
        req.user?.department
      );
      res.json({
        message: {
          role: 'model',
          content: reply,
        },
      });
    } catch (err) {
      console.error('[Chat] Gemini error:', (err as Error).message);
      res.status(503).json({
        error: 'AI assistant is temporarily unavailable. Check GEMINI_API_KEY and try again.',
      });
    }
  });

  // GET Stall-detection scores — proxies in-progress orders to the Python
  // XGBoost scoring sidecar and merges the predictions back per product.
  // Fails soft: if the sidecar is unreachable, returns an empty result set with
  // `available: false` so the UI can show a graceful "service offline" state.
  const STALL_SERVICE_URL = process.env.STALL_SERVICE_URL || 'http://localhost:8000';
  app.get('/api/stall/scores', async (req: Request, res: Response) => {
    const snapshots = buildSnapshots(getProducts());
    if (snapshots.length === 0) {
      return res.json({ available: true, scores: [] });
    }
    try {
      const upstream = await fetch(`${STALL_SERVICE_URL}/score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orders: snapshots }),
        signal: AbortSignal.timeout(8000),
      });
      if (!upstream.ok) {
        console.error(`[Stall] scoring service returned ${upstream.status}`);
        return res.json({ available: false, scores: [] });
      }
      const data = await upstream.json() as { results: any[] };
      const scores = (data.results || []).map((r) => ({
        productId: r.order_id,
        predicted_remaining_days: r.predicted_remaining_days,
        late_probability: r.late_probability,
        flag_as_stale: r.flag_as_stale,
        top_reason: r.top_reason,
        reasons: r.reasons,
      }));
      res.json({ available: true, scores });
    } catch (err) {
      console.error('[Stall] scoring service unreachable:', (err as Error).message);
      res.json({ available: false, scores: [] });
    }
  });

  // --- Vite integration for SPA ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
