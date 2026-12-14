import { describe, expect, it } from 'vitest';
import { InitDataError, dataCheckString, verifyInitData } from '../src/initData.js';
import { BOT_TOKEN, makeInitData } from './helpers.js';

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    if (error instanceof InitDataError) return error.code;
    throw error;
  }
  return 'accepted';
};

describe('verifyInitData', () => {
  it('accepts data signed with the bot token and returns the user', () => {
    const result = verifyInitData(makeInitData({ start_param: 'promo' }), BOT_TOKEN);
    expect(result.user.id).toBe(4242);
    expect(result.user.username).toBe('tester');
    expect(result.startParam).toBe('promo');
    expect(result.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('builds the data-check string from sorted fields without the hash', () => {
    const params = new URLSearchParams('b=2&hash=ignored&a=1&c=3');
    expect(dataCheckString(params)).toBe('a=1\nb=2\nc=3');
  });

  it('rejects data signed with another bot token', () => {
    expect(code(() => verifyInitData(makeInitData({}, { botToken: '999:other-bot' }), BOT_TOKEN))).toBe('bad_signature');
  });

  it('rejects data when any field was changed after signing', () => {
    const params = new URLSearchParams(makeInitData());
    params.set('user', JSON.stringify({ id: 1, first_name: 'Admin' }));
    expect(code(() => verifyInitData(params.toString(), BOT_TOKEN))).toBe('bad_signature');
  });

  it('rejects data when a field was added after signing', () => {
    expect(code(() => verifyInitData(makeInitData() + '&is_admin=1', BOT_TOKEN))).toBe('bad_signature');
  });

  it('rejects a missing or malformed hash', () => {
    const params = new URLSearchParams(makeInitData());
    params.delete('hash');
    expect(code(() => verifyInitData(params.toString(), BOT_TOKEN))).toBe('missing_hash');
    params.set('hash', 'zz');
    expect(code(() => verifyInitData(params.toString(), BOT_TOKEN))).toBe('bad_signature');
  });

  it('rejects data older than the allowed age even with a valid signature', () => {
    const old = Math.floor(Date.now() / 1000) - 3600;
    expect(code(() => verifyInitData(makeInitData({}, { authDate: old }), BOT_TOKEN, { maxAgeSeconds: 300 }))).toBe('expired');
  });

  it('accepts data just inside the allowed age', () => {
    const now = new Date('2026-01-01T00:05:00Z');
    const authDate = Math.floor(now.getTime() / 1000) - 299;
    expect(code(() => verifyInitData(makeInitData({}, { authDate }), BOT_TOKEN, { maxAgeSeconds: 300, now: () => now }))).toBe('accepted');
  });

  it('rejects data dated in the future beyond the clock skew', () => {
    const future = Math.floor(Date.now() / 1000) + 600;
    expect(code(() => verifyInitData(makeInitData({}, { authDate: future }), BOT_TOKEN))).toBe('from_the_future');
  });

  it('rejects signed data without a user', () => {
    expect(code(() => verifyInitData(makeInitData({}, { user: null }), BOT_TOKEN))).toBe('missing_user');
  });

  it('rejects empty and oversized input before doing any work', () => {
    expect(code(() => verifyInitData('', BOT_TOKEN))).toBe('malformed');
    expect(code(() => verifyInitData('a='.padEnd(5000, 'x'), BOT_TOKEN))).toBe('malformed');
  });
});
