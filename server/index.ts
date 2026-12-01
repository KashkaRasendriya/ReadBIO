import 'dotenv/config';
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 3001;
const hasDevFlag = process.argv.includes('--dev');
const hasProdFlag = process.argv.includes('--production');
const isProd =
  hasProdFlag ||
  process.env.NODE_ENV === 'production' ||
  (!hasDevFlag && process.env.NODE_ENV !== 'development');

const { app } = createApp({
  config: {
    nodeEnv: isProd ? 'production' : 'development',
  },
  serveStatic: isProd,
});

app.listen(port, () => {
  console.log(
    `[portfolio-server] Listening on http://localhost:${port} (${isProd ? 'production' : 'development'})`
  );
});
