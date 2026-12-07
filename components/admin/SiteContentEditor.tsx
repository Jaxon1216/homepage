"use client";
import { useState } from "react";
import { publishSection } from "@/actions/site-content";
import type { Project } from "@/lib/site-config";
import type { Book,ReadingStage } from "@/lib/reading";

type Friend={label:string;href:string};
type Section<T>={document:T[];version:number};
function useSection<T>(key:"projects"|"friends"|"reading",initial:Section<T>){
  const [items,setItems]=useState(initial.document);
  const [version,setVersion]=useState(initial.version);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState(false);
  function edit(index:number,value:T){setItems(old=>old.map((item,i)=>i===index?value:item));}
  function remove(index:number){if(window.confirm("从此列表移除此项？发布后将更新公开站点。"))setItems(old=>old.filter((_,i)=>i!==index));}
  function move(from:number,offset:number){setItems(old=>{const to=from+offset;if(to<0||to>=old.length)return old;const next=[...old];[next[from],next[to]]=[next[to],next[from]];return next;});}
  async function save(){if(!window.confirm("发布本列表的全部修改到公开网站？"))return;setBusy(true);try{const result=await publishSection({key,document:items,version});setMessage(result.message);setError(!result.ok);if(result.ok)setVersion(result.version);}catch{setError(true);setMessage("发布失败。");}finally{setBusy(false);}}
  return {items,setItems,edit,remove,move,save,busy,message,error};
}
function RowButtons({index,total,onMove,onRemove}:{index:number;total:number;onMove:(n:number)=>void;onRemove:()=>void}){
  return <div className="flex flex-wrap gap-2"><button className="admin-secondary" disabled={index===0} onClick={()=>onMove(-1)}>上移</button><button className="admin-secondary" disabled={index===total-1} onClick={()=>onMove(1)}>下移</button><button className="admin-danger" onClick={onRemove}>移除</button></div>;
}
function SectionSave({save,busy,message,error}:{save:()=>void;busy:boolean;message:string;error:boolean}){
  return <div className="flex flex-wrap items-center gap-2"><button className="admin-primary" disabled={busy} onClick={save}>{busy?"发布中…":"发布当前列表"}</button>{message&&<span role="status" className={error?"text-red-500 text-sm":"admin-muted"}>{message}</span>}</div>;
}

function Projects({initial}:{initial:Section<Project>}){
  const model=useSection("projects",initial);
  return <section className="space-y-3">
    <div className="flex flex-wrap justify-between items-center gap-2"><h2 className="font-bold text-xl">首页项目</h2><button className="admin-secondary" onClick={()=>model.setItems(old=>[...old,{id:"",name:"",kind:"Web App",description:"",tags:[],preview:"/avatar.jpg",previewAlt:"Project preview",link:"",linkLabel:"Visit site",github:"",category:"Developing"}])}>+ 项目</button></div>
    {model.items.map((p,i)=><details className="admin-panel" key={i}><summary className="cursor-pointer font-semibold">{p.name||"新项目"}</summary>
      <div className="grid sm:grid-cols-2 gap-3 mt-4">
        {(["id","name","kind","preview","previewAlt","github","link","linkLabel"] as const).map(k=><label key={k}>{({id:"唯一 ID",name:"名称",kind:"类型",preview:"图片路径/URL",previewAlt:"图片说明",github:"GitHub",link:"演示链接",linkLabel:"链接文字"})[k]}<input value={p[k]} onChange={e=>model.edit(i,{...p,[k]:e.target.value})}/></label>)}
        <label>分类<select value={p.category} onChange={e=>model.edit(i,{...p,category:e.target.value as Project["category"]})}>{["resume","vibecoding","ForStudy","Developing"].map(k=><option key={k}>{k}</option>)}</select></label>
        <label>技术标签（逗号分隔）<input value={p.tags.join(",")} onChange={e=>model.edit(i,{...p,tags:e.target.value.split(",")})}/></label>
        <label className="sm:col-span-2">简介<textarea rows={3} value={p.description} onChange={e=>model.edit(i,{...p,description:e.target.value})}/></label>
        <RowButtons index={i} total={model.items.length} onMove={n=>model.move(i,n)} onRemove={()=>model.remove(i)}/>
      </div>
    </details>)}
    <SectionSave {...model}/>
  </section>;
}
function Friends({initial}:{initial:Section<Friend>}){
  const model=useSection("friends",initial);
  return <section className="space-y-3"><div className="flex justify-between items-center"><h2 className="font-bold text-xl">友链</h2><button className="admin-secondary" onClick={()=>model.setItems(old=>[...old,{label:"",href:"https://"}])}>+ 友链</button></div>{model.items.map((f,i)=><div className="admin-panel grid sm:grid-cols-2 gap-3" key={i}><label>名称<input value={f.label} onChange={e=>model.edit(i,{...f,label:e.target.value})}/></label><label>链接<input type="url" value={f.href} onChange={e=>model.edit(i,{...f,href:e.target.value})}/></label><RowButtons index={i} total={model.items.length} onMove={n=>model.move(i,n)} onRemove={()=>model.remove(i)}/></div>)}<SectionSave {...model}/></section>;
}
function Reading({initial}:{initial:Section<ReadingStage>}){
  const model=useSection("reading",initial);
  function bookEdit(si:number,bi:number,value:Book){const stage=model.items[si];model.edit(si,{...stage,books:stage.books.map((book,i)=>i===bi?value:book)});}
  return <section className="space-y-3"><h2 className="font-bold text-xl">书架</h2><p className="admin-muted">保留现有阶段和分类结构，可新增、编辑、移动或移除书籍。</p>
    {model.items.map((stage,si)=><details key={stage.key} className="admin-panel"><summary className="cursor-pointer font-semibold">{stage.label} · {stage.books.length} 本</summary>
      <div className="space-y-3 mt-4"><label>阶段说明<textarea value={stage.premise} onChange={e=>model.edit(si,{...stage,premise:e.target.value})}/></label>
        <button className="admin-secondary" onClick={()=>model.edit(si,{...stage,books:[...stage.books,{id:"",title:"",theme:"",clusters:[],progress:"partial"}]})}>+ 新增书籍</button>
        {stage.books.map((b,bi)=><details key={bi} className="border p-3 rounded-lg"><summary className="cursor-pointer">{b.title||"新书"}</summary><div className="grid sm:grid-cols-2 gap-3 mt-3">
          {(["id","title","author","cover"] as const).map(k=><label key={k}>{({id:"唯一 ID",title:"书名",author:"作者",cover:"封面路径/URL"})[k]}<input value={b[k]??""} onChange={e=>bookEdit(si,bi,{...b,[k]:e.target.value||((k==="cover"||k==="author")?undefined:"")})}/></label>)}
          <label>阅读状态<select value={b.progress??"finished"} onChange={e=>bookEdit(si,bi,{...b,progress:e.target.value as Book["progress"]})}><option value="partial">阅读中</option><option value="finished">已读</option></select></label>
          <div className="flex flex-wrap gap-2 items-center">{stage.clusters.map(c=><label key={c.key} className="!flex items-center gap-1"><input type="checkbox" checked={b.clusters.includes(c.key)} onChange={e=>bookEdit(si,bi,{...b,clusters:e.target.checked?[...b.clusters,c.key]:b.clusters.filter(x=>x!==c.key)})}/>{c.short}</label>)}</div>
          {(["theme","takeaway","hindsight"] as const).map(k=><label className="sm:col-span-2" key={k}>{({theme:"主题",takeaway:"收获",hindsight:"回看"})[k]}<textarea rows={3} value={b[k]??""} onChange={e=>bookEdit(si,bi,{...b,[k]:e.target.value})}/></label>)}
          <RowButtons index={bi} total={stage.books.length} onMove={n=>{const next=[...stage.books];[next[bi],next[bi+n]]=[next[bi+n],next[bi]];model.edit(si,{...stage,books:next});}} onRemove={()=>{if(window.confirm("移除此书籍？"))model.edit(si,{...stage,books:stage.books.filter((_,i)=>i!==bi)});}}/>
        </div></details>)}
      </div>
    </details>)}<SectionSave {...model}/>
  </section>;
}

export function SiteContentEditor({projects,friends,reading}:{projects:Section<Project>;friends:Section<Friend>;reading:Section<ReadingStage>}){
  const [tab,setTab]=useState("projects");
  return <div className="space-y-5"><div><h1 className="text-2xl font-bold">站点内容</h1><p className="admin-muted">修改后点击发布，直接更新公开页面。不会重新部署代码。</p></div>
    <div className="flex flex-wrap gap-2">{[["projects","项目"],["friends","友链"],["reading","书架"]].map(([key,label])=><button key={key} className={key===tab?"admin-primary":"admin-secondary"} onClick={()=>setTab(key)}>{label}</button>)}</div>
    <div hidden={tab!=="projects"}><Projects initial={projects}/></div><div hidden={tab!=="friends"}><Friends initial={friends}/></div><div hidden={tab!=="reading"}><Reading initial={reading}/></div>
  </div>;
}
