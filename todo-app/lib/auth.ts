import { timingSafeEqual } from "node:crypto";
import { requireIdentity } from "../cursor/identity";
import type { VerifiedIdentity } from "../cursor/identity";

export type Caller =
  | { type: "identity"; identity: VerifiedIdentity }
  | { type: "bearer" };

const JSON_HEADERS = { "cache-control": "private, no-store" };

function bearerMatches(request: Request): boolean {
  const expected = process.env.TODOS_API_TOKEN;
  if (!expected) return false;
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;
  const got = header.slice("Bearer ".length);
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function csrfOk(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD") return true;
  if (bearerMatches(request)) return true;
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return true;
  if (!site) {
    const origin = request.headers.get("origin");
    return Boolean(origin && origin !== "null");
  }
  return false;
}

export async function requireCaller(request: Request): Promise<Caller | Response> {
  if (!csrfOk(request)) {
    return Response.json({ error: "forbidden" }, { status: 403, headers: JSON_HEADERS });
  }
  if (bearerMatches(request)) return { type: "bearer" };
  const identity = await requireIdentity(request);
  if (identity instanceof Response) {
    identity.headers.set("cache-control", "private, no-store");
    return identity;
  }
  return { type: "identity", identity };
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: JSON_HEADERS });
}
