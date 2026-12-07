"use client";
import { useActionState, useEffect, useRef } from "react";
import type { ReactNode } from "react";

export type AdminResult = { ok: boolean; message: string };
export function ActionForm({ action, children, label = "保存", className = "", danger = false, confirmMessage, preserveInputs = false }: {
  action: (state: AdminResult, formData: FormData) => Promise<AdminResult>;
  children?: ReactNode; label?: string; className?: string; danger?: boolean; confirmMessage?: string; preserveInputs?: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const form = formRef.current;
    if (!form || !preserveInputs) return;
    // React's action reset runs during commit. These forms remount their fields when new data arrives.
    const onReset = (event: Event) => event.preventDefault();
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [preserveInputs]);
  const [result, submit, pending] = useActionState(action, { ok: false, message: "" });
  return <form ref={formRef} action={submit}
    onSubmit={(e) => { if (confirmMessage && !window.confirm(confirmMessage)) e.preventDefault(); }} className={className}>
    {children}
    <button className={danger ? "admin-danger" : "admin-primary"} type="submit" disabled={pending}>{pending ? "处理中…" : label}</button>
    {result.message && <p role="status" className={result.ok ? "admin-muted mt-2" : "text-red-500 text-sm mt-2"}>{result.message}</p>}
  </form>;
}
