import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { policyCatalog, verifiedPolicies } from "../src/policy-catalog.mjs";

const published = JSON.parse(readFileSync(new URL("../dist/policy-catalog.json", import.meta.url), "utf8"));
assert.deepEqual(published, policyCatalog);
assert.equal(new Set(policyCatalog.records.map(item => item.id)).size, policyCatalog.records.length);
assert.ok(policyCatalog.records.every(item => item.url.startsWith("https://")));
assert.ok(verifiedPolicies("육아휴직급여").some(item => item.id === "parental-leave"));
assert.ok(verifiedPolicies("신혼부부 전세자금").some(item => item.id === "housing-loan"));
assert.ok(verifiedPolicies("아무 질문").every(item => item.checkedAt));
console.log("정책 목록·출처·점검일 검증 완료");
