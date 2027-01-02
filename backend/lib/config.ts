// Public origin of the app and backend (Vercel function under /api on the app domain).
// Used to build hosted-content URLs, email footers, and Stripe redirect URLs.
// PUBLIC_APP_URL can override; Vercel sets VERCEL_PROJECT_PRODUCTION_URL itself.
export const DEFAULT_PUBLIC_APP_URL = "https://www.aimhighai.io";

function normalizeOrigin(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function getPublicAppUrl(env?: Record<string, string | undefined>): string {
  const explicit = env?.PUBLIC_APP_URL ?? process.env.PUBLIC_APP_URL;
  if (explicit && explicit.trim()) {
    return normalizeOrigin(explicit);
  }
  const prod = env?.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (prod && prod.trim()) {
    return normalizeOrigin(prod);
  }
  return DEFAULT_PUBLIC_APP_URL;
}

export function getBackendUrl(env?: Record<string, string | undefined>): string {
  return `${getPublicAppUrl(env)}/api`;
}

export const PUBLIC_APP_URL = getPublicAppUrl();
export const BACKEND_URL = getBackendUrl();
