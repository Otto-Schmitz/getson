import { buildApp } from './app.js';
import { loadConfig } from './config.js';

/**
 * Process entrypoint: load config, build the app, start listening, and handle
 * graceful shutdown on SIGINT/SIGTERM.
 */
async function main(): Promise<void> {
  const config = loadConfig();
  const app = await buildApp(config);

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'shutting down');
    await app.close();
    process.exit(0);
  };

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      void shutdown(signal);
    });
  }

  try {
    // 0.0.0.0 so the API is reachable from containers/other hosts in dev.
    await app.listen({ port: config.PORT, host: '0.0.0.0' });
  } catch (err) {
    app.log.error(err, 'failed to start server');
    process.exit(1);
  }
}

void main();
