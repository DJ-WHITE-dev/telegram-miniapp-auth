import { signInitData } from '../src/initData.js';

export const BOT_TOKEN = 'TEST_BOT_TOKEN_for_unit_tests_only';
export const SESSION_SECRET = 'unit-test-session-secret-0123456789abcdef';

/** Builds an initData string the way Telegram would, signed with the given bot token. */
export function makeInitData(
  fields: Record<string, string> = {},
  options: { botToken?: string; authDate?: number; user?: object | null } = {},
): string {
  const params = new URLSearchParams();
  const user = options.user === undefined ? { id: 4242, first_name: 'Test', username: 'tester' } : options.user;
  if (user !== null) params.set('user', JSON.stringify(user));
  params.set('auth_date', String(options.authDate ?? Math.floor(Date.now() / 1000)));
  params.set('query_id', 'AAF-test-query');
  for (const [key, value] of Object.entries(fields)) params.set(key, value);
  params.set('hash', signInitData(params, options.botToken ?? BOT_TOKEN));
  return params.toString();
}
