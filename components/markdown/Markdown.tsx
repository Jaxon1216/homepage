import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { cmsSchema } from "@/lib/cms/markdown-schema";
import rehypeSlug from "rehype-slug";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypePrettyCode from "rehype-pretty-code";
import rehypeReact from "rehype-react";
import { rehypeCodeMeta } from "@/lib/rehype-code-meta";
import { rehypeArticleCaptions } from "@/lib/rehype-article-captions";
import { rehypeMermaid } from "@/lib/rehype-mermaid";
import { markdownComponents } from ".";

// Repository-only articles retain their original rendering. Database content is sanitized.


function makeProcessor(safe: boolean) {
  const base = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeCodeMeta)
    .use(rehypeRaw);
  if (safe) base.use(rehypeSanitize, cmsSchema);
  return base
  .use(() => rehypeCodeMeta({ restore: true }))
  .use(rehypeSlug)
  .use(rehypeAutolinkHeadings)
  .use(rehypeMermaid)
  .use(rehypePrettyCode, {
    theme: { dark: "one-dark-pro", light: "github-light" },
    keepBackground: false,
  })
  .use(rehypeArticleCaptions)
  .use(rehypeReact, { Fragment, jsx, jsxs, components: markdownComponents });
}
const processor = makeProcessor(false);
const cmsProcessor = makeProcessor(true);

export async function Markdown({ source, safe = false }: { source: string; safe?: boolean }) {
  const file = await (safe ? cmsProcessor : processor).process(source);
  return file.result;
}
