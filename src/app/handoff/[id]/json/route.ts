import { demoHandoff, handoffJson } from "@/composition";

export const dynamic = "force-dynamic";

export function GET(_request: Request, { params }: { params: { id: string } }): Response {
  const handoff = demoHandoff(params.id, new Date().toISOString());
  if (!handoff) return new Response("Not found", { status: 404 });
  if (!handoff.result.ok) {
    return Response.json({ blocked: true, issues: handoff.result.issues }, { status: 409 });
  }
  return new Response(handoffJson(handoff.result.sheet), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="broker-handoff-${handoff.id}.json"`,
    },
  });
}
