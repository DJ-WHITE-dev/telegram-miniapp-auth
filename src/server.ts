import { buildApp } from './app.js';

const botToken = process.env.BOT_TOKEN;
const sessionSecret = process.env.SESSION_SECRET;
if (!botToken || !sessionSecret) {
  console.error('Set BOT_TOKEN and SESSION_SECRET (see .env.example).');
  process.exit(1);
}

const app = buildApp({
  botToken,
  sessionSecret,
  initDataMaxAgeSeconds: Number(process.env.INIT_DATA_MAX_AGE ?? 300),
});

app.listen({ port: Number(process.env.PORT ?? 3000), host: '0.0.0.0' }).then((address) => {
  console.log(`listening on ${address}`);
});
