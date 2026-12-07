export type ImageUploadProgress =
  | { phase: "signing" }
  | { phase: "transferring"; percent: number | null }
  | { phase: "confirming"; key: string };

type ProgressHandler = (progress: ImageUploadProgress) => void;
type AssetRequest =
  | { operation: "sign"; contentType: string; size: number }
  | { operation: "confirm"; key: string };

async function requestAsset(body: AssetRequest): Promise<Record<string, unknown> | null> {
  const response = await fetch("/api/admin/assets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  }).catch(() => null);
  return response?.ok ? response.json().catch(() => null) : null;
}

function putImage(url: string, file: File, onProgress: ProgressHandler) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const fail = () => reject(new Error("图片传输失败，请检查网络或图床 CORS 配置后重试。"));
    request.upload.onprogress = event => {
      const percent = event.lengthComputable && event.total > 0
        ? Math.floor(100 * event.loaded / event.total)
        : null;
      onProgress({ phase: "transferring", percent });
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else fail();
    };
    request.onerror = request.onabort = fail;
    request.open("PUT", url);
    request.timeout = 5 * 60_000;
    request.ontimeout = () => reject(new Error("图片传输超时，请检查网络后重试。"));
    request.setRequestHeader("Content-Type", file.type);
    request.send(file);
  });
}

export async function uploadEditorImage(file: File, onProgress: ProgressHandler, uploadedKey?: string): Promise<string> {
  let key = uploadedKey;
  if (!key) {
    onProgress({ phase: "signing" });
    const signed = await requestAsset({ operation: "sign", contentType: file.type, size: file.size });
    if (typeof signed?.key !== "string" || !signed.key || typeof signed.uploadUrl !== "string" || !signed.uploadUrl) {
      throw new Error("未取得上传授权，请检查登录状态和图床配置后重试。");
    }
    key = signed.key;
    onProgress({ phase: "transferring", percent: null });
    await putImage(signed.uploadUrl, file, onProgress);
  }
  onProgress({ phase: "confirming", key });
  const confirmed = await requestAsset({ operation: "confirm", key });
  if (typeof confirmed?.publicUrl !== "string" || !confirmed.publicUrl) {
    throw new Error("图片已传输，确认失败。可重试确认。");
  }
  return confirmed.publicUrl;
}
