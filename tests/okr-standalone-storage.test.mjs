import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { readMigrationFiles } from "drizzle-orm/migrator";

const migrations = readMigrationFiles({ migrationsFolder: "./drizzle" });

async function migrate(db, steps) {
  for (const step of steps) {
    await db.transaction(async tx => {
      for (const statement of step.sql) await tx.exec(statement);
    });
  }
}

async function prepare(t, steps) {
  const db = new PGlite();
  t.after(() => db.close());
  await migrate(db, steps);
  await db.exec(`INSERT INTO "user" (id, name, email) VALUES
    ('a', 'A', 'a@example.invalid'), ('b', 'B', 'b@example.invalid')`);
  return db;
}

test("upgrade retains grouped objectives, KRs and exact inherited dates; legacy writers inherit ownership", async t => {
  const db = await prepare(t, migrations.slice(0, 4));
  const [cycle] = (await db.query(`INSERT INTO okr_cycles (owner_id,title,period_type,start_date,end_date)
    VALUES ('a','Legacy','month','2027-03-10','2027-04-08') RETURNING id`)).rows;
  const grouped = () => db.query(`INSERT INTO okr_objectives (cycle_id,title,category)
    VALUES ($1,'Grouped','Study') RETURNING id`, [cycle.id]);
  const [objective] = (await grouped()).rows;
  const [kr] = (await db.query(`INSERT INTO okr_key_results (objective_id,title,metric_type,due_date)
    VALUES ($1,'Legacy KR','boolean','2027-04-08') RETURNING id`, [objective.id])).rows;

  await migrate(db, migrations.slice(4));
  const [row] = (await db.query(`SELECT o.owner_id, o.start_date, o.end_date,
      c.start_date::text AS inherited_start, c.end_date::text AS inherited_end, k.id AS kr
    FROM okr_objectives o JOIN okr_cycles c ON c.id=o.cycle_id JOIN okr_key_results k ON k.objective_id=o.id
    WHERE o.id=$1 AND c.id=$2`, [objective.id, cycle.id])).rows;
  assert.deepEqual(row, { owner_id: "a", start_date: null, end_date: null,
    inherited_start: "2027-03-10", inherited_end: "2027-04-08", kr: kr.id });

  const [legacyInsert] = (await grouped()).rows;
  assert.equal((await db.query("SELECT owner_id FROM okr_objectives WHERE id=$1", [legacyInsert.id])).rows[0].owner_id, "a");
  await assert.rejects(db.query("UPDATE okr_objectives SET owner_id='b' WHERE id=$1", [objective.id]), { code: "23503" });
  await assert.rejects(db.query("UPDATE okr_cycles SET owner_id='b' WHERE id=$1", [cycle.id]), { code: "23503" });
  await assert.rejects(db.query("UPDATE okr_objectives SET cycle_id=NULL WHERE id=$1", [objective.id]), { code: "23514" });
});

test("standalone objectives require an owner and whole months; all KR deadlines must stay within the objective", async t => {
  const db = await prepare(t, migrations);
  const insert = (owner, start, end) => db.query(`INSERT INTO okr_objectives (owner_id,title,category,start_date,end_date)
    VALUES ($1,'Standalone','Study',$2,$3) RETURNING id,cycle_id`, [owner, start, end]);
  const invalidRange = { code: "23514" };
  await assert.rejects(insert(null, "2027-12-01", "2028-02-29"), { code: "23502" });
  await assert.rejects(insert("missing", "2027-12-01", "2028-02-29"), { code: "23503" });
  for (const [start, end] of [[null, null], ["2027-12-01", null], [null, "2028-02-29"],
    ["2027-12-02", "2028-02-29"], ["2027-12-01", "2028-02-28"], ["2028-03-01", "2028-02-29"]]) {
    await assert.rejects(insert("a", start, end), invalidRange);
  }
  const [objective] = (await insert("a", "2027-12-01", "2028-02-29")).rows;
  assert.equal(objective.cycle_id, null);
  const addKr = due => db.query(`INSERT INTO okr_key_results (objective_id,title,metric_type,due_date)
    VALUES ($1,'KR','boolean',$2) RETURNING id`, [objective.id, due]);
  await addKr("2027-12-01");
  const [lastKr] = (await addKr("2028-02-29")).rows;
  await assert.rejects(addKr("2027-11-30"), invalidRange);
  await assert.rejects(addKr("2028-03-01"), invalidRange);
  await db.query("UPDATE okr_key_results SET archived=true WHERE id=$1", [lastKr.id]);
  await assert.rejects(db.query("UPDATE okr_key_results SET due_date='2028-03-01' WHERE id=$1", [lastKr.id]), invalidRange);
  await assert.rejects(db.query("UPDATE okr_objectives SET end_date='2028-01-31' WHERE id=$1", [objective.id]), invalidRange);
  await db.query("UPDATE okr_objectives SET end_date='2028-03-31' WHERE id=$1", [objective.id]);
  const [counts] = (await db.query("SELECT (SELECT count(*)::int FROM okr_cycles) AS cycles, count(*)::int AS krs FROM okr_key_results")).rows;
  assert.deepEqual(counts, { cycles: 0, krs: 2 });
});
