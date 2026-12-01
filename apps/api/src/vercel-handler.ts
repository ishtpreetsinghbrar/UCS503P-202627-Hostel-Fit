import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildApp } from './app.js';
import { parseServerEnv } from './config/env.js';

async function initialize() {
  const app = await buildApp(parseServerEnv(process.env));
  await app.ready();
  return app;
}

let appPromise: ReturnType<typeof initialize> | undefined;

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  appPromise ??= initialize().catch((error) => {
    appPromise = undefined;
    throw error;
  });

  const app = await appPromise;
  app.server.emit('request', req, res);
}
