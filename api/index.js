import { initDb } from '../backend/src/db.js';
import { createApp } from '../backend/src/app.js';

let appPromise = null;

function getApp() {
  if (!appPromise) {
    appPromise = initDb()
      .then((db) => createApp(db))
      .catch((err) => {
        appPromise = null;
        throw err;
      });
  }
  return appPromise;
}

export default async function handler(req, res) {
  const app = await getApp();
  return app(req, res);
}
