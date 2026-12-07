import type { Metadata } from "next";
import { Suspense } from "react";
import PostLoading from "./PostLoading";
import { cmsEnabled } from "@/lib/db";
import { notFound } from "next/navigation";
import { Markdown } from "@/components/markdown/Markdown";
import { listPublicPosts, readPublicPost } from "@/lib/services/posts";
import { PostContent } from "./PostContent";

interface Props {
  params: Promise<{ slug: string }>;
}

// New slugs can be rendered after publishing; verify missing slugs before streaming.
export const dynamicParams = true;

export async function generateStaticParams() {
  const posts = await listPublicPosts();
  return posts.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await readPublicPost(slug);
  if (!post) return { title: "Not Found", robots: { index: false, follow: false } };

  return {
    title: post.meta.title,
    description: post.meta.description,
  };
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const post = await readPublicPost(slug);
  if (!post) notFound();

  return (
    <Suspense fallback={<PostLoading />}>
      <PostContent meta={post.meta}>
        <Markdown source={post.content} safe={cmsEnabled()} />
      </PostContent>
    </Suspense>
  );
}
