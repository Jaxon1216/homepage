import { authConfigured, getAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function handle(request: Request) {
  if (!authConfigured()) return Response.json({ error: "Private OKR authentication unavailable" }, { status: 503 });
  return getAuth().handler(request);
}
export { handle as GET, handle as POST };
