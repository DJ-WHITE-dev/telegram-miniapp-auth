# telegram-miniapp-auth

Server-side sign-in for Telegram Mini Apps: verify `initData`, refuse replays, issue a session token.

A Mini App receives `initData` from Telegram and sends it to your backend. Everything in it, including the user id, is just a string the client controls until the signature is checked. This service does that check and turns a valid `initData` into a short-lived session.

TypeScript, Fastify, `jose`. 19 tests.

## What is handled

| Risk | How it is handled |
|---|---|
| Forged or edited `initData` | HMAC-SHA256 signature check against the bot token, compared in constant time. Any changed or added field fails. |
| An old `initData` string that leaked | A valid signature never expires on its own, so `auth_date` must be recent (5 minutes by default). |
| The same `initData` used twice | Each signature is accepted once. A captured string cannot be replayed inside the validity window. |
| Probing which check failed | Every rejection returns the same `401` body; the reason goes only to the server log. |
| Session token tampering | HS256 with a pinned algorithm and issuer; tokens signed with another secret or already expired are rejected. |
| Oversized input | `initData` longer than 4 KB is rejected before any work is done. |

## API

`POST /auth/telegram`

```json
{ "initData": "query_id=...&user=...&auth_date=...&hash=..." }
```

```json
{ "token": "<session token>", "user": { "id": 4242, "username": "tester" } }
```

`GET /me` with `Authorization: Bearer <token>` is an example of a protected route.

## Client side

```js
const response = await fetch('/auth/telegram', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ initData: window.Telegram.WebApp.initData }),
});
const { token } = await response.json();
```

Send `initData` once, right after the app opens, and use the session token afterwards.

## Run

Node 20+.

```bash
npm install
cp .env.example .env    # set BOT_TOKEN and SESSION_SECRET
npm start
```

```bash
npm test          # 19 tests, no network and no Telegram account needed
npm run typecheck
```

## Use the verifier on its own

`src/initData.ts` depends only on `node:crypto`:

```ts
import { verifyInitData, InitDataError } from './src/initData.js';

try {
  const { user } = verifyInitData(rawInitData, process.env.BOT_TOKEN!, { maxAgeSeconds: 300 });
  console.log(user.id);
} catch (error) {
  if (error instanceof InitDataError) console.log('rejected:', error.code);
}
```

## Scaling out

Replay protection is kept in memory, which is correct for one process. For several instances implement the same `ReplayGuard` interface (`src/replay.ts`) on Redis with `SET key 1 NX EX ttl`.

## Layout

```
src/initData.ts   data-check string, signature, age and user checks
src/replay.ts     one-time use of each initData signature
src/session.ts    session tokens
src/app.ts        Fastify routes
src/server.ts     entry point
test/             19 tests
```
