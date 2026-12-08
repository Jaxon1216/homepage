import { getAdmin } from "@/lib/auth";
import { cycleDetail, listCycles, listStandaloneObjectiveDetails } from "@/lib/services/okr";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const admin = await getAdmin();
  if (!admin) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const cycleId = new URL(request.url).searchParams.get("cycleId");
  let data;
  if (cycleId) {
    const cycle = await cycleDetail(admin.id, cycleId);
    if (!cycle) return Response.json({ error: "Not found" }, { status: 404 });
    data = { cycles: [cycle] };
  } else {
    const [groups, standaloneObjectives] = await Promise.all([
      listCycles(admin.id), listStandaloneObjectiveDetails(admin.id),
    ]);
    const cycles = await Promise.all(groups.map(group => cycleDetail(admin.id, group.id)));
    data = { cycles: cycles.filter(Boolean), standaloneObjectives };
  }

  return new Response(JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), ...data }, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="homepage-okr.json"',
      "Cache-Control": "private, no-store",
    },
  });
}
