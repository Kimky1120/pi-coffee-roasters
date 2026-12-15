import { createHmac } from "node:crypto";

/** Raised when the lookup-limit key is missing; callers must refuse the request (fail closed). */
export class ClientKeyConfigError extends Error {
  constructor() {
    super("ORDER_LOOKUP_HASH_SECRET is not configured");
    this.name = "ClientKeyConfigError";
  }
}

const MIN_SECRET_LENGTH = 32;

export function getLookupHashSecret() {
  const secret = process.env.ORDER_LOOKUP_HASH_SECRET?.trim() ?? "";
  if (secret.length < MIN_SECRET_LENGTH) throw new ClientKeyConfigError();
  return secret;
}

/**
 * Keyed pseudonym of the client IP for guest lookup / cancel rate limits.
 * Without the server secret the value cannot be reversed by trying all IPs.
 */
export function hashClientIp(ip: string, secret: string) {
  return createHmac("sha256", secret).update(`pi-order-lookup:v2:${ip}`).digest("hex");
}
