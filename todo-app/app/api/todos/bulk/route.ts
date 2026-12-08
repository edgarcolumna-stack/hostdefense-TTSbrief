import { json, requireCaller } from "../../../../lib/auth";
import { createMany, parseTodoInput } from "../../../../lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const caller = await requireCaller(request);
  if (caller instanceof Response) return caller;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const items = Array.isArray(body)
    ? body
    : body && typeof body === "object" && Array.isArray((body as { items?: unknown }).items)
      ? (body as { items: unknown[] }).items
      : null;
  if (!items) return json({ error: "expected { items: [...] }" }, 400);
  if (items.length > 100) return json({ error: "at most 100 items" }, 400);
  try {
    const created = await createMany(items.map(parseTodoInput));
    return json({ items: created }, 201);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "invalid items" }, 400);
  }
}
