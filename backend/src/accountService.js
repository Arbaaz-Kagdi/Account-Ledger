export class AppError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
  }
}

/**
 * Parse a monetary amount (number or numeric string) into positive integer cents.
 * Rejects zero, negative, non-finite, or >2 decimal place values.
 * @param {number|string} rawAmount
 * @returns {number}
 */
export function parseAmountToCents(rawAmount) {
  if (rawAmount === null || rawAmount === undefined || rawAmount === '') {
    throw new AppError('Amount is required.', 400);
  }

  if (typeof rawAmount === 'boolean') {
    throw new AppError('Amount must be a valid positive number.', 400);
  }

  const str = String(rawAmount).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    throw new AppError('Amount must be a positive number with at most 2 decimal places.', 400);
  }

  const num = Number(str);
  if (!Number.isFinite(num) || num <= 0) {
    throw new AppError('Amount must be greater than zero.', 400);
  }

  const [whole, frac = ''] = str.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new AppError('Amount is out of valid range.', 400);
  }

  return cents;
}

function formatCents(cents) {
  return Number((cents / 100).toFixed(2));
}

function mapAccount(row) {
  const balanceCents = Number(row.balance_cents);
  return {
    id: Number(row.id),
    name: String(row.name),
    balanceCents,
    balance: formatCents(balanceCents),
    createdAt: String(row.created_at),
  };
}

function mapTransaction(row) {
  const amountCents = Number(row.amount_cents);
  const balanceAfterCents = Number(row.balance_after_cents);
  return {
    id: Number(row.id),
    accountId: Number(row.account_id),
    type: String(row.type),
    amountCents,
    amount: formatCents(amountCents),
    balanceAfterCents,
    balanceAfter: formatCents(balanceAfterCents),
    description: String(row.description),
    createdAt: String(row.created_at),
  };
}

function parseAccountId(rawId) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Invalid account id.', 400);
  }
  return id;
}

/**
 * Execute a callback inside a write SQLite/libSQL transaction for atomic balance updates.
 */
async function runInTransaction(db, fn) {
  const tx = await db.transaction('write');
  try {
    const result = await fn(tx);
    await tx.commit();
    return result;
  } catch (err) {
    await tx.rollback().catch(() => {});
    throw err;
  } finally {
    tx.close();
  }
}

export function createAccountService(db) {
  async function listAccounts() {
    const res = await db.execute(
      'SELECT id, name, balance_cents, created_at FROM accounts ORDER BY id ASC'
    );
    return res.rows.map(mapAccount);
  }

  async function createAccount(rawName) {
    const name = typeof rawName === 'string' ? rawName.trim() : '';
    if (!name) {
      throw new AppError('Account name is required.', 400);
    }
    if (name.length > 80) {
      throw new AppError('Account name must be 80 characters or fewer.', 400);
    }
    const res = await db.execute({
      sql: 'INSERT INTO accounts (name, balance_cents) VALUES (?, 0) RETURNING id, name, balance_cents, created_at',
      args: [name],
    });
    return mapAccount(res.rows[0]);
  }

  async function getAccount(rawId) {
    const id = parseAccountId(rawId);
    const res = await db.execute({
      sql: 'SELECT id, name, balance_cents, created_at FROM accounts WHERE id = ?',
      args: [id],
    });
    if (res.rows.length === 0) {
      throw new AppError('Account not found.', 404);
    }
    return mapAccount(res.rows[0]);
  }

  async function getTransactions(rawId) {
    const id = parseAccountId(rawId);
    const accRes = await db.execute({
      sql: 'SELECT id FROM accounts WHERE id = ?',
      args: [id],
    });
    if (accRes.rows.length === 0) {
      throw new AppError('Account not found.', 404);
    }
    const txRes = await db.execute({
      sql: `SELECT id, account_id, type, amount_cents, balance_after_cents, description, created_at
            FROM transactions
            WHERE account_id = ?
            ORDER BY id DESC`,
      args: [id],
    });
    return txRes.rows.map(mapTransaction);
  }

  async function applyTransaction(rawId, type, rawAmount, rawDescription = '') {
    const id = parseAccountId(rawId);
    const amountCents = parseAmountToCents(rawAmount);
    const description = typeof rawDescription === 'string' ? rawDescription.trim().slice(0, 200) : '';

    return runInTransaction(db, async (tx) => {
      const existingRes = await tx.execute({
        sql: 'SELECT id FROM accounts WHERE id = ?',
        args: [id],
      });
      if (existingRes.rows.length === 0) {
        throw new AppError('Account not found.', 404);
      }

      const updateRes =
        type === 'credit'
          ? await tx.execute({
              sql: 'UPDATE accounts SET balance_cents = balance_cents + ? WHERE id = ? RETURNING id, name, balance_cents, created_at',
              args: [amountCents, id],
            })
          : await tx.execute({
              sql: 'UPDATE accounts SET balance_cents = balance_cents - ? WHERE id = ? AND balance_cents >= ? RETURNING id, name, balance_cents, created_at',
              args: [amountCents, id, amountCents],
            });

      if (updateRes.rows.length === 0) {
        throw new AppError('Insufficient funds: account balance cannot be negative.', 400);
      }

      const updatedRow = updateRes.rows[0];
      const txInsertRes = await tx.execute({
        sql: `INSERT INTO transactions (account_id, type, amount_cents, balance_after_cents, description)
              VALUES (?, ?, ?, ?, ?)
              RETURNING id, account_id, type, amount_cents, balance_after_cents, description, created_at`,
        args: [id, type, amountCents, Number(updatedRow.balance_cents), description],
      });

      return {
        account: mapAccount(updatedRow),
        transaction: mapTransaction(txInsertRes.rows[0]),
      };
    });
  }

  function creditAccount(rawId, rawAmount, rawDescription = '') {
    return applyTransaction(rawId, 'credit', rawAmount, rawDescription);
  }

  function debitAccount(rawId, rawAmount, rawDescription = '') {
    return applyTransaction(rawId, 'debit', rawAmount, rawDescription);
  }

  return {
    listAccounts,
    createAccount,
    getAccount,
    getTransactions,
    creditAccount,
    debitAccount,
  };
}
