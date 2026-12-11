import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const goalValue=readFileSync(new URL("../dist/goal-value.js",import.meta.url),"utf8");
const app=readFileSync(new URL("../dist/app.js",import.meta.url),"utf8");
const core=app.slice(0,app.indexOf("function update()"));
const planner=runInNewContext(`${goalValue}\n${core}\nglobalThis.fixture={plan:examplePlan,result:simulate(examplePlan)};fixture`,
  {document:{body:{dataset:{page:"plan"}}},window:{}});
let definition;
const pdfWindow={policyCatalog:{records:[]},pdfMake:{createPdf(value){definition=value;return {download(_name,callback){callback?.();}}}}};
const pdfScript=readFileSync(new URL("../dist/report-pdf.js",import.meta.url),"utf8");
runInNewContext(pdfScript,{window:pdfWindow,document:{getElementById(){return null;}},location:{origin:"https://example.com"}});
pdfWindow.downloadPlannerPdf(planner.plan,planner.result,()=>{},"sample");
assert.ok(definition?.content?.length);
assert.doesNotMatch(JSON.stringify(definition),/엑셀|노션 연결|현금흐름표|#REF!/);
const publicPage=readFileSync(new URL("../dist/results.html",import.meta.url),"utf8");
assert.doesNotMatch(publicPage,/엑셀|excel-reconciliation|workbook-case\.js/);
console.log("PDF sample report generated");
