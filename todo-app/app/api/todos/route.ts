import { json, requireCaller } from "../../../lib/auth";
import { createTodo, listState, parseTodoInput } from "../../../lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const caller = await requireCaller(request);
  if (caller instanceof Response) return caller;
  const state = await listState();
  return json({
    meta: state.meta,
    items: state.todos,
  });
}

export async function POST(request: Request) {
  const caller = await requireCaller(request);
  if (caller instanceof Response) return caller;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  try {
    const todo = await createTodo(parseTodoInput(body));
    return json({ item: todo }, 201);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "invalid item" }, 400);
  }
}
