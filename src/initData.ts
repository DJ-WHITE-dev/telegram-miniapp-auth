import { createHmac, timingSafeEqual } from 'node:crypto';

/** The user object Telegram puts into initData. Only the fields this service relies on are typed. */
export interface TelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
}

export interface VerifiedInitData {
  user: TelegramUser;
  authDate: Date;
  /** The signature Telegram attached. Used as a one-time key for replay protection. */
  hash: string;
  queryId?: string;
  startParam?: string;
}

export type InitDataErrorCode =
  | 'malformed'
  | 'missing_hash'
  | 'bad_signature'
  | 'missing_auth_date'
  | 'expired'
  | 'from_the_future'
  | 'missing_user';

export class InitDataError extends Error {
  constructor(public readonly code: InitDataErrorCode) {
    super(code);
    this.name = 'InitDataError';
  }
}

export interface VerifyOptions {
  /** Reject initData older than this many seconds. Default: 300. */
  maxAgeSeconds?: number;
  /** Allowed clock difference between Telegram and this server, in seconds. Default: 30. */
  clockSkewSeconds?: number;
  /** Injectable clock for tests. */
  now?: () => Date;
}

/**
 * The string Telegram signs: every field except `hash`, as `key=value`,
 * sorted by key and joined with a line feed.
 */
export function dataCheckString(params: URLSearchParams): string {
  return [...params.entries()]
    .filter(([key]) => key !== 'hash')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
}

/** HMAC-SHA256 of the data-check string, keyed with HMAC-SHA256("WebAppData", botToken). */
export function signInitData(params: URLSearchParams, botToken: string): string {
  const secretKey = createHmac('sha256', 'WebAppData').update(botToken).digest();
  return createHmac('sha256', secretKey).update(dataCheckString(params)).digest('hex');
}

/**
 * Verifies the raw `initData` string a Mini App receives from Telegram.
 *
 * Nothing inside initData is trusted before the signature matches. The comparison is
 * constant-time, and the data must be recent: a valid signature never expires on its own,
 * so without the age check a leaked initData string would work forever.
 */
export function verifyInitData(raw: string, botToken: string, options: VerifyOptions = {}): VerifiedInitData {
  const maxAge = options.maxAgeSeconds ?? 300;
  const skew = options.clockSkewSeconds ?? 30;
  const now = (options.now ?? (() => new Date()))();

  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 4096) throw new InitDataError('malformed');
  const params = new URLSearchParams(raw);

  const hash = params.get('hash');
  if (!hash) throw new InitDataError('missing_hash');
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new InitDataError('bad_signature');

  const expected = Buffer.from(signInitData(params, botToken), 'hex');
  if (!timingSafeEqual(expected, Buffer.from(hash, 'hex'))) throw new InitDataError('bad_signature');

  const authDateSeconds = Number(params.get('auth_date'));
  if (!Number.isInteger(authDateSeconds) || authDateSeconds <= 0) throw new InitDataError('missing_auth_date');
  const ageSeconds = Math.floor(now.getTime() / 1000) - authDateSeconds;
  if (ageSeconds > maxAge) throw new InitDataError('expired');
  if (ageSeconds < -skew) throw new InitDataError('from_the_future');

  let user: TelegramUser;
  try {
    user = JSON.parse(params.get('user') ?? '');
  } catch {
    throw new InitDataError('missing_user');
  }
  if (!user || !Number.isSafeInteger(user.id)) throw new InitDataError('missing_user');

  return {
    user,
    authDate: new Date(authDateSeconds * 1000),
    hash,
    queryId: params.get('query_id') ?? undefined,
    startParam: params.get('start_param') ?? undefined,
  };
}
