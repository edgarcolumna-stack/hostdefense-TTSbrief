import { json, requireCaller } from "../../../lib/auth";
import { carryOver } from "../../../lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const caller = await requireCaller(request);
  if (caller instanceof Response) return caller;
  const state = await carryOver();
  return json({ meta: state.meta, items: state.todos });
}
