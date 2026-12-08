"use client";

import { useRef, useState } from "react";
import { mutateOkr } from "@/actions/okr";
import { monthEndDate } from "@/lib/cms/months.mjs";
import { ActionForm, type AdminResult } from "./ActionForm";
import { MonthInputs } from "./OkrMonthFields";
import { KeyResultFields } from "./KeyResultFields";
import { serializeInitialKeyResults } from "./okr-form-data";

export function CreateOkrForm({ currentMonth }: { currentMonth: string }) {
  const requestId = useRef<string | null>(null);
  const nextRow = useRef(0);
  const [rows, setRows] = useState<number[]>([]);
  const [months, setMonths] = useState({ start: currentMonth, end: currentMonth });

  async function createOkr(state: AdminResult, fields: FormData) {
    const data = new FormData();
    for (const field of ["title", "category", "description", "startMonth", "endMonth"]) {
      data.set(field, String(fields.get(field) ?? ""));
    }
    requestId.current ??= crypto.randomUUID();
    data.set("requestId", requestId.current);
    data.set("keyResults", serializeInitialKeyResults(fields));
    try {
      return await mutateOkr("createOkr", state, data);
    } catch {
      return { ok: false, message: "未收到保存结果，请先用原内容重试。确认创建后可以在目标详情里编辑。" };
    }
  }

  return <ActionForm action={createOkr} label="创建 OKR" className="space-y-4 mt-4" preserveInputs>
    <label>目标（O）<input name="title" required maxLength={200} placeholder="想实现什么目标？" /></label>
    <MonthInputs initialStart={currentMonth} initialEnd={currentMonth}
      onRangeChange={(start, end) => setMonths({ start, end })} />
    <label>分类（可选）<input name="category" maxLength={80} placeholder="例如：学习" /></label>
    <label>描述（可选）<textarea name="description" maxLength={5000} rows={2} /></label>
    <div className="space-y-3 border-t pt-4">
      <h3 className="font-semibold">关键结果（KR）</h3>
      {rows.map((id, index) => <fieldset key={id} className="min-w-0 space-y-3 rounded-xl border px-3 pb-3">
        <legend className="px-1 text-sm font-semibold">KR {index + 1}</legend>
        <input type="hidden" name="krRow" value={id} />
        <KeyResultFields prefix={`kr.${id}.`} startDate={months.start ? months.start + "-01" : undefined}
          endDate={/^\d{4}-(0[1-9]|1[0-2])$/.test(months.end) ? monthEndDate(months.end) : undefined} inheritDeadline />
        <button type="button" className="admin-secondary" aria-label={`移除 KR ${index + 1}`}
          onClick={() => setRows(previous => previous.filter(row => row !== id))}>移除</button>
      </fieldset>)}
      <button type="button" className="admin-secondary" onClick={() => {
        const id = nextRow.current++;
        setRows(previous => [...previous, id]);
      }}>+ 添加关键结果</button>
    </div>
  </ActionForm>;
}
