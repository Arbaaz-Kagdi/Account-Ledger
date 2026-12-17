import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_SQL = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');

function resolveDbConfig(dbPathArg) {
  const remoteUrl = process.env.TURSO_DATABASE_URL || process.env.LIBSQL_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN;

  if (!dbPathArg && remoteUrl) {
    return {
      url: remoteUrl,
      authToken,
      storageMode: 'turso',
    };
  }

  const target = dbPathArg || process.env.DB_PATH;

  if (target === ':memory:') {
    return {
      url: ':memory:',
      storageMode: 'memory',
    };
  }

  if (target && (target.startsWith('libsql://') || target.startsWith('https://') || target.startsWith('http://') || target.startsWith('file:'))) {
    return {
      url: target,
      authToken,
      storageMode: target.startsWith('file:') ? 'local-file' : 'turso',
    };
  }

  const resolvedFile =
    target ||
    (process.env.VERCEL
      ? path.join('/tmp', 'ledger.sqlite')
      : path.join(__dirname, '..', 'data', 'ledger.sqlite'));

  fs.mkdirSync(path.dirname(resolvedFile), { recursive: true });

  return {
    url: pathToFileURL(path.resolve(resolvedFile)).href,
    storageMode: process.env.VERCEL && !remoteUrl ? 'ephemeral-tmp' : 'local-file',
  };
}

/**
 * Initialize SQLite/libSQL database, apply schema.sql, and seed a default account if empty.
 * @param {string} [dbPath] - Optional path (':memory:', local file path, or libsql/https URL).
 */
export async function initDb(dbPath) {
  const config = resolveDbConfig(dbPath);
  const { createClient } =
    config.storageMode === 'turso'
      ? await import('@libsql/client/web')
      : await import('@libsql/client');
  const client = createClient({
    url: config.url,
    ...(config.authToken ? { authToken: config.authToken } : {}),
  });

  if (config.storageMode === 'local-file' || config.storageMode === 'ephemeral-tmp') {
    await client.execute('PRAGMA journal_mode = WAL;');
  }

  await client.executeMultiple(SCHEMA_SQL);

  const tx = await client.transaction('write');
  try {
    const countRes = await tx.execute('SELECT COUNT(*) AS count FROM accounts');
    const count = Number(countRes.rows[0].count);
    if (count === 0) {
      await tx.execute({
        sql: 'INSERT INTO accounts (name, balance_cents) VALUES (?, 0)',
        args: ['Main Account'],
      });
    }
    await tx.commit();
  } catch (err) {
    await tx.rollback().catch(() => {});
    throw err;
  } finally {
    tx.close();
  }

  client.storageMode = config.storageMode;
  return client;
}
