const API_BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function fetchAccounts() {
  return request('/accounts');
}

export function createAccount(name) {
  return request('/accounts', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export function fetchAccount(accountId) {
  return request(`/accounts/${accountId}`);
}

export function fetchTransactions(accountId) {
  return request(`/accounts/${accountId}/transactions`);
}

export function creditAccount(accountId, amount, description) {
  return request(`/accounts/${accountId}/credit`, {
    method: 'POST',
    body: JSON.stringify({ amount, description }),
  });
}

export function debitAccount(accountId, amount, description) {
  return request(`/accounts/${accountId}/debit`, {
    method: 'POST',
    body: JSON.stringify({ amount, description }),
  });
}
