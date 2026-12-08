import type { Express } from 'express';
import { loadEnv } from './config/env.js';
import { createApp } from './createApp.js';
import { createNodemailerService } from './services/mailer.js';
import { createSupabaseOtpStore } from './services/otpStore.js';
import { createSupabaseAdminClient, createSupabaseAuthGateway } from './services/supabaseAdmin.js';

const env = loadEnv();
const supabaseAdmin = createSupabaseAdminClient(env);
const authGateway = createSupabaseAuthGateway(supabaseAdmin, env);
const otpStore = createSupabaseOtpStore(supabaseAdmin, env.otpSecret);
const mailer = createNodemailerService(env);

const app: Express = createApp({
  corsOrigin: env.corsOrigin,
  authGateway,
  otpStore,
  mailer,
});

export default app;
