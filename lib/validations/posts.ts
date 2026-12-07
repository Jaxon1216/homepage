import { z } from "zod";

const slug = z.string().min(1).max(150).regex(/^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u, "Slug 仅允许文字、数字、横线和下划线");
const imagePath = z.string().max(2000).refine((value) => {
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try { return new URL(value).protocol === "https:"; } catch { return false; }
}, "封面必须是站内路径或 HTTPS 地址");
function validCalendarDate(value: string) {
  if (!/^\d{4}-\d{1,2}-\d{1,2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
export const postInput = z.object({
  slug,
  version: z.number().int().nonnegative(),
  title: z.string().trim().min(1).max(200),
  date: z.string().refine(validCalendarDate, "日期无效"),
  description: z.string().max(2000),
  tags: z.array(z.enum(["大前端", "agent", "学生思维", "服务端"])).max(4),
  cover: z.union([imagePath, z.literal(false)]).optional(),
  content: z.string().max(400_000),
});
export const postSlug = slug;
