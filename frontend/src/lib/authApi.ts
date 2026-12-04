function getApiBaseUrl(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL ?? '').trim();
  return raw.replace(/\/+$/, '');
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: 'POST' | 'GET';
    body?: Record<string, unknown>;
    accessToken?: string;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('You appear to be offline. Connect to the internet and try again.');
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (options.accessToken) {
      headers.Authorization = `Bearer ${options.accessToken}`;
    }

    const res = await fetch(`${getApiBaseUrl()}${path}`, {
      method: options.method ?? 'POST',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const msg =
        typeof data.error === 'string' && data.error.trim()
          ? data.error
          : `Request failed (${res.status})`;
      const err = new Error(msg) as Error & { status?: number; retryAfterSeconds?: number };
      err.status = res.status;
      if (typeof data.retryAfterSeconds === 'number') {
        err.retryAfterSeconds = data.retryAfterSeconds;
      }
      throw err;
    }

    return data as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Server request timed out. Please try again.');
    }
    if (err instanceof TypeError) {
      throw new Error('Cannot reach authentication server. Check your connection.');
    }
    throw err;
  } finally {
    window.clearTimeout(timeout);
  }
}

export const authApi = {
  signup(payload: { accountName: string; email: string; password: string }) {
    return apiRequest<{
      message: string;
      email: string;
      expiresAt: string;
      cooldownSeconds: number;
    }>('/api/auth/signup', { body: payload });
  },

  verifySignupOtp(payload: { email: string; otp: string }) {
    return apiRequest<{ verified: boolean; message: string }>('/api/auth/signup/verify-otp', {
      body: payload,
    });
  },

  resendSignupOtp(payload: { email: string }) {
    return apiRequest<{ message: string; expiresAt: string; cooldownSeconds: number }>(
      '/api/auth/signup/resend-otp',
      { body: payload }
    );
  },

  forgotPassword(payload: { email: string }) {
    return apiRequest<{ message: string; cooldownSeconds: number }>('/api/auth/password/forgot', {
      body: payload,
    });
  },

  verifyForgotOtp(payload: { email: string; otp: string }) {
    return apiRequest<{ verified: boolean; resetToken: string; expiresAt: string }>(
      '/api/auth/password/verify-otp',
      { body: payload }
    );
  },

  resetPassword(payload: {
    email: string;
    newPassword: string;
    otp?: string;
    resetToken?: string;
  }) {
    return apiRequest<{ reset: boolean; message: string }>('/api/auth/password/reset', {
      body: payload,
    });
  },

  requestChangePasswordOtp(accessToken: string) {
    return apiRequest<{ message: string; expiresAt: string; cooldownSeconds: number }>(
      '/api/auth/password/change/request-otp',
      { accessToken }
    );
  },

  verifyChangePasswordOtp(accessToken: string, otp: string) {
    return apiRequest<{ verified: boolean; changeToken: string; expiresAt: string }>(
      '/api/auth/password/change/verify-otp',
      { accessToken, body: { otp } }
    );
  },

  changePassword(
    accessToken: string,
    payload: { currentPassword: string; newPassword: string; otp?: string; changeToken?: string }
  ) {
    return apiRequest<{ changed: boolean; sessionsRevoked: boolean; message: string }>(
      '/api/auth/password/change',
      { accessToken, body: payload }
    );
  },
};
