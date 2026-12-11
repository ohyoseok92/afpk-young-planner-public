import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const snapshot = JSON.parse(readFileSync(new URL("../dist/market-model.json", import.meta.url), "utf8"));
const tickers = snapshot.assets.map(asset => asset.ticker);
assert.equal(tickers.length, 4);
assert.ok(snapshot.sample.months >= 48);
assert.match(snapshot.sample.sha256, /^[a-f0-9]{64}$/);
assert.equal(snapshot.annualCovariance.length, 4);
for (const [name, weights] of Object.entries(snapshot.weights)) {
  assert.deepEqual(Object.keys(weights), tickers, `${name} 종목 순서`);
  assert.ok(Math.abs(Object.values(weights).reduce((a,b)=>a+b,0)-1)<.00001, `${name} 비중 합계`);
  assert.ok(Object.values(weights).every(w=>w>=0&&w<=1), `${name} 비중 범위`);
}
for (let i=0;i<4;i++) for(let j=0;j<4;j++) {
  assert.ok(Number.isFinite(snapshot.annualCovariance[i][j]));
  assert.ok(Math.abs(snapshot.annualCovariance[i][j]-snapshot.annualCovariance[j][i])<1e-6);
}
assert.ok(snapshot.walkForward.results["HRP 연간"]);
assert.ok(snapshot.walkForward.results["HRP 5% 밴드"]);
assert.equal(snapshot.assumptions.taxRate, 0);
assert.equal(snapshot.walkForward.sensitivity.length, 5);
const validation = JSON.parse(readFileSync(new URL("../dist/model-validation.json", import.meta.url), "utf8"));
assert.equal(validation.marketSnapshotSha256, snapshot.sample.sha256);
assert.deepEqual(validation.stress.map(item => item.months), [12, 3, 12]);
assert.ok(validation.proxyMap.every(item => item.url.startsWith("https://")));
assert.ok(validation.stress.every(item => Object.values(item.portfolios).every(value =>
  Number.isFinite(value.return) && Number.isFinite(value.maxDrawdown))));
console.log("공개 가격 스냅샷·비중·공분산·백테스트 검증 완료");
