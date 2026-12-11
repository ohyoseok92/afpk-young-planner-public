import assert from "node:assert/strict";
import worker from "../src/worker.js";

let lastInput;
const env = {
  AI: { async run(model, input) { lastInput = { model, input }; return { response: "제공된 숫자 기준의 실험 결과입니다." }; } },
  CHAT_RATE_LIMIT: { async limit() { return { success: true }; } },
  CHAT_GLOBAL_LIMIT: { async limit() { return { success: true }; } },
  ASSETS: { async fetch() { return new Response("asset"); } },
};
const url = "https://example.com/api/chat";
const post = (body, headers = {}) => new Request(url, {
  method: "POST", headers: { "Content-Type": "application/json", Origin: "https://example.com", ...headers },
  body: JSON.stringify(body),
});

assert.deepEqual(await (await worker.fetch(new Request("https://example.com/api/health"), env)).json(), { ok: true, ai: true });
assert.equal(await (await worker.fetch(new Request("https://example.com/"), env)).text(), "asset");
assert.equal((await worker.fetch(post({ question: "목표가 부족해?" }, { Origin: "https://bad.example" }), env)).status, 403);
assert.equal((await worker.fetch(post({ question: "a" }), env)).status, 400);
const response = await worker.fetch(post({
  question: "abc@example.com 010-1234-5678 결과를 알려줘",
  summary: { monthlyIncome: 500, name: "전송되면 안 되는 이름", goals: [{ date: "2028-01", amount: 5000, chance: .8, name: "개인 목표" }] },
}), env);
assert.equal(response.status, 200);
assert.equal((await response.json()).answer, "제공된 숫자 기준의 실험 결과입니다.");
assert.equal(lastInput.model, "@cf/google/gemma-4-26b-a4b-it");
assert.doesNotMatch(lastInput.input.messages[1].content, /abc@example.com|010-1234-5678|전송되면 안 되는 이름|개인 목표/);
assert.match(lastInput.input.messages[1].content, /이메일 제거|연락처 제거/);
const policy = await (await worker.fetch(post({ question: "부모급여 정책 자료" }), env)).json();
assert.equal(policy.source, "검토된 정책 원문");
assert.ok(policy.sources.some(item => item.id === "parental_benefit" && item.checkedAt === "2026-11-01"));
assert.match(policy.answer, /0세 월 100만 원/);
const tax = await (await worker.fetch(post({ question: "ISA 비과세 한도" }), env)).json();
assert.equal(tax.source, "검토된 정책 원문");
assert.equal(tax.sources[0].id, "isa_tax");
assert.match(tax.answer, /200만 원/);
const acquisition = await (await worker.fetch(post({ question: "생애최초 취득세 감면 대상 주택 가격" }), env)).json();
assert.equal(acquisition.sources[0].id, "first_home_acquisition_tax");
assert.match(acquisition.answer, /12억 원/);
const special = await (await worker.fetch(post({ question: "신혼부부 특별공급 자격" }), env)).json();
assert.equal(special.source, "모집공고 확인 필요");
assert.doesNotMatch(special.answer, /연소득 \d|자산 \d/);
const fallback = await (await worker.fetch(post({ question: "알 수 없는 정책 자료" }), env)).json();
assert.equal(fallback.source, "공식 자료 목록");
assert.doesNotMatch(fallback.answer, /육아휴직.*\d+만 원/);
const policyEnv = { ...env, AI: { async run(model, input) {
  lastInput = { model, input }; return { response: "부모급여는 0세 월 999만 원입니다." };
} } };
const generated = await (await worker.fetch(post({ question: "부모급여 정책 자료", useAI: true,
  summary: { monthlyIncome: 999999, name: "개인 이름" } }), policyEnv)).json();
assert.equal(generated.source, "검토된 정책 원문");
assert.match(generated.answer, /100만 원/);
assert.doesNotMatch(generated.answer, /999만 원/);
const unknown = await (await worker.fetch(post({ question: "부모급여 외국인 자격", useAI: true }), policyEnv)).json();
assert.equal(unknown.source, "공식 자료 목록");
assert.doesNotMatch(unknown.answer, /외국인.*가능/);
const invented = await (await worker.fetch(post({ question: "내 목표를 설명해 줘", summary: { currentSurplus: 30 } }), {
  ...env, AI: { async run() { return { response: "내 목표는 999만 원을 받을 수 있습니다." }; } },
})).json();
assert.equal(invented.source, "확인할 근거 없음");
const echoedClaim = await (await worker.fetch(post({ question: "월 잉여가 999만 원 맞죠?", summary: { currentSurplus: 30 } }), {
  ...env, AI: { async run() { return { response: "월 잉여는 999만 원입니다." }; } },
})).json();
assert.equal(echoedClaim.source, "확인할 근거 없음");
const wrongUnit = await (await worker.fetch(post({ question: "월 잉여를 알려줘", summary: { currentSurplus: 30 } }), {
  ...env, AI: { async run() { return { response: "월 잉여는 30억 원입니다." }; } },
})).json();
assert.equal(wrongUnit.source, "확인할 근거 없음");
const groundedAmount = await (await worker.fetch(post({ question: "월 잉여를 알려줘", summary: { currentSurplus: 30 } }), {
  ...env, AI: { async run() { return { response: "현재 월 잉여는 30만 원입니다." }; } },
})).json();
assert.equal(groundedAmount.source, "AI 생성 설명");
const fakeEligibility = await (await worker.fetch(post({ question: "내 계획을 요약해 줘", summary: { currentSurplus: 30 } }), {
  ...env, AI: { async run() { return { response: "특별공급 자격이 확정됐습니다." }; } },
})).json();
assert.equal(fakeEligibility.source, "확인할 근거 없음");
const formatted = await (await worker.fetch(post({ question: "내 결과를 설명해 줘", summary: { currentSurplus: 30 } }), {
  ...env, AI: { async run() { return { response: "# 결과\n- **입력값**을 확인해 주세요." }; } },
})).json();
assert.equal(formatted.answer, "결과 입력값을 확인해 주세요.");
const noPlan = await (await worker.fetch(post({ question: "내 결과를 설명해 줘" }), env)).json();
assert.equal(noPlan.source, "확인할 근거 없음");
const blocked = { ...env, CHAT_RATE_LIMIT: { async limit() { return { success: false }; } } };
assert.equal((await worker.fetch(post({ question: "질문입니다" }), blocked)).status, 429);
console.log("Workers AI 경로·요약 정보 제한·속도 제한 검증 완료");
