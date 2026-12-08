import { json, requireCaller } from "../../../../lib/auth";
import { deleteTodo, parseTodoPatch, updateTodo } from "../../../../lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const caller = await requireCaller(request);
  if (caller instanceof Response) return caller;
  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  try {
    const item = await updateTodo(id, parseTodoPatch(body));
    if (!item) return json({ error: "not found" }, 404);
    return json({ item });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "invalid item" }, 400);
  }
}

export async function DELETE(request: Request, { params }: Params) {
  const caller = await requireCaller(request);
  if (caller instanceof Response) return caller;
  const { id } = await params;
  const deleted = await deleteTodo(id);
  if (!deleted) return json({ error: "not found" }, 404);
  return json({ ok: true });
}
