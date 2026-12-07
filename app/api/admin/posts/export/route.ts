import { getAdmin } from "@/lib/auth";
import { listAdminPosts, documentToMarkdown } from "@/lib/services/admin-posts";
import { strToU8, zipSync } from "fflate";
import { postSlug } from "@/lib/validations/posts";
export const dynamic = "force-dynamic";

export async function GET(request: Request){
  if(!(await getAdmin()))return Response.json({error:"Unauthorized"},{status:401});
  const slug=new URL(request.url).searchParams.get("slug");
  const rows=(await listAdminPosts()).filter(row=>!slug||row.slug===slug);
  const files:Record<string,Uint8Array>=Object.create(null);
  for(const row of rows){
    if(!postSlug.safeParse(row.slug).success)continue;
    files["drafts/"+row.slug+".md"]=strToU8(documentToMarkdown(row.draft,"draft"));
    if(row.published)files["published/"+row.slug+".md"]=strToU8(documentToMarkdown(row.published,"published"));
  }
  const zip=zipSync(files,{level:6});
  return new Response(new Uint8Array(zip),{headers:{"Content-Type":"application/zip","Content-Disposition":"attachment; filename=homepage-markdown.zip","Cache-Control":"private, no-store"}});
}
