import React, { useCallback, useEffect, useState } from 'react';
import {
  createAccount,
  creditAccount,
  debitAccount,
  fetchAccount,
  fetchAccounts,
  fetchTransactions,
} from './api.js';

function formatCurrency(amount) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(amount ?? 0);
}

function formatDate(isoString) {
  if (!isoString) return '';
  return new Date(isoString).toLocaleString();
}

export default function App() {
  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState(null);
  const [account, setAccount] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [creditAmount, setCreditAmount] = useState('');
  const [creditDescription, setCreditDescription] = useState('');

  const [debitAmount, setDebitAmount] = useState('');
  const [debitDescription, setDebitDescription] = useState('');

  const [newAccountName, setNewAccountName] = useState('');

  const loadAccountDetails = useCallback(async (accountId) => {
    if (!accountId) return;
    const [accRes, txRes] = await Promise.all([
      fetchAccount(accountId),
      fetchTransactions(accountId),
    ]);
    setAccount(accRes.account);
    setTransactions(txRes.transactions);
  }, []);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { accounts: list } = await fetchAccounts();
      setAccounts(list);
      if (list.length > 0) {
        const firstId = list[0].id;
        setSelectedAccountId(firstId);
        await loadAccountDetails(firstId);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [loadAccountDetails]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  async function handleSelectAccount(e) {
    const id = Number(e.target.value);
    setSelectedAccountId(id);
    setError('');
    setNotice('');
    try {
      await loadAccountDetails(id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCreateAccount(e) {
    e.preventDefault();
    if (!newAccountName.trim()) {
      setError('Please enter an account name.');
      return;
    }
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const { account: created } = await createAccount(newAccountName.trim());
      const { accounts: list } = await fetchAccounts();
      setAccounts(list);
      setSelectedAccountId(created.id);
      await loadAccountDetails(created.id);
      setNewAccountName('');
      setNotice(`Created account "${created.name}".`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCredit(e) {
    e.preventDefault();
    if (!selectedAccountId) return;
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const res = await creditAccount(selectedAccountId, creditAmount, creditDescription);
      setAccount(res.account);
      await loadAccountDetails(selectedAccountId);
      setCreditAmount('');
      setCreditDescription('');
      setNotice(`Credited ${formatCurrency(res.transaction.amount)}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDebit(e) {
    e.preventDefault();
    if (!selectedAccountId) return;
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const res = await debitAccount(selectedAccountId, debitAmount, debitDescription);
      setAccount(res.account);
      await loadAccountDetails(selectedAccountId);
      setDebitAmount('');
      setDebitDescription('');
      setNotice(`Debited ${formatCurrency(res.transaction.amount)}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRefresh() {
    if (!selectedAccountId) return;
    setError('');
    setNotice('');
    try {
      await loadAccountDetails(selectedAccountId);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="container">
      <header className="header">
        <h1>Account Ledger</h1>
        <p className="subtitle">Credit, debit, check balance, and inspect transaction history.</p>
      </header>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}

      <section className="card account-bar">
        <div className="field-group">
          <label htmlFor="account-select">Account</label>
          <select
            id="account-select"
            value={selectedAccountId ?? ''}
            onChange={handleSelectAccount}
            disabled={loading || accounts.length === 0}
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} (#{acc.id})
              </option>
            ))}
          </select>
        </div>

        <form className="inline-form" onSubmit={handleCreateAccount}>
          <label htmlFor="new-account-name" className="sr-only">
            New account name
          </label>
          <input
            id="new-account-name"
            type="text"
            placeholder="New account name"
            value={newAccountName}
            onChange={(e) => setNewAccountName(e.target.value)}
            disabled={submitting}
          />
          <button type="submit" className="btn-secondary" disabled={submitting}>
            Add Account
          </button>
        </form>
      </section>

      <section className="card balance-card">
        <div>
          <span className="label">Current Balance</span>
          <div className="balance-value" data-testid="account-balance">
            {loading ? 'Loading...' : formatCurrency(account?.balance ?? 0)}
          </div>
          {account && <div className="muted">Account: {account.name}</div>}
        </div>
        <button type="button" className="btn-secondary" onClick={handleRefresh} disabled={loading}>
          Refresh
        </button>
      </section>

      <section className="actions-grid">
        <form className="card" onSubmit={handleCredit}>
          <h2>Credit Account</h2>
          <div className="field">
            <label htmlFor="credit-amount">Amount ($)</label>
            <input
              id="credit-amount"
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              value={creditAmount}
              onChange={(e) => setCreditAmount(e.target.value)}
              required
              disabled={submitting}
            />
          </div>
          <div className="field">
            <label htmlFor="credit-description">Description (optional)</label>
            <input
              id="credit-description"
              type="text"
              placeholder="e.g. Deposit"
              value={creditDescription}
              onChange={(e) => setCreditDescription(e.target.value)}
              disabled={submitting}
            />
          </div>
          <button type="submit" className="btn-primary" disabled={submitting || !account}>
            Credit
          </button>
        </form>

        <form className="card" onSubmit={handleDebit}>
          <h2>Debit Account</h2>
          <div className="field">
            <label htmlFor="debit-amount">Amount ($)</label>
            <input
              id="debit-amount"
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              value={debitAmount}
              onChange={(e) => setDebitAmount(e.target.value)}
              required
              disabled={submitting}
            />
          </div>
          <div className="field">
            <label htmlFor="debit-description">Description (optional)</label>
            <input
              id="debit-description"
              type="text"
              placeholder="e.g. Withdrawal"
              value={debitDescription}
              onChange={(e) => setDebitDescription(e.target.value)}
              disabled={submitting}
            />
          </div>
          <button type="submit" className="btn-danger" disabled={submitting || !account}>
            Debit
          </button>
        </form>
      </section>

      <section className="card">
        <h2>Transaction History</h2>
        {transactions.length === 0 ? (
          <p className="muted">No transactions recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Description</th>
                  <th className="num">Amount</th>
                  <th className="num">Balance After</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td>#{tx.id}</td>
                    <td>{formatDate(tx.createdAt)}</td>
                    <td>
                      <span className={`badge badge-${tx.type}`}>{tx.type}</span>
                    </td>
                    <td>{tx.description || '-'}</td>
                    <td className={`num amount-${tx.type}`}>
                      {tx.type === 'credit' ? '+' : '-'}
                      {formatCurrency(tx.amount)}
                    </td>
                    <td className="num">{formatCurrency(tx.balanceAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
