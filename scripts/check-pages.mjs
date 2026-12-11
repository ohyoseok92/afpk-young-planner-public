import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pages = ["index.html", "plan.html", "results.html", "sources.html"];
let expectedIds;
let assetReferences;
for (const page of pages) {
  const html = readFileSync(join(root, "dist", page), "utf8");
  const pageName = page === "index.html" ? "home" : page.replace(".html", "");
  if (!html.includes(`<body data-page="${pageName}">`)) throw new Error(`${page}: 페이지 표식이 다릅니다.`);
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  const unique = new Set(ids);
  if (ids.length !== unique.size) throw new Error(`${page}: 중복 ID가 있습니다.`);
  const references = [html.match(/href="(\.\/product\.css\?v=[^"]+)"/)?.[1], html.match(/src="(\.\/app\.js\?v=[^"]+)"/)?.[1]];
  if (references.some((reference) => !reference) || (assetReferences && references.some((reference, index) => reference !== assetReferences[index]))) {
    throw new Error(`${page}: CSS/JS 버전이 다릅니다.`);
  }
  if (expectedIds && (expectedIds.size !== unique.size || [...expectedIds].some((id) => !unique.has(id)))) {
    throw new Error(`${page}: 공통 입력/출력 ID가 다릅니다.`);
  }
  expectedIds = unique;
  assetReferences = references;
  console.log(`${page}: ${ids.length}개 ID 확인`);
}
