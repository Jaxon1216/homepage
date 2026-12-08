import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import ts from "typescript";

const route = new URL("../app/api/admin/okr/export/route.ts", import.meta.url);
const { outputText } = ts.transpileModule(readFileSync(route, "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
});
const load = compileFunction(outputText, ["require", "exports"]);

function exportRequest(admin, service, query = "") {
  const bindings = { "@/lib/auth": { getAdmin: async () => admin }, "@/lib/services/okr": service };
  const routeExports = {};
  load(name => bindings[name], routeExports);
  return routeExports.GET(new Request("http://localhost/api/admin/okr/export" + query));
}

test("full OKR export includes independent goals and their history alongside existing cycles", async () => {
  const grouped = { cycle: { id: "c1" }, objectives: [{ id: "o1" }], reviews: [{ id: "r1" }] };
  const standalone = { objective: { id: "o2" }, cycle: null, keyResults: [{ id: "k1" }], checkIns: [{ value: 3 }] };
  const service = {
    listCycles(owner) { assert.equal(owner, "owner"); return [grouped.cycle]; },
    cycleDetail(owner, id) { assert.equal(owner, "owner"); assert.equal(id, "c1"); return grouped; },
    listStandaloneObjectiveDetails(owner) { assert.equal(owner, "owner"); return [standalone]; },
  };
  const response = await exportRequest({ id: "owner" }, service);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const data = await response.json();
  assert.deepEqual(data.cycles, [grouped]);
  assert.deepEqual(data.standaloneObjectives, [standalone]);
});

test("export of one cycle does not read independent goals, and an anonymous export is denied", async () => {
  const cycle = { cycle: { id: "c1" } };
  const service = { cycleDetail(owner, id) { return owner === "owner" && id === "c1" ? cycle : null; } };
  const response = await exportRequest({ id: "owner" }, service, "?cycleId=c1");
  const data = await response.json();
  assert.deepEqual(data.cycles, [cycle]);
  assert.equal(data.standaloneObjectives, undefined);
  assert.equal((await exportRequest({ id: "another" }, service, "?cycleId=c1")).status, 404);
  assert.equal((await exportRequest(null, {})).status, 401);
});
