import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { createAuthRouter } from './routes/authRoutes.js';
import type { MailerService } from './services/mailer.js';
import type { OtpStore } from './services/otpStore.js';
import type { SupabaseAuthGateway } from './services/supabaseAdmin.js';

export interface AppDeps {
  corsOrigin: string;
  authGateway: SupabaseAuthGateway;
  otpStore: OtpStore;
  mailer: MailerService;
  disableRateLimit?: boolean;
}

export function createApp(deps: AppDeps): express.Express {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: deps.corsOrigin
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      methods: ['GET', 'POST'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'my-khata-auth' });
  });

  app.use(
    '/api/auth',
    createAuthRouter({
      authGateway: deps.authGateway,
      otpStore: deps.otpStore,
      mailer: deps.mailer,
      disableRateLimit: deps.disableRateLimit,
    })
  );

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'An unexpected server error occurred.';
    // Never log request bodies, passwords, or OTPs
    console.error('[my-khata-backend] Error:', message);
    res.status(500).json({ error: message });
  });

  return app;
}
