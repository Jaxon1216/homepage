"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
export function ImportPosts(){
  const ref=useRef<HTMLInputElement>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const router=useRouter();
  return <section className="admin-panel flex flex-wrap items-center gap-3">
    <p className="admin-muted flex-1">导入 Markdown（保留原文件名为 slug；只创建草稿，不覆盖现有文章）。</p>
    <input hidden ref={ref} type="file" accept=".md" multiple onChange={async e=>{
      const files=Array.from(e.target.files??[]);if(!files.length)return;
      if(files.length>30||files.reduce((n,f)=>n+f.size,0)>3_000_000){setMessage("每批最多 30 篇，总大小不超过 3 MB。");return;}
      const body=new FormData();files.forEach(f=>body.append("files",f));
      setBusy(true);
      try{const res=await fetch("/api/admin/posts/import",{method:"POST",body});const data=await res.json();setMessage(res.ok?data.message:"导入失败："+(data.error??"请重试"));if(res.ok)router.refresh();}
      catch{setMessage("导入失败，请重试。");}finally{setBusy(false);if(ref.current)ref.current.value="";}
    }} />
    <button className="admin-secondary" disabled={busy} onClick={()=>ref.current?.click()}>{busy?"导入中…":"选择 Markdown"}</button>
    {message&&<p className="admin-muted w-full" role="status">{message}</p>}
  </section>;
}
