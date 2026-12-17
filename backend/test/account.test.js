import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { initDb } from '../src/db.js';
import { createAccountService, parseAmountToCents } from '../src/accountService.js';
import { createApp } from '../src/app.js';

describe('Account Service & SQLite Constraints', () => {
  let db;
  let service;

  beforeEach(async () => {
    db = await initDb(':memory:');
    service = createAccountService(db);
  });

  afterEach(() => {
    db.close();
  });

  it('seeds a default account with zero balance and empty transaction history', async () => {
    const accounts = await service.listAccounts();
    assert.equal(accounts.length, 1);
    assert.equal(accounts[0].name, 'Main Account');
    assert.equal(accounts[0].balance, 0);
    assert.equal(accounts[0].balanceCents, 0);

    const history = await service.getTransactions(accounts[0].id);
    assert.deepEqual(history, []);
  });

  it('credits and debits an account accurately in cents', async () => {
    const creditRes = await service.creditAccount(1, '100.50', 'Initial deposit');
    assert.equal(creditRes.account.balance, 100.5);
    assert.equal(creditRes.account.balanceCents, 10050);
    assert.equal(creditRes.transaction.type, 'credit');
    assert.equal(creditRes.transaction.amount, 100.5);
    assert.equal(creditRes.transaction.balanceAfter, 100.5);

    const debitRes = await service.debitAccount(1, '25.25', 'Coffee & lunch');
    assert.equal(debitRes.account.balance, 75.25);
    assert.equal(debitRes.account.balanceCents, 7525);
    assert.equal(debitRes.transaction.type, 'debit');
    assert.equal(debitRes.transaction.amount, 25.25);
    assert.equal(debitRes.transaction.balanceAfter, 75.25);

    const history = await service.getTransactions(1);
    assert.equal(history.length, 2);
    assert.equal(history[0].type, 'debit');
    assert.equal(history[1].type, 'credit');
  });

  it('prevents debiting more than the available balance', async () => {
    await service.creditAccount(1, 50, 'Deposit');

    await assert.rejects(
      () => service.debitAccount(1, 50.01, 'Overdraft attempt'),
      (err) => err.statusCode === 400 && /insufficient funds/i.test(err.message)
    );

    const account = await service.getAccount(1);
    assert.equal(account.balance, 50);

    const history = await service.getTransactions(1);
    assert.equal(history.length, 1);
  });

  it('enforces non-negative balance at the SQLite schema level', async () => {
    await assert.rejects(
      () => db.execute('UPDATE accounts SET balance_cents = -1 WHERE id = 1'),
      /CHECK constraint failed/i
    );
  });

  it('rejects invalid monetary amounts', () => {
    for (const bad of [0, -10, 'abc', '10.123', '', null, undefined]) {
      assert.throws(() => parseAmountToCents(bad));
    }
  });
});

describe('Express API Endpoints', () => {
  let db;
  let server;
  let baseUrl;

  beforeEach(async () => {
    db = await initDb(':memory:');
    const app = createApp(db);
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });

  it('supports crediting, debiting, reading balance, and viewing transaction history', async () => {
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.status, 'ok');
    assert.equal(health.storage, 'memory');

    const balance0 = await fetch(`${baseUrl}/api/accounts/1`).then((r) => r.json());
    assert.equal(balance0.account.balance, 0);

    const creditRes = await fetch(`${baseUrl}/api/accounts/1/credit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 200, description: 'Paycheck' }),
    });
    assert.equal(creditRes.status, 201);
    const creditBody = await creditRes.json();
    assert.equal(creditBody.account.balance, 200);

    const debitRes = await fetch(`${baseUrl}/api/accounts/1/debit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 75.5, description: 'Groceries' }),
    });
    assert.equal(debitRes.status, 201);
    const debitBody = await debitRes.json();
    assert.equal(debitBody.account.balance, 124.5);

    const overdraftRes = await fetch(`${baseUrl}/api/accounts/1/debit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 125, description: 'Too much' }),
    });
    assert.equal(overdraftRes.status, 400);
    const overdraftBody = await overdraftRes.json();
    assert.match(overdraftBody.error, /insufficient funds/i);

    const balanceAfter = await fetch(`${baseUrl}/api/accounts/1`).then((r) => r.json());
    assert.equal(balanceAfter.account.balance, 124.5);

    const historyBody = await fetch(`${baseUrl}/api/accounts/1/transactions`).then((r) => r.json());
    assert.equal(historyBody.transactions.length, 2);
    assert.equal(historyBody.transactions[0].description, 'Groceries');
    assert.equal(historyBody.transactions[1].description, 'Paycheck');
  });

  it('allows creating a new account and rejects negative/zero amounts', async () => {
    const createRes = await fetch(`${baseUrl}/api/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Savings' }),
    });
    assert.equal(createRes.status, 201);
    const { account } = await createRes.json();
    assert.equal(account.name, 'Savings');
    assert.equal(account.balance, 0);

    const badCredit = await fetch(`${baseUrl}/api/accounts/${account.id}/credit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: -5 }),
    });
    assert.equal(badCredit.status, 400);
  });
});

describe('Vercel Express Service Entrypoint', () => {
  it('handles HTTP requests via backend/src/index.js without calling app.listen()', async () => {
    const prevDbPath = process.env.DB_PATH;
    process.env.DB_PATH = ':memory:';
    const { default: app } = await import('../src/index.js');

    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
      assert.equal(health.status, 'ok');

      const creditRes = await fetch(`${baseUrl}/api/accounts/1/credit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 50, description: 'Vercel test' }),
      });
      assert.equal(creditRes.status, 201);
      const body = await creditRes.json();
      assert.equal(body.account.balance, 50);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      if (prevDbPath === undefined) {
        delete process.env.DB_PATH;
      } else {
        process.env.DB_PATH = prevDbPath;
      }
    }
  });
});
