import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { readMigrationFiles } from "drizzle-orm/migrator";

const migrations = readMigrationFiles({ migrationsFolder: "./drizzle" });
async function apply(client, migrations) {
  for (const migration of migrations) {
    await client.transaction(async tx => {
      for (const statement of migration.sql) await tx.exec(statement);
    });
  }
}
async function example(client, type, start, end) {
  await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', ["owner", "Owner", "owner@example.invalid"]);
  const [cycle] = (await client.query(
    "INSERT INTO okr_cycles (owner_id,title,period_type,start_date,end_date) VALUES ('owner','Cycle',$1,$2,$3) RETURNING id",
    [type, start, end],
  )).rows;
  const [objective] = (await client.query(
    "INSERT INTO okr_objectives (cycle_id,title,category) VALUES ($1,'Objective','Study') RETURNING id", [cycle.id],
  )).rows;
  return { cycleId: cycle.id, objectiveId: objective.id };
}
function addKr(client, objectiveId, dueDate) {
  return client.query("INSERT INTO okr_key_results (objective_id,title,metric_type,due_date) VALUES ($1,'KR','boolean',$2) RETURNING id", [objectiveId, dueDate]);
}
function setMonths(client, objectiveId, start, end) {
  return client.query("UPDATE okr_objectives SET start_date=$2, end_date=$3 WHERE id=$1", [objectiveId, start, end]);
}
const rangeError = { code: "23514" };

test("legacy arbitrary-day cycles and inherited objectives retain their original dates across upgrade", async t => {
  const client = new PGlite();
  t.after(() => client.close());
  await apply(client, migrations.slice(0, 3));
  const { cycleId, objectiveId } = await example(client, "quarter", "2027-01-17", "2027-03-09");
  await addKr(client, objectiveId, "2027-01-17");
  await apply(client, migrations.slice(3));
  const fields = await client.query("SELECT column_name FROM information_schema.columns WHERE table_name='okr_objectives' AND column_name IN ('start_date','end_date')");
  assert.equal(fields.rows.length, 2, "objectives can inherit or store a month window");
  const row = (await client.query("SELECT start_date::text, end_date::text, period_type FROM okr_cycles WHERE id=$1", [cycleId])).rows[0];
  assert.deepEqual(row, { start_date: "2027-01-17", end_date: "2027-03-09", period_type: "quarter" });
  assert.deepEqual((await client.query("SELECT start_date,end_date FROM okr_objectives WHERE id=$1", [objectiveId])).rows[0],
    { start_date: null, end_date: null });
  await client.query("UPDATE okr_cycles SET title='Renamed' WHERE id=$1", [cycleId]);
  await addKr(client, objectiveId, "2027-03-09");
  await assert.rejects(addKr(client, objectiveId, "2027-03-10"), rangeError);
  await assert.rejects(setMonths(client, objectiveId, "2027-01-01", "2027-01-31"), rangeError);
});

test("cycle and objective ranges keep archived KRs and reviews inside their effective parent", async t => {
  const client = new PGlite();
  t.after(() => client.close());
  await apply(client, migrations);
  const { cycleId, objectiveId } = await example(client, "multi_month", "2027-12-01", "2028-03-31");
  const shrink = (start, end) => client.query("UPDATE okr_cycles SET start_date=$2,end_date=$3 WHERE id=$1", [cycleId, start, end]);
  const review = (start, end) => client.query("INSERT INTO okr_reviews (cycle_id,period_start,period_end,summary) VALUES ($1,$2,$3,'Review')", [cycleId, start, end]);
  await assert.rejects(addKr(client, objectiveId, "2028-04-01"), rangeError);
  await assert.rejects(setMonths(client, objectiveId, null, "2028-02-29"), rangeError);
  await assert.rejects(setMonths(client, objectiveId, "2028-02-01", null), rangeError);
  await assert.rejects(setMonths(client, objectiveId, "2028-01-02", "2028-02-29"), rangeError);
  await assert.rejects(setMonths(client, objectiveId, "2028-01-01", "2028-02-28"), rangeError);
  await assert.rejects(setMonths(client, objectiveId, "2028-02-01", "2028-01-31"), rangeError);
  await setMonths(client, objectiveId, "2028-01-01", "2028-02-29");
  await assert.rejects(shrink("2028-02-01", "2028-03-31"), rangeError); // explicit O only, no KR yet
  await assert.rejects(addKr(client, objectiveId, "2027-12-31"), rangeError);
  const [{ id: krId }] = (await addKr(client, objectiveId, "2028-02-29")).rows;
  await client.query("UPDATE okr_key_results SET archived=true WHERE id=$1", [krId]);
  await assert.rejects(client.query("UPDATE okr_key_results SET due_date='2028-03-01' WHERE id=$1", [krId]), rangeError);
  await assert.rejects(setMonths(client, objectiveId, "2028-01-01", "2028-01-31"), rangeError);
  await setMonths(client, objectiveId, null, null);
  await assert.rejects(shrink("2027-12-01", "2028-01-31"), rangeError); // inherited O with archived KR
  await addKr(client, objectiveId, "2027-12-01");
  await assert.rejects(review("2028-03-01", "2028-04-01"), rangeError);
  await review("2028-03-01", "2028-03-31");
  await assert.rejects(shrink("2027-12-01", "2028-02-29"), rangeError);
  await shrink("2027-11-01", "2028-04-30");
});
