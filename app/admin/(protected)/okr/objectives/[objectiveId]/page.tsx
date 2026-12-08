import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { objectiveDetail } from "@/lib/services/okr";
import { OkrObjectivePanel } from "@/components/admin/OkrObjectivePanel";

export default async function ObjectivePage({ params }: { params: Promise<{ objectiveId: string }> }) {
  const admin = await requireAdmin();
  const { objectiveId } = await params;
  const detail = await objectiveDetail(admin.id, objectiveId);
  if (!detail) notFound();
  return <div className="space-y-4">
    <Link href="/admin/okr" className="admin-muted">← 我的 OKR</Link>
    <OkrObjectivePanel {...detail} focused />
  </div>;
}
