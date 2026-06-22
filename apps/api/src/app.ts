import Fastify, { type FastifyInstance } from 'fastify';
import type { AppConfig } from './config.js';
import { isProduction } from './config.js';
import { healthRoutes } from './routes/health.js';

/**
 * Build the Fastify instance with logging and routes wired up, but do NOT
 * start listening — that's the caller's job (server.ts). Keeping construction
 * separate makes the app testable via `app.inject()` later.
 */
export async function buildApp(config: AppConfig): Promise<FastifyInstance> {
  const app = Fastify({
    // pino is Fastify-native (CLAUDE.md §5.6). Pretty-print in dev only.
    logger: {
      level: config.LOG_LEVEL,
      transport: isProduction(config)
        ? undefined
        : {
            target: 'pino-pretty',
            options: { translateTime: 'HH:MM:ss Z', ignore: 'pid,hostname' },
          },
      // Defense-in-depth: never let secrets/tokens reach the logs (CLAUDE.md §10).
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'res.headers["set-cookie"]',
          '*.password',
          '*.token',
          '*.client_secret',
        ],
        censor: '[REDACTED]',
      },
    },
    // Don't trust proxy headers by default; revisit when a gateway sits in front.
    trustProxy: false,
  });

  await app.register(healthRoutes);

  return app;
}
