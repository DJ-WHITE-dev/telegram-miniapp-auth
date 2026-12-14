import Fastify, { type FastifyInstance } from 'fastify';
import { InitDataError, verifyInitData } from './initData.js';
import { MemoryReplayGuard, type ReplayGuard } from './replay.js';
import { issueSession, readSession } from './session.js';

export interface AppConfig {
  botToken: string;
  sessionSecret: string;
  initDataMaxAgeSeconds?: number;
  sessionTtlSeconds?: number;
  replayGuard?: ReplayGuard;
  now?: () => Date;
}

export function buildApp(config: AppConfig): FastifyInstance {
  const app = Fastify({ logger: false, bodyLimit: 16 * 1024 });
  const maxAge = config.initDataMaxAgeSeconds ?? 300;
  const guard = config.replayGuard ?? new MemoryReplayGuard();

  /** Exchanges initData for a session token. Each initData string works once. */
  app.post<{ Body: { initData?: unknown } }>('/auth/telegram', async (request, reply) => {
    const raw = request.body?.initData;
    if (typeof raw !== 'string') return reply.code(400).send({ error: 'initData is required' });

    let verified;
    try {
      verified = verifyInitData(raw, config.botToken, { maxAgeSeconds: maxAge, now: config.now });
    } catch (error) {
      if (error instanceof InitDataError) {
        // One answer for every failure: the caller learns nothing about which check failed.
        request.log.warn({ code: error.code }, 'initData rejected');
        return reply.code(401).send({ error: 'invalid initData' });
      }
      throw error;
    }

    const first = await guard.claim(`initdata:${verified.hash}`, maxAge + 60);
    if (!first) return reply.code(401).send({ error: 'invalid initData' });

    const token = await issueSession(
      { userId: verified.user.id, username: verified.user.username },
      config.sessionSecret,
      config.sessionTtlSeconds,
    );
    return { token, user: { id: verified.user.id, username: verified.user.username ?? null } };
  });

  /** Example of a protected route. */
  app.get('/me', async (request, reply) => {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    try {
      const session = await readSession(token, config.sessionSecret);
      return { userId: session.userId, username: session.username ?? null };
    } catch {
      return reply.code(401).send({ error: 'unauthorized' });
    }
  });

  return app;
}
