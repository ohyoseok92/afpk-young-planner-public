import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const data = JSON.parse(readFileSync(join(root, "data", "reviewed-policy-evidence.json"), "utf8"));
if (data.reviewLevel !== "source_excerpt_checked" || data.ruleApproval !== "none" ||
    new Set(data.records.map(item => item.id)).size !== data.records.length ||
    data.records.some(item => !item.url.startsWith("https://") || !item.claims?.length ||
      !/^[a-f0-9]{64}$/.test(item.snapshotSha256))) {
  throw new Error("검토된 정책 증거의 형식이 올바르지 않습니다.");
}
writeFileSync(join(root, "src", "policy-evidence.mjs"),
  `// Generated from data/reviewed-policy-evidence.json.\nexport const policyEvidence = ${JSON.stringify(data)};\n`, "utf8");
writeFileSync(join(root, "dist", "policy-evidence.js"),
  `// Generated from data/reviewed-policy-evidence.json.\nwindow.policyEvidence = ${JSON.stringify(data)};\n`, "utf8");
console.log(`검토된 정책 ${data.records.length}건의 검색 자료 생성 완료`);
