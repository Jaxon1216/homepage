import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { compileFunction } from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { serializeInitialKeyResults } from "../components/admin/okr-form-data.ts";

test("an objective can be submitted before adding any key results", () => {
  assert.equal(serializeInitialKeyResults(new FormData()), "[]");
});

test("the form can retry a lost creation response with the same ID until a successful remount", async () => {
  const received = [];
  const send = async (operation, state, data) => {
    assert.equal(operation, "createOkr");
    received.push({ id: data.get("requestId"), title: data.get("title") });
    if (received.length === 1) throw new TypeError("Failed to fetch");
    return { ok: true, message: "已保存。" };
  };
  const file = new URL("../components/admin/CreateOkrForm.tsx", import.meta.url);
  const require = createRequire(file);
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  let submit;
  const bindings = {
    "@/actions/okr": { mutateOkr: send },
    "@/lib/cms/months.mjs": require("../../lib/cms/months.mjs"),
    "./ActionForm": { ActionForm: props => { submit = props.action; return null; } },
    "./KeyResultFields": { KeyResultFields: () => null },
    "./OkrMonthFields": { MonthInputs: () => null },
    "./okr-form-data": { serializeInitialKeyResults },
  };
  const moduleExports = {};
  compileFunction(outputText, ["require", "exports"])(name => bindings[name] ?? require(name), moduleExports);
  const mount = () => renderToStaticMarkup(createElement(moduleExports.CreateOkrForm, { currentMonth: "2027-01" }));
  const fields = new FormData();
  fields.set("title", "写作");
  const initial = { ok: false, message: "" };
  mount();
  const failed = await submit(initial, fields);
  assert.equal(failed.ok, false);
  assert.match(failed.message, /重试/);
  assert.equal((await submit(failed, fields)).ok, true);
  assert.match(received[0].id, /^[0-9a-f-]{36}$/i);
  assert.deepEqual(received[1], received[0]);
  mount();
  await submit(initial, fields);
  assert.notEqual(received[2].id, received[0].id);
});

test("serializes remaining KR rows in order after removing a middle row", () => {
  const form = new FormData();
  for (const [id, values] of [
    ["0", { title: "读书", metricType: "number", unit: "本", baselineValue: "1", targetValue: "4.5", dueDate: "" }],
    ["2", { title: "完成展示", metricType: "boolean", dueDate: "2027-01-26" }],
  ]) {
    form.append("krRow", id);
    for (const [field, value] of Object.entries(values)) form.set(`kr.${id}.${field}`, value);
  }
  assert.deepEqual(JSON.parse(serializeInitialKeyResults(form)), [
    { title: "读书", metricType: "number", unit: "本", baselineValue: 1, targetValue: 4.5, dueDate: "" },
    { title: "完成展示", metricType: "boolean", unit: "", baselineValue: 0, targetValue: 1, dueDate: "2027-01-26" },
  ]);
});
