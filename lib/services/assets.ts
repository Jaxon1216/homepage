import "server-only";
import { head, issueSignedToken, presignUrl } from "@vercel/blob";
import { allowedImageType, imageTypes, MAX_IMAGE_SIZE, type ImageType } from "../cms/image-types";
import { getDb } from "../db";
import { assets } from "../db/schema";
import * as r2 from "./r2";

export class ImageStorageUnavailable extends Error {}
export class InvalidImageRequest extends Error {}

function requireR2() {
  const keys = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PUBLIC_URL"];
  if (!keys.every(key => process.env[key]?.trim())) {
    throw new ImageStorageUnavailable("图片存储尚未配置。");
  }
}

export async function createUpload(ownerId: string, contentType: ImageType, size: number) {
  if (!/^[\w-]+$/.test(ownerId) || !allowedImageType(contentType) || !Number.isSafeInteger(size) || size < 1 || size > MAX_IMAGE_SIZE) {
    throw new InvalidImageRequest("无效的图片类型或大小。");
  }
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token) {
    requireR2();
    return r2.createUpload(ownerId, contentType, size);
  }
  // The size and extension in this signed, non-overwritable key survive a confirmation retry.
  const key = `blob/${ownerId}/${size}/${crypto.randomUUID()}.${imageTypes[contentType]}`;
  const scope = { pathname: key, maximumSizeInBytes: size, allowedContentTypes: [contentType], validUntil: Date.now() + 120_000 };
  const signedToken = await issueSignedToken({ ...scope, token, operations: ["put"], abortSignal: AbortSignal.timeout(20_000) });
  const { presignedUrl } = await presignUrl(signedToken, {
    ...scope, access: "public", operation: "put", addRandomSuffix: false, allowOverwrite: false, cacheControlMaxAge: 31_536_000,
  });
  return { key, uploadUrl: presignedUrl };
}

const blobKey = /^blob\/([\w-]+)\/([1-9]\d{0,7})\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(png|jpg|webp|gif|avif)$/;

export async function confirmUpload(ownerId: string, key: string) {
  // Previously signed R2 uploads retain their original destination when the provider changes.
  if (key.startsWith(`uploads/${ownerId}/`)) {
    requireR2();
    return r2.confirmUpload(ownerId, key);
  }
  const match = blobKey.exec(key);
  if (!match || match[1] !== ownerId || Number(match[2]) > MAX_IMAGE_SIZE) {
    throw new InvalidImageRequest("图片路径无效。");
  }
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token) throw new ImageStorageUnavailable("图片存储尚未配置。");
  const info = await head(key, { token, abortSignal: AbortSignal.timeout(20_000) });
  // The SDK resolves a read-write token's store ID from its fourth underscore-delimited segment.
  const storeId = token.split("_", 4)[3];
  if (!storeId || !/^[a-z0-9-]+$/i.test(storeId)) throw new Error("Invalid Blob store");
  const publicUrl = `https://${storeId.toLowerCase()}.public.blob.vercel-storage.com/${key}`;
  if (info.pathname !== key || new URL(info.url).href !== publicUrl || info.size !== Number(match[2])
    || !allowedImageType(info.contentType) || imageTypes[info.contentType] !== match[3]) {
    throw new InvalidImageRequest("图片信息与上传授权不一致。");
  }
  await getDb().insert(assets).values({ key, ownerId, contentType: info.contentType, size: info.size }).onConflictDoNothing();
  return { publicUrl };
}
