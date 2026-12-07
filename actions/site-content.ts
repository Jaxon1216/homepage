"use server";
import { z } from "zod";
import { getAdmin } from "@/lib/auth";
import { sectionKey } from "@/lib/validations/site-content";
import { saveSection } from "@/lib/services/site-content";
import { updateTag,revalidatePath } from "next/cache";
export async function publishSection(input:unknown){
  if(!(await getAdmin()))return {ok:false as const,message:"请重新登录。"};
  try{
    const {key,document,version}=z.object({key:sectionKey,document:z.unknown(),version:z.number().int().nonnegative()}).parse(input);
    const next=await saveSection(key,document,version);
    if(!next)return {ok:false as const,message:"内容已在其他设备更新，请刷新。"};
    updateTag("site-content");updateTag("site-content-"+key);
    revalidatePath("/", "layout");
    return {ok:true as const,version:next,message:"已发布到公开站点。"};
  }catch(e){return {ok:false as const,message:e instanceof z.ZodError?e.issues[0].message:"发布失败。"};}
}
