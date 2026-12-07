import "server-only";
import { eq,and,sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { cmsEnabled,getDb } from "../db";
import { siteContent } from "../db/schema";
import { siteConfig } from "../site-config";
import { readingStages } from "../reading";
import { contentSchemas,type SectionKey } from "../validations/site-content";
import type { Project } from "../site-config";
import type { ReadingStage } from "../reading";

const defaults={projects:siteConfig.projects,friends:siteConfig.footer.friendLinks,reading:readingStages};
async function readRow(key:SectionKey){
  const [row]=await getDb().select().from(siteContent).where(eq(siteContent.key,key)).limit(1);
  return {document:row?.document??defaults[key],version:row?.version??0};
}
function publicSection(key:SectionKey){
  return unstable_cache(async()=> (await readRow(key)).document,["cms-site-content",key],{tags:["site-content","site-content-"+key],revalidate:3600})();
}
export async function getProjects():Promise<Project[]>{
  return cmsEnabled()?contentSchemas.projects.parse(await publicSection("projects")):defaults.projects;
}
export async function getFriendLinks(){
  return cmsEnabled()?contentSchemas.friends.parse(await publicSection("friends")):defaults.friends;
}
export async function getReading():Promise<ReadingStage[]>{
  return cmsEnabled()?contentSchemas.reading.parse(await publicSection("reading")):defaults.reading;
}
export async function getAdminSections(){
  const [projects,friends,reading]=await Promise.all([readRow("projects"),readRow("friends"),readRow("reading")]);
  return {projects:{version:projects.version,document:contentSchemas.projects.parse(projects.document)},
    friends:{version:friends.version,document:contentSchemas.friends.parse(friends.document)},
    reading:{version:reading.version,document:contentSchemas.reading.parse(reading.document)}};
}
export async function saveSection(key:SectionKey,document:unknown,version:number){
  const data=contentSchemas[key].parse(document);
  const db=getDb();
  if(version===0){
    const [row]=await db.insert(siteContent).values({key,document:data}).onConflictDoNothing().returning({version:siteContent.version});return row?.version??null;
  }
  const [row]=await db.update(siteContent).set({document:data,version:sql`${siteContent.version}+1`,updatedAt:new Date()})
    .where(and(eq(siteContent.key,key),eq(siteContent.version,version))).returning({version:siteContent.version});
  return row?.version??null;
}
