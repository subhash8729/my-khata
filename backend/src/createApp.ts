import cors, { type CorsOptions } from 'cors';
import express, { type Express } from 'express';
import helmetImport from 'helmet';
import { errorHandler, HttpError, notFoundHandler } from './middleware/errorHandler.js';
import { createAuthRouter } from './routes/authRoutes.js';
import type { MailerService } from './services/mailer.js';
import type { OtpStore } from './services/otpStore.js';
import type { SupabaseAuthGateway } from './services/supabaseAdmin.js';

type CallableHelmet<T> = T extends (...args: infer A) => infer R
  ? (...args: A) => R
  : T extends { default: infer D }
  ? D
  : never;

type HelmetFactory = CallableHelmet<typeof helmetImport>;

// Helmet 8.3's package.json omits a "types" condition inside "exports" and sets top-level
// "types": "./index.d.cts". Under NodeNext, environments that resolve the CJS declaration from
// ESM type `helmetImport` as a namespace object whose callable factory is on `.default`.
function resolveHelmetFactory(mod: HelmetFactory | { default: HelmetFactory }): HelmetFactory {
  return typeof mod === 'function' ? mod : mod.default;
}

const helmet = resolveHelmetFactory(helmetImport);

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

function parseAllowedOrigins(rawCorsOrigin: string): string[] {
  return rawCorsOrigin
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);
}

function createCorsOptions(rawCorsOrigin: string): CorsOptions {
  const allowedOrigins = parseAllowedOrigins(rawCorsOrigin);
  const allowAll = allowedOrigins.includes('*');

  return {
    origin(requestOrigin, callback) {
      if (!requestOrigin || allowAll) {
        callback(null, true);
        return;
      }

      if (allowedOrigins.includes(normalizeOrigin(requestOrigin))) {
        callback(null, true);
        return;
      }

      callback(new HttpError(403, 'Origin not allowed by CORS policy.'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    optionsSuccessStatus: 204,
  };
}

export interface AppDeps {
  corsOrigin: string;
  authGateway: SupabaseAuthGateway;
  otpStore: OtpStore;
  mailer: MailerService;
  disableRateLimit?: boolean;
}

export function createApp(deps: AppDeps): Express {
  const app = express();

  // Required behind Vercel / reverse proxies so express-rate-limit reads client IP accurately
  app.set('trust proxy', 1);

  const corsMiddleware = cors(createCorsOptions(deps.corsOrigin));

  app.use(helmet());
  app.use(corsMiddleware);
  app.options('*', corsMiddleware);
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

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
