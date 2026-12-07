import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { cycleDetail } from "@/lib/services/okr";
import { keyResultProgress, objectiveProgress, localDate } from "@/lib/cms/okr";
import { mutateOkr } from "@/actions/okr";
import { ActionForm } from "@/components/admin/ActionForm";
import { CycleMonthFields, ObjectiveMonthFields } from "@/components/admin/OkrMonthFields";
import { formatOkrRange } from "@/components/admin/okr-months";

const labels={normal:"正常",attention:"需关注",blocked:"受阻",closed:"已完成",archived:"已归档"};
const today=()=>localDate();
function Progress({value}:{value:number|null}){return <div className="space-y-1"><div className="flex justify-between gap-2 text-sm"><span className="admin-muted">完成进度</span><span className="font-semibold">{value===null?"未设置":Math.round(value)+"%"}</span></div>{value!==null&&<progress value={value} max={100} />}</div>;}
function StatusOptions(){return <>{Object.entries(labels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</>;}

export default async function OkrDetail({params}:{params:Promise<{cycleId:string}>}){
  const admin=await requireAdmin();
  const {cycleId}=await params;
  const detail=await cycleDetail(admin.id,cycleId);
  if(!detail)notFound();
  const {cycle,objectives,keyResults,checkIns,reviews}=detail;
  const cycleDates = { startDate: cycle.startDate, endDate: cycle.endDate };
  const cycleRangeKey = cycle.startDate + "/" + cycle.endDate;
  const active=cycle.status==="active";
  const progressFor=(objectiveId:string)=>objectiveProgress(keyResults.filter(k=>k.objectiveId===objectiveId&&!k.archived).map(k=>keyResultProgress(k.metricType,k.baselineValue,k.targetValue,k.currentValue)));
  const overall=objectiveProgress(objectives.filter(o=>o.status!=="archived").map(o=>progressFor(o.id)));
  return <div className="space-y-6">
    <div className="flex flex-wrap justify-between items-start gap-3">
      <div><Link href="/admin/okr" className="admin-muted">← 全部周期</Link><h1 className="text-2xl font-bold">{cycle.title}</h1><p className="admin-muted">{formatOkrRange(cycle.startDate, cycle.endDate)} · {cycle.status==="active"?"进行中":cycle.status==="closed"?"已结束":"已归档"}</p></div>
      <a className="admin-secondary" href={"/api/admin/okr/export?cycleId="+cycle.id}>导出本周期</a>
    </div>
    <section className="admin-panel space-y-3"><Progress value={overall}/><p className="admin-muted">{objectives.filter(o=>o.status!=="archived").length} 个目标 · {keyResults.filter(k=>!k.archived).length} 个关键结果 · {checkIns.length} 次进度记录</p>
      <details><summary className="cursor-pointer text-sm font-semibold">周期设置</summary><div className="mt-3 space-y-4">
        {active&&<ActionForm className="space-y-3" action={mutateOkr.bind(null,"editCycle")} label="保存周期" preserveInputs>
          <input type="hidden" name="cycleId" value={cycle.id}/><label>名称<input required name="title" defaultValue={cycle.title}/></label>
          <CycleMonthFields key={cycleRangeKey} currentMonth={cycle.startDate.slice(0, 7)} cycle={cycleDates} />
        </ActionForm>}
        <ActionForm action={mutateOkr.bind(null,"cycleStatus")} className="flex flex-wrap gap-2 items-end" label="更新状态" confirmMessage="确认变更周期状态？历史不会被删除。">
          <input type="hidden" name="cycleId" value={cycle.id}/><label>状态<select name="status" defaultValue={cycle.status}><option value="active">进行中</option><option value="closed">结束</option><option value="archived">归档</option></select></label>
        </ActionForm>
      </div></details>
    </section>
    {active&&<details className="admin-panel" open={objectives.length===0}><summary className="cursor-pointer font-semibold">+ 添加 Objective</summary>
      <ActionForm action={mutateOkr.bind(null,"objective")} label="添加目标" className="space-y-3 mt-4" preserveInputs>
        <div className="space-y-3" key={cycleRangeKey + "/" + objectives.length}>
          <input type="hidden" name="cycleId" value={cycle.id}/><label>目标<input required name="title" placeholder="明确想达到的结果"/></label><label>分类<input required name="category" placeholder="后端 / 英语 / 作品集…"/></label><label>描述<textarea name="description" rows={2}/></label>
          <ObjectiveMonthFields cycle={cycleDates} />
        </div>
      </ActionForm>
    </details>}
    {objectives.map(o=>{
      const krs=keyResults.filter(k=>k.objectiveId===o.id);
      const writable=active&&o.status!=="archived";
      const startDate = o.startDate ?? cycle.startDate;
      const endDate = o.endDate ?? cycle.endDate;
      return <article className="admin-panel space-y-4" key={o.id}>
        <div className="flex flex-wrap gap-2 justify-between"><div><p className="admin-muted">{o.category}</p><h2 className="font-bold text-xl">{o.title}</h2>{o.description&&<p className="text-sm whitespace-pre-wrap">{o.description}</p>}</div><span className="admin-muted">{labels[o.status]}</span></div>
        <p className="admin-muted">{o.startDate ? "目标时间" : "沿用周期"} · {formatOkrRange(startDate, endDate)}</p>
        <Progress value={progressFor(o.id)}/>
        {active&&<details><summary className="cursor-pointer admin-muted">编辑目标与状态</summary><ActionForm action={mutateOkr.bind(null,"objective")} className="space-y-3 mt-3" preserveInputs>
          <input type="hidden" name="cycleId" value={cycle.id}/><input type="hidden" name="objectiveId" value={o.id}/><label>目标<input name="title" required defaultValue={o.title}/></label><label>分类<input name="category" required defaultValue={o.category}/></label><label>描述<textarea name="description" defaultValue={o.description}/></label><label>状态<select name="status" defaultValue={o.status}><StatusOptions/></select></label>
          <ObjectiveMonthFields key={[cycleRangeKey, o.startDate, o.endDate].join("/")} cycle={cycleDates} startDate={o.startDate} endDate={o.endDate} />
        </ActionForm></details>}
        {writable&&<details className="border-t pt-3"><summary className="cursor-pointer text-sm font-semibold">+ 添加 KR</summary><ActionForm action={mutateOkr.bind(null,"addKr")} className="space-y-3 mt-3" label="添加 KR">
          <input type="hidden" name="objectiveId" value={o.id}/><label>关键结果<input name="title" required/></label>
          <div className="grid sm:grid-cols-2 gap-3"><label>指标类型<select name="metricType"><option value="number">数值型</option><option value="boolean">完成型（0/1）</option></select></label><label>单位<input name="unit" placeholder="例如 次、篇、小时"/></label><label>起始值<input name="baselineValue" type="number" step="any" defaultValue={0} required/></label><label>目标值<input name="targetValue" type="number" step="any" defaultValue={1} required/></label><label>截止日<input name="dueDate" type="date" min={startDate} max={endDate} defaultValue={endDate} required/></label></div>
        </ActionForm></details>}
        {krs.map(k=>{
          const value=keyResultProgress(k.metricType,k.baselineValue,k.targetValue,k.currentValue);
          const history=checkIns.filter(c=>c.keyResultId===k.id);
          return <div className="border rounded-xl p-3 space-y-3" key={k.id}>
            <div className="flex flex-wrap gap-2 justify-between"><h3 className="font-semibold">{k.title}</h3><span className="admin-muted">{k.archived?"已归档":value!==null&&value<100&&k.dueDate<today()?"逾期":"截止 "+k.dueDate}</span></div>
            <p className="admin-muted">{k.metricType==="boolean"?(k.currentValue===1?"已完成":"未完成"):`${k.currentValue} / ${k.targetValue} ${k.unit}（起点 ${k.baselineValue}）`}</p><Progress value={value}/>
            {writable&&!k.archived&&<details><summary className="cursor-pointer text-sm font-semibold">记录进度 Check-in</summary><ActionForm action={mutateOkr.bind(null,"checkIn")} label="记录" className="space-y-3 mt-3">
              <input type="hidden" name="keyResultId" value={k.id}/><label>当前结果{k.metricType==="boolean"?<select name="value" defaultValue={String(k.currentValue)}><option value="0">未完成</option><option value="1">已完成</option></select>:<input type="number" step="any" name="value" required defaultValue={k.currentValue}/>}</label><label>成果、阻塞或下一步<textarea name="note" rows={2}/></label><label>证据链接（可选）<input name="evidenceUrl" type="url"/></label>
            </ActionForm></details>}
            {writable&&<details><summary className="cursor-pointer admin-muted">编辑 KR（指标口径保持不变）</summary><ActionForm action={mutateOkr.bind(null,"editKr")} className="space-y-3 mt-3"><input type="hidden" name="keyResultId" value={k.id}/><label>名称<input name="title" required defaultValue={k.title}/></label><label>单位<input name="unit" defaultValue={k.unit}/></label><label>截止日<input name="dueDate" type="date" min={startDate} max={endDate} defaultValue={k.dueDate} required/></label><label className="!flex items-center gap-2"><input type="checkbox" name="archived" defaultChecked={k.archived}/>归档该 KR</label></ActionForm></details>}
            {history.length>0&&<details><summary className="cursor-pointer admin-muted">历史 · {history.length} 次</summary><div className="mt-2 space-y-2">{history.map(h=><div className="border-l-2 pl-3 text-sm" key={h.id}><p>{h.recordedAt.toLocaleString("zh-CN",{timeZone:"Asia/Shanghai"})} · <strong>{h.value}</strong></p><p className="whitespace-pre-wrap">{h.note}</p>{h.evidenceUrl&&<a href={h.evidenceUrl} target="_blank" rel="noopener noreferrer" className="underline">成果证据</a>}</div>)}</div></details>}
          </div>;
        })}
      </article>;
    })}
    <section className="admin-panel space-y-4"><h2 className="text-xl font-bold">复盘与周期总结</h2>
      {cycle.status!=="archived"&&<details open={reviews.length===0}><summary className="cursor-pointer font-semibold">+ 本周 / 周期复盘</summary>
        <ActionForm action={mutateOkr.bind(null,"review")} label="保存复盘" className="space-y-3 mt-3"><input type="hidden" name="cycleId" value={cycle.id}/><div className="grid sm:grid-cols-2 gap-2"><label>开始<input type="date" name="periodStart" min={cycle.startDate} max={cycle.endDate} required defaultValue={cycle.startDate}/></label><label>结束<input type="date" name="periodEnd" min={cycle.startDate} max={cycle.endDate} required defaultValue={today()<cycle.startDate?cycle.startDate:today()>cycle.endDate?cycle.endDate:today()}/></label></div><label>完成情况<textarea name="summary" required rows={3}/></label><label>偏差与阻塞<textarea name="blockers" rows={2}/></label><label>下周 1–3 个行动<textarea name="nextActions" rows={3}/></label></ActionForm>
      </details>}
      {reviews.map(r=><div className="border rounded-lg p-3 space-y-2" key={r.id}><h3 className="font-semibold">{r.periodStart} ～ {r.periodEnd}</h3><p className="whitespace-pre-wrap">{r.summary}</p>{r.blockers&&<p className="whitespace-pre-wrap text-sm">阻塞：{r.blockers}</p>}{r.nextActions&&<p className="whitespace-pre-wrap text-sm">行动：{r.nextActions}</p>}{cycle.status!=="archived"&&<details><summary className="admin-muted cursor-pointer">修订复盘</summary><ActionForm action={mutateOkr.bind(null,"review")} className="space-y-3 mt-3"><input type="hidden" name="cycleId" value={cycle.id}/><input type="hidden" name="periodStart" value={r.periodStart}/><input type="hidden" name="periodEnd" value={r.periodEnd}/><label>总结<textarea name="summary" required defaultValue={r.summary}/></label><label>阻塞<textarea name="blockers" defaultValue={r.blockers}/></label><label>行动<textarea name="nextActions" defaultValue={r.nextActions}/></label></ActionForm></details>}</div>)}
    </section>
  </div>;
}
