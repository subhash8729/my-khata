import type { NextFunction, Request, Response } from 'express';

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface ExpressErrorLike {
  status?: number;
  statusCode?: number;
  type?: string;
  message?: string;
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: 'Route not found.' });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }

  const errObj = (typeof err === 'object' && err !== null ? err : {}) as ExpressErrorLike;

  if (errObj.type === 'entity.too.large' || errObj.status === 413 || errObj.statusCode === 413) {
    res.status(413).json({ error: 'Request payload is too large.' });
    return;
  }

  if (errObj.type === 'entity.parse.failed' || (err instanceof SyntaxError && errObj.status === 400)) {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }

  const message =
    err instanceof Error && err.message
      ? err.message
      : 'An unexpected server error occurred.';

  // Never log request bodies, passwords, or OTPs
  console.error('[my-khata-backend] Error:', message);
  res.status(500).json({ error: message });
}
