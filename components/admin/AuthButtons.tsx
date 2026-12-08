"use client";

import { createAuthClient } from "better-auth/react";
import { useState } from "react";
const auth = createAuthClient();

export function SignInButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <div className="space-y-3">
    <button className="admin-primary" disabled={busy} onClick={async () => {
      setBusy(true); setError("");
      try {
        const result = await auth.signIn.social({ provider: "github", callbackURL: "/admin/okr", errorCallbackURL: "/admin/login?error=denied" });
        if (result.error) { setError("登录未完成，请检查账号和配置。"); setBusy(false); }
      } catch { setError("登录服务暂不可用。"); setBusy(false); }
    }}>{busy ? "正在跳转…" : "使用 GitHub 登录"}</button>
    {error && <p role="alert" className="text-red-500 text-sm">{error}</p>}
  </div>;
}
export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <div><button className="admin-secondary" disabled={busy} onClick={async () => {
    setBusy(true);
    try { const result = await auth.signOut(); if (result.error) throw new Error(); window.location.assign("/admin/login"); }
    catch { setError("退出失败，请重试。"); setBusy(false); }
  }}>退出</button>{error && <p role="alert">{error}</p>}</div>;
}
