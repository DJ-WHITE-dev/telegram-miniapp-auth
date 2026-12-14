import { SignJWT, jwtVerify } from 'jose';

export interface Session {
  userId: number;
  username?: string;
}

const ISSUER = 'telegram-miniapp-auth';

function key(secret: string): Uint8Array {
  if (secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
  return new TextEncoder().encode(secret);
}

/** Issues a short-lived session token. The Telegram user id goes into `sub`. */
export async function issueSession(session: Session, secret: string, ttlSeconds = 3600): Promise<string> {
  return new SignJWT({ username: session.username })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(session.userId))
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(key(secret));
}

/** Verifies a session token. The algorithm is pinned, so a token signed with `none` or another algorithm is rejected. */
export async function readSession(token: string, secret: string): Promise<Session> {
  const { payload } = await jwtVerify(token, key(secret), { algorithms: ['HS256'], issuer: ISSUER });
  const userId = Number(payload.sub);
  if (!Number.isSafeInteger(userId)) throw new Error('invalid subject');
  return { userId, username: typeof payload.username === 'string' ? payload.username : undefined };
}
