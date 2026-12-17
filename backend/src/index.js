import express from 'express';
import { initDb } from './db.js';
import { createApp } from './app.js';

const rootApp = express();
let innerAppPromise = null;

function getInnerApp() {
  if (!innerAppPromise) {
    innerAppPromise = initDb()
      .then((db) => createApp(db))
      .catch((err) => {
        innerAppPromise = null;
        throw err;
      });
  }
  return innerAppPromise;
}

rootApp.use(async (req, res, next) => {
  try {
    const app = await getInnerApp();
    return app(req, res, next);
  } catch (err) {
    return next(err);
  }
});

export default rootApp;
