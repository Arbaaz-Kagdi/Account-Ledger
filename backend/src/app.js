import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { AppError, createAccountService } from './accountService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIST = path.resolve(__dirname, '../../frontend/dist');

export function createApp(db) {
  const app = express();
  const service = createAccountService(db);

  app.use(cors());
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      storage: db.storageMode || 'unknown',
    });
  });

  app.get('/api/accounts', async (_req, res) => {
    const accounts = await service.listAccounts();
    res.json({ accounts });
  });

  app.post('/api/accounts', async (req, res) => {
    const account = await service.createAccount(req.body?.name);
    res.status(201).json({ account });
  });

  app.get('/api/accounts/:id', async (req, res) => {
    const account = await service.getAccount(req.params.id);
    res.json({ account });
  });

  app.get('/api/accounts/:id/transactions', async (req, res) => {
    const transactions = await service.getTransactions(req.params.id);
    res.json({ transactions });
  });

  app.post('/api/accounts/:id/credit', async (req, res) => {
    const { amount, description } = req.body ?? {};
    const result = await service.creditAccount(req.params.id, amount, description);
    res.status(201).json(result);
  });

  app.post('/api/accounts/:id/debit', async (req, res) => {
    const { amount, description } = req.body ?? {};
    const result = await service.debitAccount(req.params.id, amount, description);
    res.status(201).json(result);
  });

  if (!process.env.VERCEL && fs.existsSync(FRONTEND_DIST)) {
    app.use(express.static(FRONTEND_DIST));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    if (err instanceof AppError) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    console.error('Unexpected error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
