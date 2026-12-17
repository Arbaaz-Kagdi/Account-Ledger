import { initDb } from './db.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT) || 3001;

const db = await initDb();
const app = createApp(db);

app.listen(PORT, () => {
  console.log(`Ledger backend listening on http://localhost:${PORT}`);
  console.log(`SQLite storage mode: ${db.storageMode}`);
});
