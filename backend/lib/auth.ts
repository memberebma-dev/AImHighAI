import { serverDb } from "./db.js";

/**
 * Verifies the caller's Supabase access token server-side and returns their
 * real userId — never trust a client-supplied userId in a request body. Every
 * route that touches tenant data must call this first.
 */
async function verify(env: Record<string, string>, authHeader: string | null) {
  const token = (authHeader || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new Error("Unauthorized: missing session token");
  const { sb } = serverDb(env);
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) throw new Error(`Unauthorized: ${error?.message || "invalid session token"}`);
  return data.user;
}

export async function requireUserId(env: Record<string, string>, authHeader: string | null): Promise<string> {
  return (await verify(env, authHeader)).id;
}

export async function requireUser(env: Record<string, string>, authHeader: string | null): Promise<{ id: string; email: string }> {
  const user = await verify(env, authHeader);
  return { id: user.id, email: user.email || "" };
}

export async function optionalUserId(env: Record<string, string>, authHeader: string | null): Promise<string | undefined> {
  if (!authHeader) return undefined;
  try {
    return (await verify(env, authHeader)).id;
  } catch {
    return undefined;
  }
}

// Affiliates/subscribers are AImHighAI's OWN business data. Placeholder owner
// gate until a real role system exists. Keep in sync with src/lib/auth.ts.
const OWNER_EMAIL = "memberebma@gmail.com";

export function isOwnerEmail(email?: string | null): boolean {
  return (email || "").toLowerCase() === OWNER_EMAIL;
}

export async function requireOwner(env: Record<string, string>, authHeader: string | null): Promise<string> {
  const user = await verify(env, authHeader);
  if (!isOwnerEmail(user.email)) {
    throw new Error("Forbidden: this data belongs to the platform owner, not your account");
  }
  return user.id;
}
