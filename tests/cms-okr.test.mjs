import { test } from "node:test";
import assert from "node:assert/strict";
import { keyResultProgress, objectiveProgress, localDate, dateWithin } from "../lib/cms/okr.ts";
import { keyResultInput,cycleInput,checkInInput,editKeyResultInput } from "../lib/validations/okr.ts";
import { postInput } from "../lib/validations/posts.ts";
import { contentSchemas } from "../lib/validations/site-content.ts";
import { siteConfig } from "../lib/site-config.ts";
import { university } from "../content/reading/university.ts";
import { highSchool } from "../content/reading/high-school.ts";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { publishPostQuery,checkInQuery } from "../lib/cms/post-queries.ts";

test("OKR progress supports increasing and decreasing metrics, zero targets, bounds and boolean", () => {
  assert.equal(keyResultProgress("number",0,10,4),40);
  assert.equal(keyResultProgress("number",10,0,4),60);
  assert.equal(keyResultProgress("number",10,0,12),0);
  assert.equal(keyResultProgress("number",0,10,30),100);
  assert.equal(keyResultProgress("number",5,5,5),null);
  assert.equal(keyResultProgress("boolean",0,1,1),100);
  assert.equal(keyResultProgress("boolean",0,1,0),0);
  assert.equal(objectiveProgress([null,null]),null);
  assert.equal(objectiveProgress([20,80,null]),50);
  assert.equal(localDate(new Date("2026-12-06T16:00:00Z")),"2026-12-07");
  assert.equal(dateWithin("2026-12-07","2026-12-01","2026-12-31"),true);
});

test("strict validation for post, content and OKR values",()=>{
  const post={slug:"eventLoop",version:0,title:"Title",date:"2026-12-07",description:"",tags:["agent"],content:"hello"};
  assert.ok(postInput.safeParse(post).success);
  assert.equal(postInput.safeParse({...post,slug:"../draft"}).success,false);
  assert.equal(postInput.safeParse({...post,cover:"javascript:alert(1)"}).success,false);
  assert.equal(postInput.safeParse({...post,tags:["invalid"]}).success,false);
  assert.ok(contentSchemas.projects.safeParse(siteConfig.projects).success);
  assert.ok(contentSchemas.friends.safeParse(siteConfig.footer.friendLinks).success);
  assert.ok(contentSchemas.reading.safeParse([university,highSchool]).success);
  assert.equal(postInput.safeParse({...post,date:"2026-02-30"}).success,false);
  assert.equal(contentSchemas.friends.safeParse([{label:"bad",href:"javascript:alert(1)"}]).success,false);
  const base={objectiveId:"f01d9751-91c7-4596-b8c4-0fd75aa97792",title:"KR",metricType:"number",baselineValue:0,targetValue:0,dueDate:"2026-12-31"};
  assert.equal(keyResultInput.safeParse(base).success,false);
  assert.ok(keyResultInput.safeParse({...base,targetValue:1}).success);
  assert.ok(editKeyResultInput.safeParse({title:"Updated",unit:"",dueDate:"2026-12-31"}).success);
  assert.equal(cycleInput.safeParse({title:"Dec",periodType:"month",startDate:"2026-12-31",endDate:"2026-12-01"}).success,false);
  assert.equal(checkInInput.safeParse({keyResultId:base.objectiveId,value:1,evidenceUrl:"javascript:alert(1)"}).success,false);
});

test("apply migrations to real embedded PostgreSQL; publication and check-in are atomic and guarded",async(t)=>{
  const client=new PGlite();t.after(()=>client.close());
  const db=drizzle(client);
  await migrate(db,{migrationsFolder:"./drizzle"});
  await migrate(db,{migrationsFolder:"./drizzle"}); // repeat-safe
  const original={title:"Version 1",date:"2026-12-07",description:"",tags:[],content:"public 1"};
  const edited={...original,title:"Version 2",content:"private draft"};
  await client.query("INSERT INTO posts (slug,draft,published) VALUES ($1,$2,$3)",["hello",original,original]);
  await client.query("UPDATE posts SET draft=$1 WHERE slug=$2",[edited,"hello"]);
  let row=(await client.query("SELECT draft,published,version FROM posts WHERE slug='hello'")).rows[0];
  assert.equal(row.draft.content,"private draft");assert.equal(row.published.content,"public 1");
  assert.equal((await db.execute(publishPostQuery("hello",9,edited,new Date()))).rows.length,0);
  assert.equal((await db.execute(publishPostQuery("hello",1,edited,new Date()))).rows.length,1);
  row=(await client.query("SELECT published,version FROM posts WHERE slug='hello'")).rows[0];
  assert.equal(row.version,2);assert.equal(row.published.content,"private draft");
  assert.deepEqual((await client.query("SELECT document FROM post_revisions ORDER BY document->>'title'")).rows.map(row=>row.document),[original,edited]);
  await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)',["owner","Owner","owner@example.invalid"]);
  const cycle=(await client.query("INSERT INTO okr_cycles (owner_id,title,period_type,start_date,end_date) VALUES ($1,'December','month','2026-12-01','2026-12-31') RETURNING id",["owner"])).rows[0].id;
  const objective=(await client.query("INSERT INTO okr_objectives (cycle_id,title,category) VALUES ($1,'Learn','Study') RETURNING id",[cycle])).rows[0].id;
  const kr=(await client.query("INSERT INTO okr_key_results (objective_id,title,metric_type,due_date) VALUES ($1,'Project','boolean','2026-12-31') RETURNING id",[objective])).rows[0].id;
  assert.equal((await db.execute(checkInQuery("another",kr,1,"no",null))).rows.length,0);
  assert.equal((await db.execute(checkInQuery("owner",kr,2,"bad",null))).rows.length,0);
  assert.equal((await db.execute(checkInQuery("owner",kr,1,"done",null))).rows.length,1);
  assert.equal((await client.query("SELECT current_value FROM okr_key_results WHERE id=$1",[kr])).rows[0].current_value,1);
  assert.equal((await client.query("SELECT * FROM okr_check_ins")).rows.length,1);
  await client.query("UPDATE okr_cycles SET status='archived' WHERE id=$1",[cycle]);
  assert.equal((await db.execute(checkInQuery("owner",kr,0,"blocked",null))).rows.length,0);
});

test("CMS Markdown sanitizer preserves safe article structure and removes unsafe elements", async()=>{
  const {unified}=await import("unified");
  const {default:parse}=await import("remark-parse");
  const {default:rehype}=await import("remark-rehype");
  const {default:raw}=await import("rehype-raw");
  const {default:sanitize}=await import("rehype-sanitize");
  const {cmsSchema}=await import("../lib/cms/markdown-schema.ts");
  const pipeline=unified().use(parse).use(rehype,{allowDangerousHtml:true}).use(raw).use(sanitize,cmsSchema);
  const tree=await pipeline.run(pipeline.parse("<details open><summary>Read</summary><p>Safe</p></details>\n\n<script>unsafe</script>\n\n<img src=\"/images/a.png\" alt=\"Image\" onerror=\"unsafe\">"));
  const all=[];
  function walk(node){all.push(node);for(const child of node.children??[])walk(child);}
  walk(tree);
  assert.ok(all.some(n=>n.tagName==="details"));
  assert.ok(all.some(n=>n.tagName==="summary"));
  assert.ok(all.some(n=>n.tagName==="img"&&n.properties.src==="/images/a.png"));
  assert.equal(all.some(n=>n.tagName==="script"),false);
  assert.equal(all.some(n=>n.properties&&Object.keys(n.properties).some(key=>key.toLowerCase().startsWith("on"))),false);
});
