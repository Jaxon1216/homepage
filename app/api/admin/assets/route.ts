import { z } from "zod";
import { getAdmin } from "@/lib/auth";
import { allowedImageType, MAX_IMAGE_SIZE } from "@/lib/cms/image-types";
import { confirmUpload, createUpload, ImageStorageUnavailable, InvalidImageRequest } from "@/lib/services/assets";
export const dynamic = "force-dynamic";
const requestSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("sign"), contentType: z.string(), size: z.number().int().positive().max(MAX_IMAGE_SIZE) }),
  z.object({ operation: z.literal("confirm"), key: z.string().max(300) }),
]);
export async function POST(request: Request) {
  const admin = await getAdmin();
  if (!admin) return Response.json({ error: "Unauthorized" }, { status: 401 });
  // Only same-origin admin requests can initiate uploads.
  if (!request.headers.get("origin") || request.headers.get("origin") !== new URL(process.env.BETTER_AUTH_URL!).origin) return Response.json({ error: "Origin not allowed" }, { status: 403 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "无效文件或请求。" }, { status: 400 });
  try {
    if (parsed.data.operation === "confirm") return Response.json(await confirmUpload(admin.id, parsed.data.key));
    if (!allowedImageType(parsed.data.contentType)) return Response.json({ error: "仅支持 PNG、JPEG、WEBP、GIF、AVIF。" }, { status: 400 });
    return Response.json(await createUpload(admin.id, parsed.data.contentType, parsed.data.size));
  } catch (error) {
    if (error instanceof InvalidImageRequest) return Response.json({ error: error.message }, { status: 400 });
    if (error instanceof ImageStorageUnavailable) return Response.json({ error: error.message }, { status: 503 });
    return Response.json({ error: "图片存储暂不可用，请重试。" }, { status: 503 });
  }
}
