"use client";
import { useActionState } from "react";
import type { ReactNode } from "react";

export type AdminResult = { ok: boolean; message: string };
export function ActionForm({ action, children, label = "保存", className = "", danger = false, confirmMessage }: {
  action: (state: AdminResult, formData: FormData) => Promise<AdminResult>;
  children?: ReactNode; label?: string; className?: string; danger?: boolean; confirmMessage?: string;
}) {
  const [result, submit, pending] = useActionState(action, { ok: false, message: "" });
  return <form action={submit} onSubmit={(e) => { if (confirmMessage && !window.confirm(confirmMessage)) e.preventDefault(); }} className={className}>
    {children}
    <button className={danger ? "admin-danger" : "admin-primary"} type="submit" disabled={pending}>{pending ? "处理中…" : label}</button>
    {result.message && <p role="status" className={result.ok ? "admin-muted mt-2" : "text-red-500 text-sm mt-2"}>{result.message}</p>}
  </form>;
}
