"use client";

import dynamic from "next/dynamic";
import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { markdown } from "@codemirror/lang-markdown";
import type { EditorView } from "@uiw/react-codemirror";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { savePost, unpublishPost, restorePostRevision, deleteDraft } from "@/actions/posts";
import { uploadEditorImage, type ImageUploadProgress } from "@/lib/cms/editor-image-upload";
import type { PostDocument } from "@/lib/db/schema";
import Link from "next/link";

const CodeMirror = dynamic(() => import("@uiw/react-codemirror"), { ssr: false, loading: () => <p className="admin-muted">加载编辑器…</p> });
const tags = ["大前端", "agent", "学生思维", "服务端"];
const extensions = [markdown()];

type EditorData = PostDocument & { slug: string; version: number };
type Revision = { id: string; date: string; title: string };

export default function PostEditor({ initial, published, revisions, historyNeedsReview = false }: {
  initial: EditorData; published: boolean; revisions: Revision[]; historyNeedsReview?: boolean;
}) {
  const [form, setForm] = useState(initial);
  const [live, setLive] = useState(published);
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<ImageUploadProgress | null>(null);
  const [retryUpload, setRetryUpload] = useState<{ file: File; key?: string } | null>(null);
  const uploadLock = useRef(false);
  const uploading = uploadProgress !== null;
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const fileInput = useRef<HTMLInputElement>(null);
  const editorView = useRef<EditorView | null>(null);
  const router = useRouter();
  const set = <K extends keyof EditorData>(field: K, value: EditorData[K]) => setForm(old => ({ ...old, [field]: value }));
  const report = (ok: boolean, value: string) => { setError(!ok); setMessage(value); };

  async function submit(publish: boolean) {
    if (publish && !window.confirm("将当前正文和元数据发布到公开网站？")) return;
    setBusy(true);
    try {
      const result = await savePost(form, publish);
      report(result.ok, result.message);
      if (result.ok) {
        set("version", result.version);
        if (publish) setLive(true);
        if (form.version === 0) router.replace("/admin/posts/" + encodeURIComponent(form.slug));
        router.refresh();
      }
    } catch { report(false, "保存失败，请重试。"); }
    finally { setBusy(false); }
  }

  async function upload(file: File, uploadedKey?: string) {
    if (uploadLock.current || busy) return;
    setRetryUpload(null);
    if (!["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"].includes(file.type) || !file.size || file.size > 10 * 1024 * 1024) {
      report(false, "请上传不超过 10 MB 的常见图片格式。"); return;
    }
    uploadLock.current = true;
    report(true, "");
    let retryKey = uploadedKey;
    try {
      const publicUrl = await uploadEditorImage(file, progress => {
        if (progress.phase === "confirming") retryKey = progress.key;
        setUploadProgress(progress);
      }, uploadedKey);
      const imageMarkdown = "\n\n![" + file.name.replace(/[\[\]\\\r\n]/g, "") + "](" + publicUrl + ")\n";
      const view = editorView.current;
      if (view) {
        view.dispatch({ changes: { from: view.state.doc.length, insert: imageMarkdown } });
      } else {
        setForm(old => ({ ...old, content: old.content + imageMarkdown }));
      }
      report(true, "图片已上传并插入正文。");
    } catch (cause) {
      setRetryUpload({ file, key: retryKey });
      report(false, cause instanceof Error ? cause.message : "上传失败，请重试。");
    } finally {
      uploadLock.current = false;
      setUploadProgress(null);
    }
  }

  return <div className="space-y-5">
    <div className="flex flex-wrap justify-between items-start gap-3">
      <div><Link href="/admin/posts" className="admin-muted">← 文章列表</Link><h1 className="text-2xl font-bold">{form.version ? "编辑文章" : "新建文章"}</h1><p className="admin-muted">{live ? "已有公开版本；保存草稿不会改变线上内容。" : "当前未发布"}</p></div>
      <div className="flex flex-wrap gap-2">
        {form.version > 0 && <Link target="_blank" className="admin-secondary" href={"/admin/posts/" + encodeURIComponent(form.slug) + "/preview"}>预览已保存草稿</Link>}
        <button className="admin-secondary" disabled={busy || uploading} onClick={() => submit(false)}>保存草稿</button>
        <button className="admin-primary" disabled={busy || uploading || !form.version} onClick={() => submit(true)}>发布</button>
        {!historyNeedsReview && !live && form.version > 0 && revisions.length === 0 && <button className="admin-danger" disabled={busy || uploading} onClick={async () => {
          if (!window.confirm("永久删除从未发布且无历史版本的草稿？此操作不可恢复。")) return;
          setBusy(true);
          try { const result = await deleteDraft({slug:form.slug,version:form.version});report(result.ok,result.message);if(result.ok)router.push("/admin/posts");}
          catch { report(false,"删除失败。"); } finally {setBusy(false);}
        }}>删除草稿</button>}
        {live && <button className="admin-danger" disabled={busy || uploading} onClick={async () => {
          if (!window.confirm("撤回公开文章？草稿会保留。")) return;
          setBusy(true);
          try { const result = await unpublishPost({ slug:form.slug,version:form.version }); report(result.ok,result.message);
            if(result.ok){set("version",result.version);setLive(false);router.refresh();}
          } catch { report(false,"撤回失败。"); } finally{setBusy(false);}
        }}>撤回</button>}
      </div>
    </div>
    {message && <p role="status" className={error ? "text-red-500" : "admin-muted"}>{message}</p>}
    {historyNeedsReview && <p className="admin-muted">这篇文章的早期发布历史待核对。你可以继续编辑，核对前会保留草稿。</p>}
    <div className="admin-panel grid sm:grid-cols-2 gap-4">
      <label>标题<input value={form.title} maxLength={200} onChange={e=>set("title",e.target.value)} /></label>
      <label>Slug（首次保存后不可改）<input value={form.slug} readOnly={form.version>0} onChange={e=>set("slug",e.target.value)} /></label>
      <label>发布日期<input type="text" placeholder="2026-12-07" value={form.date} onChange={e=>set("date",e.target.value)} /></label>
      <label>封面（留空自动取首图）<input value={typeof form.cover==="string"?form.cover:""} disabled={form.cover===false} onChange={e=>set("cover",e.target.value || undefined)} /></label>
      <label className="sm:col-span-2">简介<textarea rows={2} value={form.description} onChange={e=>set("description",e.target.value)} /></label>
      <div className="sm:col-span-2 flex flex-wrap gap-3">
        {tags.map(tag=><label key={tag} className="!flex !items-center gap-2"><input type="checkbox" checked={form.tags.includes(tag)} onChange={e=>set("tags",e.target.checked?[...form.tags,tag]:form.tags.filter(t=>t!==tag))} />{tag}</label>)}
        <label className="!flex !items-center gap-2"><input type="checkbox" checked={form.cover===false} onChange={e=>set("cover",e.target.checked?false:undefined)} />不显示封面</label>
      </div>
    </div>
    <div className="admin-panel space-y-3">
      <div className="flex flex-wrap justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button className="admin-secondary" onClick={() => fileInput.current?.click()} disabled={uploading || busy}>上传图片</button>
          <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void upload(file);
          }} />
          {retryUpload && <button className="admin-secondary" disabled={busy} onClick={() => void upload(retryUpload.file, retryUpload.key)}>
            {retryUpload.key ? "重试确认" : "重试上传"}
            <span className="max-w-40 truncate">{retryUpload.file.name}</span>
          </button>}
          <button className="admin-secondary" onClick={() => setShowPreview(v => !v)}>{showPreview ? "隐藏实时预览" : "显示实时预览"}</button>
        </div>
        <span className="admin-muted">Markdown · {form.content.length} 字符</span>
      </div>
      {uploadProgress && <div className="admin-muted">
        <span role="status">{uploadProgress.phase === "signing" ? "正在获取上传授权…" : uploadProgress.phase === "confirming" ? "正在确认图片…" : "正在传输图片…"}</span>
        {uploadProgress.phase === "transferring" && uploadProgress.percent !== null && <span> {uploadProgress.percent}%</span>}
        <progress aria-label="图片上传进度" max={100} value={uploadProgress.phase === "transferring" ? uploadProgress.percent ?? undefined : undefined} />
      </div>}
      <p className="admin-muted">粘贴图片或上传图片会插入正文末尾；对象地址可公开访问，不要上传私人材料。</p>
      <div className={showPreview?"grid lg:grid-cols-2 gap-4":"grid gap-4"}>
        <div className="min-w-0 border rounded-lg overflow-hidden" onPasteCapture={event => {
          const image = Array.from(event.clipboardData.files).find(file => file.type.startsWith("image/"));
          if (image) {
            event.preventDefault();
            event.stopPropagation();
            void upload(image);
          }
        }}>
          <CodeMirror aria-label="Markdown 正文" value={form.content} minHeight="420px" extensions={extensions}
            onCreateEditor={view => { editorView.current = view; }} onChange={v => set("content", v)} />
        </div>
        {showPreview&&<div className="min-w-0 border rounded-lg p-4 max-h-[650px] overflow-auto"><p className="admin-muted mb-3">轻量实时预览 · 完整排版请保存后打开预览</p><article className="prose blog-reading-prose max-w-none"><ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml>{form.content}</ReactMarkdown></article></div>}
      </div>
    </div>
    {revisions.length>0&&<section className="admin-panel space-y-3"><h2 className="font-semibold">发布历史</h2>
      {revisions.map(r=><div className="flex flex-wrap gap-2 items-center justify-between border-b pb-2" key={r.id}><span className="text-sm">{r.title} · {new Date(r.date).toLocaleString("zh-CN")}</span><button className="admin-secondary" disabled={busy || uploading} onClick={async()=>{
        if(!window.confirm("将该版本恢复为草稿？当前未保存内容会丢失，公开版本不变。"))return;
        setBusy(true);
        try { const result=await restorePostRevision({slug:form.slug,version:form.version,revisionId:r.id});report(result.ok,result.message);if(result.ok)window.location.reload(); }
        catch{report(false,"恢复失败。");} finally{setBusy(false);}
      }}>恢复到草稿</button></div>)}
    </section>}
  </div>;
}
