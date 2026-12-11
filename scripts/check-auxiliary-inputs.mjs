import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const app = readFileSync(new URL("../dist/app.js", import.meta.url), "utf8");
const goalValue = readFileSync(new URL("../dist/goal-value.js", import.meta.url), "utf8");
const engine = runInNewContext(`${goalValue}\n${app.slice(0, app.indexOf("function update()"))}\n({examplePlan,simulate})`, {
  document: { body: { dataset: { page: "results" } } },
});
const pdfSource = readFileSync(new URL("../dist/report-pdf.js", import.meta.url), "utf8");

function pdfText(housingStatus, investmentShortfallMonths = 0) {
  const plan = JSON.parse(JSON.stringify(engine.examplePlan));
  plan.fields.housingStatus = housingStatus;
  const result = engine.simulate(plan);
  result.investmentShortfallMonths = investmentShortfallMonths;
  let definition;
  const browser = {
    pdfMake: { createPdf(value) { definition = value; return { download() {} }; } },
    policyCatalog: { records: [] },
  };
  runInNewContext(pdfSource, {
    window: browser,
    document: { getElementById() { return null; } },
    location: { origin: "https://example.test" },
    Intl,
  });
  browser.downloadPlannerPdf(plan, result, () => {}, "user");
  return JSON.stringify(definition);
}

assert.match(pdfText("lease"), /2인 가구 · 전세/);
assert.match(pdfText("owned"), /2인 가구 · 자가/);
assert.match(pdfText("rent"), /이름·나이·지역은 현재 브라우저/);
assert.match(pdfText("rent"), /계획상 이체 후 현금 잉여/);
assert.match(pdfText("rent", 2), /실행하지 못한 달이 2개월/);

const advanced = readFileSync(new URL("../dist/advanced.js", import.meta.url), "utf8");
const compare = advanced.slice(advanced.indexOf("  function compareScenario()"), advanced.indexOf("  function riskCard("));
const plan = JSON.parse(JSON.stringify(engine.examplePlan));
plan.fields.startMonth = "2026-11";
plan.events = [];
plan.goals = [{ name: "끝월 목표", category: "other", priority: 1, date: "2056-10", amount: 0.1, type: "spend" }];
const result = engine.simulate(plan);
const values = { "research-goal": "0", "research-delay": "12", "research-target": "0.8", "research-flow": "0" };
const output = { textContent: "", innerHTML: "" };
let attempted = 0;
let modifiedAmount;
const browser = { runPlannerScenario(changed) { attempted++; modifiedAmount = changed.goals[0].amount; return engine.simulate(changed); } };
const context = {
  plan, result, window: browser,
  document: { getElementById(id) { return id === "research-scenario-result" ? output : { value: values[id] }; } },
  num: value => Number(value) || 0,
  monthNumber: value => Number(value.slice(0, 4)) * 12 + Number(value.slice(5)) - 1,
  monthText: value => `${Math.floor(value / 12)}-${String(value % 12 + 1).padStart(2, "0")}`,
  clone: value => JSON.parse(JSON.stringify(value)),
  money: value => `${Math.round(value).toLocaleString("ko-KR")}만 원`,
  safe: value => String(value),
};
runInNewContext(`${compare}\ncompareScenario()`, context);
assert.match(output.textContent, /30년 이내/);
assert.equal(attempted, 0);

values["research-delay"] = "0";
runInNewContext(`${compare}\ncompareScenario()`, context);
assert.equal(attempted, 1);
assert.ok(Math.abs(modifiedAmount - 0.08) < 1e-9);
assert.match(output.innerHTML, /변경한 경우/);

console.log("PDF 주거 표시와 목표 대안 입력 경계 검증 완료");
