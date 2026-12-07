import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { listCycles } from "@/lib/services/okr";
import { localDate } from "@/lib/cms/okr";
import { mutateOkr } from "@/actions/okr";
import { ActionForm } from "@/components/admin/ActionForm";
import { CycleMonthFields } from "@/components/admin/OkrMonthFields";
import { formatOkrRange } from "@/components/admin/okr-months";

const statusLabels={active:"进行中",closed:"已结束",archived:"已归档"};
export default async function OkrPage(){
  const admin=await requireAdmin();
  const cycles=await listCycles(admin.id);
  const currentMonth=localDate().slice(0, 7);
  return <div className="space-y-5">
    <div className="flex flex-wrap gap-3 justify-between items-center"><div><h1 className="text-2xl font-bold">我的 OKR</h1><p className="admin-muted">设定可验证目标，持续对齐与复盘。</p></div><a className="admin-secondary" href="/api/admin/okr/export">导出 JSON</a></div>
    <details className="admin-panel" open={cycles.length===0}><summary className="font-semibold cursor-pointer">+ 创建周期</summary>
      <ActionForm action={mutateOkr.bind(null,"createCycle")} label="创建周期" className="space-y-3 mt-4" preserveInputs>
        <div className="space-y-3" key={cycles.length}>
          <label>周期名称<input required name="title" placeholder="例如：寒假学习计划" /></label>
          <CycleMonthFields currentMonth={currentMonth} />
        </div>
      </ActionForm>
    </details>
    <div className="grid sm:grid-cols-2 gap-3">
      {cycles.map(c=><Link href={"/admin/okr/"+c.id} className="admin-panel space-y-2" key={c.id}><div className="flex justify-between gap-2"><h2 className="font-semibold">{c.title}</h2><span className="admin-muted">{statusLabels[c.status]}</span></div><p className="admin-muted">{formatOkrRange(c.startDate, c.endDate)}</p></Link>)}
    </div>
  </div>;
}
