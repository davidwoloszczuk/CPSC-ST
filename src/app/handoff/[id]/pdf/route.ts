import { demoHandoff, renderHandoffPdf } from "@/composition";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: { id: string } },
): Promise<Response> {
  const handoff = demoHandoff(params.id, new Date().toISOString());
  if (!handoff) return new Response("Not found", { status: 404 });
  if (!handoff.result.ok) {
    return Response.json({ blocked: true, issues: handoff.result.issues }, { status: 409 });
  }
  const bytes = await renderHandoffPdf(handoff.result.sheet);
  return new Response(bytes, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="broker-handoff-${handoff.id}.pdf"`,
    },
  });
}
