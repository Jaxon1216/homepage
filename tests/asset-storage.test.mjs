import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const filename = resolve("lib/services/assets.ts");
const requireLocal = createRequire(filename);
const sdk = requireLocal("@vercel/blob");
const source = ts.transpileModule(readFileSync(filename, "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const loadService = vm.compileFunction(source, ["require", "exports", "process"]);

// Run the server entry point with explicit storage credentials and local provider doubles.
// The Blob URL signer itself uses the installed SDK without making network requests.
function storage(env) {
  const calls = [];
  const rows = new Map();
  let metadata;
  const db = { insert: () => ({ values: row => ({ onConflictDoNothing() {
    if (!rows.has(row.key)) rows.set(row.key, row);
  } }) }) };
  const blob = {
    ...sdk,
    async issueSignedToken(options) {
      calls.push(["sign", options]);
      const { pathname, operations, allowedContentTypes, maximumSizeInBytes, validUntil } = options;
      const scope = { storeId: "store_examplestore", pathname, operations, allowedContentTypes, maximumSizeInBytes, validUntil };
      const payload = Buffer.from(JSON.stringify(scope)).toString("base64url");
      return { delegationToken: payload + ".test", clientSigningToken: "test-signing-material", validUntil: options.validUntil };
    },
    async head(key, options) {
      calls.push(["head", key, options]);
      return metadata;
    },
  };
  const bindings = {
    "server-only": {}, "@vercel/blob": blob, "../db": { getDb: () => db }, "../db/schema": { assets: {} },
    "../cms/image-types": requireLocal("../cms/image-types.ts"),
    "./r2": {
      createUpload: async (...args) => { calls.push(["r2-sign", ...args]); return { key: "legacy" }; },
      confirmUpload: async (...args) => { calls.push(["r2-confirm", ...args]); return { publicUrl: "legacy" }; },
    },
  };
  const service = {};
  loadService(name => bindings[name], service, { env });
  return { service, calls, rows, setHead: value => { metadata = value; } };
}

const token = "vercel_blob_rw_examplestore_unused";
const r2 = { R2_ACCOUNT_ID: "a", R2_ACCESS_KEY_ID: "b", R2_SECRET_ACCESS_KEY: "c", R2_BUCKET: "d", R2_PUBLIC_URL: "https://images.example.test" };
const legacyKey = "uploads/owner/fe12bf43-cbb4-45cb-a277-8504786d8231.jpg";

test("Blob takes priority and returns a short-lived public PUT URL for one path, type and size", async () => {
  const { service, calls } = storage({ ...r2, BLOB_READ_WRITE_TOKEN: token });
  const before = Date.now();
  const result = await service.createUpload("owner", "image/jpeg", 224);
  assert.match(result.key, /^blob\/owner\/224\/[0-9a-f-]+\.jpg$/);
  const [[operation, scope]] = calls;
  assert.equal(operation, "sign");
  assert.equal(scope.token, token);
  assert.deepEqual(Array.from(scope.operations), ["put"]);
  assert.deepEqual(Array.from(scope.allowedContentTypes), ["image/jpeg"]);
  assert.equal(scope.pathname, result.key);
  assert.equal(scope.maximumSizeInBytes, 224);
  assert.ok(scope.validUntil >= before + 115_000 && scope.validUntil <= Date.now() + 120_000);
  const signed = new URL(result.uploadUrl);
  assert.equal(signed.protocol, "https:");
  assert.equal(signed.searchParams.get("pathname"), result.key);
  assert.equal(signed.searchParams.get("vercel-blob-allow-overwrite"), "false");
  assert.equal(signed.searchParams.get("vercel-blob-add-random-suffix"), "false");
  assert.equal(JSON.stringify(result).includes(token), false);
});

test("Blob confirmation checks the stored image before an idempotent metadata insert", async () => {
  const { service, calls, rows, setHead } = storage({ BLOB_READ_WRITE_TOKEN: token });
  const { key } = await service.createUpload("owner", "image/webp", 142);
  const publicUrl = "https://examplestore.public.blob.vercel-storage.com/" + key;
  const correct = { pathname: key, url: publicUrl, contentType: "image/webp", size: 142 };
  for (const change of [
    { size: 0 }, { size: 141 }, { size: 11 * 1024 * 1024 }, { contentType: "image/png" },
    { pathname: key + ".jpg" }, { url: publicUrl + "?private=1" }, { url: publicUrl + ".jpg" },
    { url: publicUrl.replace(".public.", ".private.") }, { url: publicUrl.replace("examplestore", "differentstore") },
  ]) {
    setHead({ ...correct, ...change });
    await assert.rejects(service.confirmUpload("owner", key));
  }
  assert.equal(rows.size, 0);
  const requests = calls.length;
  await assert.rejects(service.confirmUpload("another", key));
  await assert.rejects(service.confirmUpload("owner", "https://example.test/" + key));
  assert.equal(calls.length, requests);
  setHead(correct);
  for (let i = 0; i < 2; i++) assert.equal((await service.confirmUpload("owner", key)).publicUrl, publicUrl);
  assert.equal(rows.size, 1);
  assert.deepEqual({ ...rows.get(key) }, { key, ownerId: "owner", size: 142, contentType: "image/webp" });
  assert.equal(calls.at(-1)[1], key);
  assert.equal(calls.at(-1)[2].token, token);
});

test("unsupported MIME types and sizes fail before contacting storage", async () => {
  const { service, calls } = storage({ BLOB_READ_WRITE_TOKEN: token });
  for (const [type, size] of [["text/plain", 3], ["image/png", 0], ["image/png", 10 * 1024 * 1024 + 1]]) {
    await assert.rejects(service.createUpload("owner", type, size), /图片类型或大小/);
  }
  assert.deepEqual(calls, []);
});

test("legacy R2 confirmations survive a provider switch, and incomplete storage config fails explicitly", async () => {
  const previous = storage(r2);
  await previous.service.createUpload("owner", "image/jpeg", 50);
  assert.equal(previous.calls[0][0], "r2-sign");
  const both = storage({ ...r2, BLOB_READ_WRITE_TOKEN: token });
  await both.service.confirmUpload("owner", legacyKey);
  assert.equal(both.calls[0][0], "r2-confirm");
  const missing = storage({ R2_BUCKET: "insufficient" });
  await assert.rejects(missing.service.createUpload("owner", "image/jpeg", 12), /尚未配置/);
  assert.deepEqual(missing.calls, []);
});
