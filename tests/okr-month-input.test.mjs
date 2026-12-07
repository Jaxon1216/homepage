import test from "node:test";
import assert from "node:assert/strict";
import * as inputs from "../lib/validations/okr.ts";

const title = "学习计划";
const objective = { title, cycleId: "c95fb4ff-5769-40ba-a18b-0b88a690a031", category: "学习" };

test("cycles cover all selected calendar months, including leap days and year boundaries", () => {
  for (const [startMonth, endMonth, endDate, periodType] of [
    ["2028-02", "2028-02", "2028-02-29", "month"],
    ["2026-12", "2027-02", "2027-02-28", "multi_month"],
    ["2027-04", "2027-06", "2027-06-30", "quarter"],
    ["2026-07", "2027-10", "2027-10-31", "multi_month"],
  ]) {
    assert.deepEqual(inputs.cycleInput.parse({ title, startMonth, endMonth }), {
      title, startDate: startMonth + "-01", endDate, periodType,
    });
  }
});

test("cycle creation rejects missing, invalid or reversed month ranges", () => {
  for (const [startMonth, endMonth] of [
    [undefined, undefined], ["2026-05", ""], ["2026-00", "2026-05"], ["2026-05", "2026-13"],
    ["0000-01", "0000-04"], ["2026-02-01", "2026-03"], ["2026-10", "2026-02"],
  ]) {
    assert.equal(inputs.cycleInput.safeParse({ title, startMonth, endMonth }).success, false);
  }
});

test("editing a legacy cycle can keep its exact dates by submitting only its title", () => {
  assert.deepEqual(inputs.editCycleInput.parse({ title }), { title });
  for (const range of [{ startMonth: "2026-11" }, { startMonth: "", endMonth: "" }, { startMonth: "2026-12", endMonth: "2026-05" }]) {
    assert.equal(inputs.editCycleInput.safeParse({ title, ...range }).success, false);
  }
});

test("an objective can inherit its cycle or select its own complete months", () => {
  for (const range of [{}, { startMonth: "", endMonth: "" }]) {
    const row = inputs.objectiveInput.parse({ ...objective, ...range });
    assert.deepEqual([row.startDate, row.endDate], [null, null]);
  }
  const explicit = inputs.objectiveInput.parse({ ...objective, startMonth: "2027-12", endMonth: "2028-02" });
  assert.deepEqual([explicit.startDate, explicit.endDate], ["2027-12-01", "2028-02-29"]);
  for (const range of [{ startMonth: "2027-01" }, { endMonth: "2027-01" }, { startMonth: "2027-04", endMonth: "2027-01" }]) {
    assert.equal(inputs.objectiveInput.safeParse({ ...objective, ...range }).success, false);
  }
});
