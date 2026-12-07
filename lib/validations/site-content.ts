import { z } from "zod";
const title=z.string().trim().min(1).max(200);
const text=z.string().max(10000);
const webUrl=z.url({protocol:/^https?$/}).max(2000);
const id=z.string().regex(/^[\w-]+$/).max(100);
const image=z.string().max(2000).refine(s=>s.startsWith("/")&&!s.startsWith("//")||webUrl.safeParse(s).success,"图片地址无效");
const unique=(items:string[])=>new Set(items).size===items.length;
const project=z.object({
  id,name:title,kind:title,description:text,tags:z.array(z.string().max(100)).max(20),preview:image,
  previewAlt:title,link:z.union([webUrl,z.literal("")]),linkLabel:z.string().max(80),
  github:z.union([webUrl,z.literal("")]),category:z.enum(["resume","vibecoding","ForStudy","Developing"]),
}).refine(p=>!!(p.link||p.github),"项目必须有可访问的链接").refine(p=>!p.link||!!p.linkLabel,"项目链接需填写名称");
const friend=z.object({label:title,href:webUrl});
const cluster=z.object({key:id,short:title,title,thesis:text});
const book=z.object({id,title,author:z.string().max(200).optional(),cover:image.optional(),theme:text,
  takeaway:text.optional(),hindsight:text.optional(),clusters:z.array(id).max(20),progress:z.enum(["finished","partial"]).optional()});
const stage=z.object({key:id,label:title,labelEn:title,period:z.string().max(200),premise:text,clusters:z.array(cluster).max(30),
  summary:z.array(text).max(30),books:z.array(book).max(200),afterword:text.optional(),status:z.enum(["reading","done"]).optional()})
  .refine(s=>unique(s.books.map(b=>b.id))&&unique(s.clusters.map(c=>c.key))&&s.books.every(b=>b.clusters.every(k=>s.clusters.some(c=>c.key===k))),"书籍或分类 ID 重复，或引用的分类不存在");
export const sectionKey=z.enum(["projects","friends","reading"]);
export const contentSchemas={
  projects:z.array(project).max(100).refine(v=>unique(v.map(p=>p.id)),"项目 ID 不得重复"),
  friends:z.array(friend).max(100).refine(v=>unique(v.map(p=>p.href)),"友链不得重复"),
  reading:z.array(stage).max(20).refine(v=>unique(v.map(s=>s.key)),"书架阶段 ID 不得重复"),
};
export type SectionKey=z.infer<typeof sectionKey>;
