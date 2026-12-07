import assert from "node:assert/strict";
import test from "node:test";
import { uploadEditorImage } from "../lib/cms/editor-image-upload.ts";

const file = new File(["image"], "cover.png", { type: "image/png" });
const key = "uploads/owner/cover.png";
const uploadUrl = "https://storage.example.invalid/signed";
const publicUrl = "https://images.example.invalid/cover.png";

function mockAssets(t, {
  putStatus = 200, confirmStatus = 200, signStatus = 200, stallPut = false,
  signedUrl = uploadUrl, objectKey = key, confirmedUrl = publicUrl,
} = {}) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "/api/admin/assets");
    assert.equal(init.method, "POST");
    const body = JSON.parse(init.body);
    calls.push(body.operation);
    if (body.operation === "sign") {
      assert.deepEqual(body, { operation: "sign", contentType: file.type, size: file.size });
      return Response.json({ key: objectKey, uploadUrl: signedUrl }, { status: signStatus });
    }
    assert.deepEqual(body, { operation: "confirm", key: objectKey });
    return Response.json({ publicUrl: confirmedUrl }, { status: confirmStatus });
  });

  class MockRequest {
    upload = {};
    status = putStatus;
    headers = {};
    open(method, url) {
      assert.equal(method, "PUT");
      assert.equal(url, signedUrl);
    }
    setRequestHeader(header, value) {
      this.headers[header.toLowerCase()] = value;
    }
    send(body) {
      assert.equal(body, file);
      assert.deepEqual(this.headers, { "content-type": file.type });
      calls.push("put");
      if (stallPut) {
        assert.ok(this.timeout > 0, "stalled uploads must time out");
        this.ontimeout();
        return;
      }
      this.upload.onprogress({ lengthComputable: false, loaded: 1, total: 0 });
      this.upload.onprogress({ lengthComputable: true, loaded: 2, total: 5 });
      this.upload.onprogress({ lengthComputable: true, loaded: 5, total: 5 });
      this.onload();
    }
  }
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "XMLHttpRequest");
  Object.defineProperty(globalThis, "XMLHttpRequest", { configurable: true, value: MockRequest });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "XMLHttpRequest", descriptor);
    else delete globalThis.XMLHttpRequest;
  });
  return calls;
}

test("uses measured PUT progress and returns the public URL only after confirmation", async t => {
  const calls = mockAssets(t);
  const progress = [];
  assert.equal(await uploadEditorImage(file, value => progress.push(value)), publicUrl);
  assert.deepEqual(calls, ["sign", "put", "confirm"]);
  assert.deepEqual(progress, [
    { phase: "signing" },
    { phase: "transferring", percent: null },
    { phase: "transferring", percent: null },
    { phase: "transferring", percent: 40 },
    { phase: "transferring", percent: 100 },
    { phase: "confirming", key },
  ]);
});

test("signed Blob PUT keeps the full URL and uses the confirmed public URL for Markdown", async t => {
  const confirmedUrl = "https://example.public.blob.vercel-storage.com/uploads/fixture.png";
  const objectKey = "opaque-fixture-key";
  const calls = mockAssets(t, {
    signedUrl: confirmedUrl + "?operation=put&signature=fixture%2Fvalue%3D",
    objectKey,
    confirmedUrl,
  });
  const progress = [];
  assert.equal(await uploadEditorImage(file, event => progress.push(event)), confirmedUrl);
  assert.deepEqual(progress.at(-1), { phase: "confirming", key: objectKey });
  assert.deepEqual(calls, ["sign", "put", "confirm"]);
});

test("sign failure skips transfer and confirmation", async t => {
  const calls = mockAssets(t, { signStatus: 503 });
  await assert.rejects(uploadEditorImage(file, () => {}), /授权/);
  assert.deepEqual(calls, ["sign"]);
});

test("PUT failure skips confirmation", async t => {
  const calls = mockAssets(t, { putStatus: 403 });
  await assert.rejects(uploadEditorImage(file, () => {}), /传输/);
  assert.deepEqual(calls, ["sign", "put"]);
});

test("a stalled PUT times out before confirmation", async t => {
  const calls = mockAssets(t, { stallPut: true });
  await assert.rejects(uploadEditorImage(file, () => {}), /超时/);
  assert.deepEqual(calls, ["sign", "put"]);
});

test("signing and confirmation both bound the wait for the API", async t => {
  const timeouts = [];
  t.mock.method(AbortSignal, "timeout", milliseconds => {
    timeouts.push(milliseconds);
    return AbortSignal.abort();
  });
  t.mock.method(globalThis, "fetch", async (_url, { signal }) => {
    signal?.throwIfAborted();
    return Response.json({});
  });
  await assert.rejects(uploadEditorImage(file, () => {}), /授权/);
  await assert.rejects(uploadEditorImage(file, () => {}, key), /确认/);
  assert.equal(timeouts.length, 2);
  assert.ok(timeouts.every(value => value > 0));
});

test("confirmation failure can retry the same key without another PUT", async t => {
  const calls = mockAssets(t, { confirmStatus: 503 });
  let uploadedKey;
  await assert.rejects(uploadEditorImage(file, value => {
    if (value.phase === "confirming") uploadedKey = value.key;
  }), /确认/);
  assert.equal(uploadedKey, key);
  await assert.rejects(uploadEditorImage(file, () => {}, uploadedKey), /确认/);
  assert.deepEqual(calls, ["sign", "put", "confirm", "confirm"]);
});
