"use client";

import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { AnalyticsProvider } from "./AnalyticsProvider";

const isPrivate = (path: string) => path === "/admin" || path.startsWith("/admin/");
export function PublicAnalytics(props: { articlePaths: string[]; release: string; enabled: boolean }) {
  const pathname = usePathname();
  const privatePage = isPrivate(pathname ?? "");
  return <>
    {!privatePage && <Analytics beforeSend={(event) => {
      try { if (isPrivate(new URL(event.url, location.origin).pathname) || isPrivate(location.pathname)) return null; }
      catch { return null; }
      return event;
    }} />}
    <AnalyticsProvider {...props} enabled={props.enabled && !privatePage} />
  </>;
}
