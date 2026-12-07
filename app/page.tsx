import dynamic from "next/dynamic";
import { getProjects } from "@/lib/services/site-content";
import { HeroSection } from "@/components/home/HeroSection";
import { MottoBlock } from "@/components/common/MottoBlock";
import { ParticlesWrapper } from "@/components/home/ParticlesWrapper";

const GitHubContribution = dynamic(
  () => import("@/components/home/GitHubContribution").then((m) => m.GitHubContribution)
);

const FeaturedProjects = dynamic(
  () => import("@/components/home/FeaturedProjects").then((m) => m.FeaturedProjects)
);

export default async function HomePage() {
  const projects = await getProjects();
  return (
    <>
      <ParticlesWrapper />
      <div className="relative z-10 max-w-5xl mx-auto px-4 particles-passthrough">
        <HeroSection projectCount={projects.length} />
        <GitHubContribution />
        <FeaturedProjects projects={projects} />
        <MottoBlock text="Be so good they can't ignore you." />
      </div>
    </>
  );
}
