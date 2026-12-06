import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createNodemailerService } from './services/mailer.js';
import { createSupabaseOtpStore } from './services/otpStore.js';
import { createSupabaseAdminClient, createSupabaseAuthGateway } from './services/supabaseAdmin.js';

const env = loadEnv();
const supabaseAdmin = createSupabaseAdminClient(env);
const authGateway = createSupabaseAuthGateway(supabaseAdmin, env);
const otpStore = createSupabaseOtpStore(supabaseAdmin, env.otpSecret);
const mailer = createNodemailerService(env);

const app = createApp({
    corsOrigin: env.corsOrigin,
    authGateway,
    otpStore,
    mailer,
});

// Export for Vercel
export default app;

// Start server only for local development
if (process.env.VERCEL !== '1') {
    app.listen(env.port, () => {
        console.log(
            `My Khata auth server listening on http://localhost:${env.port}`
        );
    });
}
