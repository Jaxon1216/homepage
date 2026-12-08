import assert from "node:assert/strict";
import test from "node:test";
import { completeMonthsInCycle, formatOkrRange } from "../components/admin/okr-months.ts";
import { progressForKeyResults } from "../lib/cms/okr.ts";

test("OKR dates show whole months compactly and preserve historical partial dates", () => {
  assert.equal(formatOkrRange("2028-02-01", "2028-02-29"), "2028-02");
  assert.equal(formatOkrRange("2026-11-01", "2027-03-31"), "2026-11 ～ 2027-03");
  assert.equal(formatOkrRange("2026-11-18", "2027-03-05"), "2026-11-18 ～ 2027-03-05");
});

test("objective month inputs only allow complete months inside their parent cycle", () => {
  assert.deepEqual(completeMonthsInCycle("2026-12-15", "2027-03-07"), { first: "2027-01", last: "2027-02" });
  assert.deepEqual(completeMonthsInCycle("2028-02-01", "2028-02-29"), { first: "2028-02", last: "2028-02" });
  assert.equal(completeMonthsInCycle("2028-02-01", "2028-02-28"), null);
  assert.equal(completeMonthsInCycle("2028-02-13", "2028-03-04"), null);
});

test("goal progress excludes archived key results and preserves numeric and completion metrics", () => {
  const numeric = { metricType: "number", baselineValue: 8, targetValue: 0, currentValue: 4, archived: false };
  const completed = { metricType: "boolean", baselineValue: 0, targetValue: 1, currentValue: 1, archived: false };
  const archived = { ...completed, currentValue: 0, archived: true };
  assert.equal(progressForKeyResults([numeric, completed, archived]), 75);
  assert.equal(progressForKeyResults([archived]), null);
});
