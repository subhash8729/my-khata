import { createApp } from '../dist/app.js';
import { loadEnv } from '../dist/config/env.js';
import { createNodemailerService } from '../dist/services/mailer.js';
import { createSupabaseOtpStore } from '../dist/services/otpStore.js';
import {
  createSupabaseAdminClient,
  createSupabaseAuthGateway,
} from '../dist/services/supabaseAdmin.js';

const env = loadEnv();

const supabaseAdmin = createSupabaseAdminClient(env);

const app = createApp({
  corsOrigin: env.corsOrigin,
  authGateway: createSupabaseAuthGateway(supabaseAdmin, env),
  otpStore: createSupabaseOtpStore(supabaseAdmin, env.otpSecret),
  mailer: createNodemailerService(env),
});

export default app;