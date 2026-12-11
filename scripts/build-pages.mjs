import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { policyCatalog } from "../src/policy-catalog.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
if (new Set(policyCatalog.records.map(record => record.id)).size !== policyCatalog.records.length ||
    policyCatalog.records.some(record => !record.url.startsWith("https://") || !record.category || !record.title)) {
  throw new Error("정책 출처 목록의 ID·URL·분류를 확인해 주세요.");
}
writeFileSync(join(root, "dist", "policy-catalog.json"), JSON.stringify(policyCatalog, null, 2) + "\n", "utf8");
writeFileSync(join(root, "dist", "policy-catalog.js"), `window.policyCatalog = ${JSON.stringify(policyCatalog)};\n`, "utf8");
const source = readFileSync(join(root, "dist", "index.html"), "utf8");
if (!source.includes('<body data-page="home">') || !source.includes("<title>영플래너 | 홈</title>")) {
  throw new Error("홈 문서의 페이지 표식이 없습니다.");
}
for (const [page, filename, title] of [
  ["plan", "plan.html", "계획 만들기"],
  ["results", "results.html", "결과 보기"],
  ["sources", "sources.html", "제도와 근거"],
]) {
  const pdfScripts = page === "results"
    ? '<script src="./vendor/pdfmake.min.js?v=0.2.23" defer></script>\n  <script src="./report-pdf.js?v=20261114b" defer></script>\n  <script src="./advanced.js?v=20261114b" defer></script>\n  <script src="./team-simulations-core.js?v=20261114b" defer></script>\n  <script src="./team-simulations.js?v=20261114b" defer></script>'
    : "";
  const html = source.replace('<body data-page="home">', `<body data-page="${page}">`)
    .replace("<title>영플래너 | 홈</title>", `<title>영플래너 | ${title}</title>`)
    .replace("  <!-- results-pdf-scripts -->", pdfScripts ? `  ${pdfScripts}` : "");
  writeFileSync(join(root, "dist", filename), html, "utf8");
}
