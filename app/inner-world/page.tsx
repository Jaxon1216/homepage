import type { Metadata } from "next";
import { Noto_Serif_SC } from "next/font/google";
import { DocumentLang } from "@/components/common/DocumentLang";
import { InnerWorldContent } from "@/components/inner-world/InnerWorldContent";
import { getReading } from "@/lib/services/site-content";

const serif = Noto_Serif_SC({
  weight: ["400", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-serif",
  preload: false,
  fallback: ["Songti SC", "STSong", "PMingLiU", "serif"],
});

export const metadata: Metadata = {
  title: "Inner World",
  description: "高中到大学读过的书，以及回头看时留下的理解。",
  openGraph: {
    locale: "zh_CN",
  },
};

export default async function InnerWorldPage() {
  const readingStages = await getReading();
  return (
    <div className={`${serif.variable} inner-world`}>
      <DocumentLang lang="zh-CN" />
      <InnerWorldContent stages={readingStages} />
    </div>
  );
}
