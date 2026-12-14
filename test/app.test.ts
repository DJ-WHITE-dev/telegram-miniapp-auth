import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { MemoryReplayGuard } from '../src/replay.js';
import { issueSession } from '../src/session.js';
import { BOT_TOKEN, SESSION_SECRET, makeInitData } from './helpers.js';

const app = () => buildApp({ botToken: BOT_TOKEN, sessionSecret: SESSION_SECRET });
const signIn = (instance: ReturnType<typeof buildApp>, initData: unknown) =>
  instance.inject({ method: 'POST', url: '/auth/telegram', payload: { initData } });

describe('POST /auth/telegram', () => {
  it('exchanges valid initData for a session that opens a protected route', async () => {
    const instance = app();
    const response = await signIn(instance, makeInitData());
    expect(response.statusCode).toBe(200);
    const { token, user } = response.json();
    expect(user).toEqual({ id: 4242, username: 'tester' });

    const me = await instance.inject({ method: 'GET', url: '/me', headers: { authorization: `Bearer ${token}` } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual({ userId: 4242, username: 'tester' });
  });

  it('refuses the same initData a second time', async () => {
    const instance = app();
    const initData = makeInitData();
    expect((await signIn(instance, initData)).statusCode).toBe(200);
    expect((await signIn(instance, initData)).statusCode).toBe(401);
  });

  it('lets the same user sign in again with fresh initData', async () => {
    const instance = app();
    const t = Math.floor(Date.now() / 1000);
    expect((await signIn(instance, makeInitData({}, { authDate: t - 2 }))).statusCode).toBe(200);
    expect((await signIn(instance, makeInitData({}, { authDate: t - 1 }))).statusCode).toBe(200);
  });

  it('answers 401 with the same body for every kind of bad initData', async () => {
    const instance = app();
    const forged = await signIn(instance, makeInitData({}, { botToken: '999:other-bot' }));
    const expired = await signIn(instance, makeInitData({}, { authDate: 1 }));
    expect(forged.statusCode).toBe(401);
    expect(expired.statusCode).toBe(401);
    expect(forged.json()).toEqual(expired.json());
  });

  it('answers 400 when initData is missing or not a string', async () => {
    const instance = app();
    expect((await signIn(instance, undefined)).statusCode).toBe(400);
    expect((await signIn(instance, { nested: true })).statusCode).toBe(400);
  });
});

describe('GET /me', () => {
  it('rejects a missing token, a garbage token and a token signed with another secret', async () => {
    const instance = app();
    const get = (authorization?: string) =>
      instance.inject({ method: 'GET', url: '/me', headers: authorization ? { authorization } : {} });
    expect((await get()).statusCode).toBe(401);
    expect((await get('Bearer not-a-token')).statusCode).toBe(401);
    const foreign = await issueSession({ userId: 1 }, 'another-secret-another-secret-0123456789');
    expect((await get(`Bearer ${foreign}`)).statusCode).toBe(401);
  });

  it('rejects an expired session', async () => {
    const instance = app();
    const expired = await issueSession({ userId: 4242 }, SESSION_SECRET, -10);
    const response = await instance.inject({ method: 'GET', url: '/me', headers: { authorization: `Bearer ${expired}` } });
    expect(response.statusCode).toBe(401);
  });
});

describe('MemoryReplayGuard', () => {
  it('claims a key once until it expires, then forgets it', async () => {
    let t = 0;
    const guard = new MemoryReplayGuard(() => t);
    expect(await guard.claim('k', 10)).toBe(true);
    expect(await guard.claim('k', 10)).toBe(false);
    t = 10_001;
    expect(await guard.claim('k', 10)).toBe(true);
    expect(guard.size).toBe(1);
  });
});
