import { test } from "node:test";
import assert from "node:assert/strict";
import { keyResultProgress, objectiveProgress, localDate, dateWithin } from "../lib/cms/okr.ts";
import { keyResultInput,cycleInput,checkInInput,editKeyResultInput } from "../lib/validations/okr.ts";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { checkInQuery } from "../lib/cms/okr-queries.mjs";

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

test("rejects invalid OKR metrics, dates and evidence links",()=>{
  const base={objectiveId:"f01d9751-91c7-4596-b8c4-0fd75aa97792",title:"KR",metricType:"number",baselineValue:0,targetValue:0,dueDate:"2026-12-31"};
  assert.equal(keyResultInput.safeParse(base).success,false);
  assert.ok(keyResultInput.safeParse({...base,targetValue:1}).success);
  assert.ok(editKeyResultInput.safeParse({title:"Updated",unit:"",dueDate:"2026-12-31"}).success);
  assert.equal(cycleInput.safeParse({title:"Dec",periodType:"month",startDate:"2026-12-31",endDate:"2026-12-01"}).success,false);
  assert.equal(checkInInput.safeParse({keyResultId:base.objectiveId,value:1,evidenceUrl:"javascript:alert(1)"}).success,false);
});

test("apply migrations twice to embedded PostgreSQL; OKR check-in is atomic and guarded",async(t)=>{
  const client=new PGlite();t.after(()=>client.close());
  const db=drizzle(client);
  await migrate(db,{migrationsFolder:"./drizzle"});
  await migrate(db,{migrationsFolder:"./drizzle"}); // repeat-safe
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
