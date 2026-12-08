import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readdir, readFile } from "node:fs/promises";
import net from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import matter from "gray-matter";

const host = "127.0.0.1";
const posts = [];
for (const name of (await readdir("content/posts")).filter(name => name.endsWith(".md")).sort()) {
  const { data } = matter(await readFile(`content/posts/${name}`, "utf8"));
  posts.push({ slug: name.slice(0, -3), status: data.status ?? "draft", title: data.title });
}
const published = posts.find(post => post.slug === "eventLoop" && post.status === "published")
  ?? posts.find(post => post.status === "published");
assert.ok(published, "缺少可用于公开文章检查的仓库文章");
const drafts = posts.filter(post => post.status === "draft");
const postPath = post => "/blog/" + encodeURIComponent(post.slug);
const missingPath = "/blog/not-a-real-post";
assert.ok(!posts.some(post => postPath(post) === missingPath), "404 测试路径与仓库文章重名");

async function availablePort() {
  const listener = net.createServer();
  listener.listen(0, host);
  await once(listener, "listening");
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}

async function runSmoke(enabled) {
  const port = await availablePort();
  const base = `http://${host}:${port}`;
  const mode = enabled ? "OKR 开" : "OKR 关";
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", host, "--port", String(port)], {
    env: {
      ...process.env, NODE_ENV: "production", CMS_ENABLED: String(enabled), NEXT_TELEMETRY_DISABLED: "1",
      // Even when .env.local is present, this process cannot use real CMS credentials.
      DATABASE_URL: "postgresql://smoke:smoke@smoke.invalid:5432/smoke",
      BETTER_AUTH_URL: base, BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
      GITHUB_CLIENT_ID: "smoke-only", GITHUB_CLIENT_SECRET: "smoke-only", ADMIN_GITHUB_ID: "1",
    },
    stdio: "inherit",
  });
  const exited = once(server, "exit");
  let checked = 0;

  async function request(path, status, method = "GET") {
    const response = await fetch(base + path, { method, redirect: "manual", signal: AbortSignal.timeout(30000) });
    assert.equal(response.status, status, `[${mode}] ${method} ${path}`);
    if (status === 307) {
      assert.equal(new URL(response.headers.get("location"), base).href, base + "/admin/login", path);
    }
    checked++;
    console.log(`[${mode}] ${method} ${path} ${response.status}`);
    return response;
  }

  try {
    let ready = false;
    for (let i = 0; i < 60 && server.exitCode === null; i++) {
      try {
        const response = await fetch(base, { redirect: "manual", signal: AbortSignal.timeout(1000) });
        await response.body?.cancel();
        ready = true;
        break;
      } catch {
        await delay(500);
      }
    }
    assert.ok(ready, `[${mode}] Next production server did not start`);

    const blog = await (await request("/blog", 200)).text();
    const articleLinks = new Set(Array.from(blog.matchAll(/href="\/blog\/([^"?#]+)"/g), match =>
      decodeURIComponent(match[1].replaceAll("&amp;", "&"))));
    for (const post of posts) {
      assert.equal(articleLinks.has(post.slug), post.status === "published", `[${mode}] 文章列表 ${post.slug}`);
    }
    const article = await (await request(postPath(published), 200)).text();
    const escapedTitle = (published.title ?? published.slug).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");
    assert.ok(article.includes(escapedTitle), `[${mode}] 文章标题应来自仓库`);

    const login = await (await request("/admin/login", 200)).text();
    assert.equal(login.includes("使用 GitHub 登录"), enabled, mode);
    assert.equal(login.includes("私人 OKR 尚未启用"), !enabled, mode);
    const session = await request("/api/auth/get-session", enabled ? 200 : 503);
    if (enabled) assert.equal(await session.json(), null, "未登录时会话应为空");
    else await session.body?.cancel();

    const cases = [
      ["/", 200], ["/inner-world", 200], [missingPath, 404],
      ...drafts.map(post => [postPath(post), 404]),
      ["/admin", 307], ["/admin/okr", 307], ["/admin/okr/00000000-0000-4000-8000-000000000001", 307],
      ["/admin/okr/objectives/00000000-0000-4000-8000-000000000001", 307],
      ["/api/admin/okr/export", 401],
      ["/admin/posts", 404], ["/admin/posts/new", 404], ["/admin/posts/" + published.slug, 404],
      ["/admin/posts/" + published.slug + "/preview", 404], ["/admin/content", 404],
      ["/api/admin/posts/export", 404], ["/api/admin/posts/import", 404, "POST"], ["/api/admin/assets", 404, "POST"],
    ];
    for (const [path, status, method] of cases) {
      const response = await request(path, status, method);
      await response.body?.cancel();
    }
    return checked;
  } finally {
    if (server.exitCode === null && server.signalCode === null) server.kill("SIGTERM");
    const closed = await Promise.race([exited.then(() => true), delay(5000, false, { ref: false })]);
    if (!closed) {
      server.kill("SIGKILL");
      await exited;
    }
  }
}

const disabled = await runSmoke(false);
const enabled = await runSmoke(true);
console.log(`共通过 ${disabled + enabled} 项 HTTP 检查（OKR 关 ${disabled}，开 ${enabled}）。`);
