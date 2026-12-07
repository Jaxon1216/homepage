import { getAdmin } from "@/lib/auth";
import { writePost } from "@/lib/services/admin-posts";
import { postInput } from "@/lib/validations/posts";
import { localDate } from "@/lib/cms/okr";
import matter from "gray-matter";
export const dynamic = "force-dynamic";

export async function POST(request:Request){
  if(!(await getAdmin()))return Response.json({error:"Unauthorized"},{status:401});
  if(request.headers.get("origin")!==new URL(process.env.BETTER_AUTH_URL!).origin)return Response.json({error:"Origin not allowed"},{status:403});
  if(Number(request.headers.get("content-length")||0)>3_500_000)return Response.json({error:"文件过大"},{status:413});
  const data=await request.formData().catch(()=>null);
  const files=data?.getAll("files")??[];
  if(!files.length||files.length>30||!files.every(f=>f instanceof File&&f.name.endsWith(".md"))||files.reduce((n,f)=>n+(f instanceof File?f.size:0),0)>3_000_000)return Response.json({error:"文件类型或大小无效"},{status:400});
  let imported=0,skipped=0;
  for(const file of files as File[]){
    try{
      const slug=file.name.slice(0,-3);
      const source = (await file.text()).replace(/^\uFEFF/, "");
      // Never permit language-selecting frontmatter fences (e.g. executable engines).
      if (source.startsWith("---") && !/^---(?:\r?\n|$)/.test(source)) throw new Error("Only YAML frontmatter is supported");
      const parsed=matter(source, {language:"yaml"});
      const meta=parsed.data;
      const input=postInput.parse({slug,version:0,title:meta.title??slug,date:meta.date instanceof Date?meta.date.toISOString().slice(0,10):String(meta.date??localDate()), description:meta.description??"",tags:meta.tags??[],cover:meta.cover===false||meta.cover===""?false:meta.cover,content:parsed.content});
      if((await writePost(input,false)).ok)imported++;else skipped++;
    }catch{skipped++;}
  }
  return Response.json({message:`已导入 ${imported} 篇草稿，跳过 ${skipped} 篇（重复或格式无效）。`,imported,skipped});
}
