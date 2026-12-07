import fs from "fs";
import path from "path";
import matter from "gray-matter";
import readingTime from "reading-time";

const postsDirectory = path.join(process.cwd(), "content/posts");

export const POST_TAG_ALLOWLIST = [
  "大前端",
  "agent",
  "学生思维",
  "服务端",
] as const;

export type PostTag = (typeof POST_TAG_ALLOWLIST)[number];

const POST_TAG_SET = new Set<string>(POST_TAG_ALLOWLIST);

export type PostStatus = "draft" | "published";

function parsePostStatus(slug: string, status: unknown = "draft"): PostStatus {
  if (status === "draft" || status === "published") return status;
  throw new Error(`[${slug}] 非法 status: ${String(status)}。请使用 draft 或 published。`);
}

function assertAllowedTags(slug: string, tags: string[]): string[] {
  const invalid = tags.filter((tag) => !POST_TAG_SET.has(tag));
  if (invalid.length > 0) {
    throw new Error(
      `[${slug}] 非法 tag: ${invalid.join(", ")}。准出列表：${POST_TAG_ALLOWLIST.join(" / ")}`
    );
  }
  return tags;
}

export interface PostMeta {
  slug: string;
  title: string;
  date: string;
  description: string;
  tags: string[];
  cover?: string;
  readingTime: string;
  readingSeconds: number;
}

const MARKDOWN_IMAGE_RE = /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/;

function resolveCover(data: Record<string, unknown>, content: string): string | undefined {
  if (data.cover === false || data.cover === "") return undefined;
  if (typeof data.cover === "string" && data.cover.trim()) {
    return data.cover.trim();
  }
  return content.match(MARKDOWN_IMAGE_RE)?.[1];
}

export function getAllPosts(): PostMeta[] {
  if (!fs.existsSync(postsDirectory)) return [];

  const posts: PostMeta[] = [];
  for (const filename of fs.readdirSync(postsDirectory)) {
    if (!filename.endsWith(".md")) continue;
    const post = getPostBySlug(path.basename(filename, ".md"));
    if (post) posts.push(post.meta);
  }

  return posts.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
}

export interface RepositoryPost {
  slug: string;
  status: PostStatus;
  title: string;
  date: string;
  description: string;
  tags: string[];
  cover?: string | false;
  content: string;
}

export function readRepositoryPost(slug: string): RepositoryPost | null {
  if (!slug || slug === "." || slug === ".." || /[\\/]/.test(slug)) return null;
  const filePath = path.join(postsDirectory, `${slug}.md`);
  if (!fs.existsSync(filePath)) return null;
  const { data, content } = matter(fs.readFileSync(filePath, "utf-8"));
  const status = parsePostStatus(slug, data.status);
  const tags = assertAllowedTags(slug, data.tags || []);
  const cover = data.cover === false || data.cover === "" ? false
    : typeof data.cover === "string" && data.cover.trim() ? data.cover : undefined;

  return {
    slug, status, content, tags, cover,
    title: data.title || slug,
    date: data.date instanceof Date ? data.date.toISOString().slice(0, 10) : String(data.date || ""),
    description: data.description || "",
  };
}

/** Includes unpublished posts for the one-time CMS migration; never expose publicly. */
export function readRepositoryPosts(): RepositoryPost[] {
  if (!fs.existsSync(postsDirectory)) return [];
  return fs.readdirSync(postsDirectory)
    .filter((filename) => filename.endsWith(".md"))
    .map((filename) => readRepositoryPost(path.basename(filename, ".md")))
    .filter((post): post is RepositoryPost => post !== null);
}

export function toPublicPost(post: Omit<RepositoryPost, "status">) {
  const stats = readingTime(post.content);
  return {
    meta: {
      slug: post.slug,
      title: post.title,
      date: post.date,
      description: post.description,
      tags: post.tags,
      cover: resolveCover({ cover: post.cover }, post.content),
      readingTime: stats.text,
      readingSeconds: stats.time / 1000,
    },
    content: post.content,
  };
}

export function getPostBySlug(slug: string) {
  const post = readRepositoryPost(slug);
  return post?.status === "published" ? toPublicPost(post) : null;
}

export function getAllTags(): string[] {
  const used = new Set(getAllPosts().flatMap((post) => post.tags));
  return POST_TAG_ALLOWLIST.filter((tag) => used.has(tag));
}
