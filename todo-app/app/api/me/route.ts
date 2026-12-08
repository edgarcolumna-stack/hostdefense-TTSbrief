import { json, requireCaller } from "../../../lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const caller = await requireCaller(request);
  if (caller instanceof Response) return caller;
  if (caller.type === "bearer") {
    return json({ name: "API", kind: "bearer", simulated: false });
  }
  const { identity } = caller;
  return json({
    name: identity.name || identity.email || "Signed in",
    kind: identity.kind,
    simulated: identity.simulated,
  });
}
