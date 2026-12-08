import { loadEnv } from './config/env.js';
import app from './index.js';

const env = loadEnv();

app.listen(env.port, () => {
  console.log(`My Khata auth server listening on http://localhost:${env.port}`);
});
