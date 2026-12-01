import { parseServerEnv } from './config/env.js';
import { buildApp } from './app.js';

async function start(): Promise<void> {
  const env = parseServerEnv(process.env);
  const app = await buildApp(env);
  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    const deadline = setTimeout(() => process.exit(1), 10_000);
    deadline.unref();
    try {
      await app.close();
    } catch {
      process.exitCode = 1;
    } finally {
      clearTimeout(deadline);
    }
  };
  process.once('SIGINT', () => {
    void shutdown();
  });
  process.once('SIGTERM', () => {
    void shutdown();
  });
  try {
    await app.listen({ host: env.API_HOST, port: env.API_PORT });
  } catch {
    app.log.fatal({ event: 'startup_failed' }, 'API could not start');
    await shutdown();
    process.exitCode = 1;
  }
}

void start().catch(() => {
  // Startup failures can contain secret configuration; do not serialize the exception.
  process.stderr.write('API startup failed. Check server configuration.\n');
  process.exitCode = 1;
});
