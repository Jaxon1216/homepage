import "server-only";
import { S3Client, PutObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getDb } from "../db";
import { assets } from "../db/schema";

const imageTypes = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" } as const;
export type ImageType = keyof typeof imageTypes;
export const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
export function allowedImageType(value: string): value is ImageType {
  return Object.prototype.hasOwnProperty.call(imageTypes, value);
}
function config() {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL } = process.env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || !R2_PUBLIC_URL) throw new Error("R2 unavailable");
  const origin = new URL(R2_PUBLIC_URL);
  if (origin.protocol !== "https:" || origin.username || origin.password || origin.search || origin.hash) throw new Error("Invalid R2 public URL");
  return { client: new S3Client({ region: "auto", requestChecksumCalculation: "WHEN_REQUIRED", endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY } }), bucket: R2_BUCKET,
    publicUrl: origin.href.replace(/\/$/, "") };
}
export async function createUpload(ownerId: string, contentType: ImageType, size: number) {
  const { client, bucket, publicUrl } = config();
  const key = `uploads/${ownerId}/${crypto.randomUUID()}.${imageTypes[contentType]}`;
  const command = new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ContentLength: size, CacheControl: "public, max-age=31536000, immutable" });
  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 120, signableHeaders: new Set(["content-type", "content-length"]) });
  return { key, uploadUrl, publicUrl: `${publicUrl}/${key}` };
}
export async function confirmUpload(ownerId: string, key: string) {
  if (!key.startsWith(`uploads/${ownerId}/`) || !/^uploads\/[\w-]+\/[0-9a-f-]{36}\.(png|jpg|webp|gif|avif)$/.test(key)) throw new Error("Invalid key");
  const { client, bucket, publicUrl } = config();
  const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  if (!head.ContentType || !allowedImageType(head.ContentType) || !head.ContentLength || head.ContentLength > MAX_IMAGE_SIZE) throw new Error("Invalid image");
  await getDb().insert(assets).values({ key, ownerId, contentType: head.ContentType, size: head.ContentLength }).onConflictDoNothing();
  return { publicUrl: `${publicUrl}/${key}` };
}
