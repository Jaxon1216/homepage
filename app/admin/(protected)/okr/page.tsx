import Link from "next/link";
import { mutateOkr } from "@/actions/okr";
import { ActionForm } from "@/components/admin/ActionForm";
import { CreateOkrForm } from "@/components/admin/CreateOkrForm";
import { CycleMonthFields } from "@/components/admin/OkrMonthFields";
import { formatOkrRange } from "@/components/admin/okr-months";
import { requireAdmin } from "@/lib/auth";
import { localDate, objectiveStatusLabels, progressForKeyResults } from "@/lib/cms/okr";
import { listCycles, listObjectiveSummaries } from "@/lib/services/okr";

const cycleStatusLabels = { active: "进行中", closed: "已结束", archived: "已归档" };

export default async function OkrPage() {
  const admin = await requireAdmin();
  const [goals, cycles] = await Promise.all([listObjectiveSummaries(admin.id), listCycles(admin.id)]);
  const currentMonth = localDate().slice(0, 7);

  return <div className="space-y-6">
    <header className="flex items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">我的 OKR</h1>
      <a className="admin-secondary" href="/api/admin/okr/export">导出 JSON</a>
    </header>

    <details className="admin-panel" open={goals.length === 0}>
      <summary className="w-fit cursor-pointer font-semibold">新建 OKR</summary>
      <CreateOkrForm key={goals.length} currentMonth={currentMonth} />
    </details>

    <section aria-label="目标列表" className="space-y-4">
      {goals.length === 0 && <p className="admin-muted">还没有目标。</p>}
      {goals.map(({ objective, cycle, keyResults }) => {
        const start = objective.startDate ?? cycle?.startDate;
        const end = objective.endDate ?? cycle?.endDate;
        const progress = progressForKeyResults(keyResults);
        return <article className="admin-panel space-y-3" key={objective.id}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="min-w-0 break-words text-xl font-semibold">
              <Link className="hover:underline" href={`/admin/okr/objectives/${objective.id}`}>{objective.title}</Link>
            </h2>
            <span className="admin-muted">{objectiveStatusLabels[objective.status]}</span>
          </div>
          <p className="admin-muted flex flex-wrap gap-x-4 gap-y-1">
            {start && end && <span>{formatOkrRange(start, end)}</span>}
            {cycle && <Link className="underline" href={`/admin/okr/${cycle.id}`}>{cycle.title}</Link>}
            {progress !== null && <span>完成 {Math.round(progress)}%</span>}
          </p>
          {keyResults.length ? <ul className="divide-y border-t border-[var(--card-border)]">
            {keyResults.map(kr => <li key={kr.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
              <span className="min-w-0 break-words">{kr.title}</span>
              <span className="admin-muted">
                {kr.archived ? "已归档" : kr.metricType === "boolean" ? (kr.currentValue === 1 ? "已完成" : "未完成") :
                  `${kr.currentValue} / ${kr.targetValue} ${kr.unit}`.trim()}
              </span>
            </li>)}
          </ul> : <p className="admin-muted">尚未添加关键结果</p>}
        </article>;
      })}
    </section>

    <details className="admin-panel">
      <summary className="cursor-pointer font-semibold">周期与复盘（{cycles.length}）</summary>
      <div className="mt-4 space-y-3">
        {cycles.map(cycle => <Link className="flex flex-wrap justify-between gap-2 border-b py-2" key={cycle.id}
          href={`/admin/okr/${cycle.id}`}>
          <span className="font-medium">{cycle.title}</span>
          <span className="admin-muted">{formatOkrRange(cycle.startDate, cycle.endDate)} · {cycleStatusLabels[cycle.status]}</span>
        </Link>)}
        <details>
          <summary className="w-fit cursor-pointer font-medium">创建周期</summary>
          <ActionForm action={mutateOkr.bind(null, "createCycle")} label="创建周期" className="mt-3 space-y-3" preserveInputs>
            <div key={cycles.length} className="space-y-3">
              <label>周期名称<input name="title" required /></label>
              <CycleMonthFields currentMonth={currentMonth} />
            </div>
          </ActionForm>
        </details>
      </div>
    </details>
  </div>;
}
