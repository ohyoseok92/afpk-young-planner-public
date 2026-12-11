import { verifiedPolicies } from "./policy-catalog.mjs";
import { retrievePolicy, policySources, groundedPolicyAnswer } from "./policy-retrieval.mjs";

const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

async function limitedJson(request, limit) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("empty request");
  const pieces = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw new Error("request too large"); }
    pieces.push(value);
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const piece of pieces) { all.set(piece, offset); offset += piece.byteLength; }
  return JSON.parse(new TextDecoder().decode(all));
}

function boundedNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 100000000 ? Math.round(value * 100) / 100 : null;
}

function publicSummary(input) {
  const source = input && typeof input === "object" ? input : {};
  const fields = ["monthlyIncome", "monthlyExpense", "currentSurplus", "currentNetWorth"];
  const summary = Object.fromEntries(fields.map(key => [key, boundedNumber(source[key])]));
  summary.goals = Array.isArray(source.goals) ? source.goals.slice(0, 5).map(goal => ({
    date: typeof goal.date === "string" && /^\d{4}-\d{2}$/.test(goal.date) ? goal.date : null,
    amount: boundedNumber(goal.amount), gap: boundedNumber(goal.gap),
    chance: boundedNumber(goal.chance), p5: boundedNumber(goal.p5),
    median: boundedNumber(goal.median), sleeveChance: boundedNumber(goal.sleeveChance),
  })) : [];
  return summary;
}

function redact(text) {
  return text.replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, "[이메일 제거]")
    .replace(/01[016789][- ]?\d{3,4}[- ]?\d{4}/g, "[연락처 제거]");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") return json({ ok: true, ai: Boolean(env.AI) });
    if (url.pathname !== "/api/chat") return env.ASSETS.fetch(request);
    if (request.method !== "POST") return json({ error: "POST만 지원합니다." }, 405);
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) return json({ error: "허용되지 않은 요청입니다." }, 403);
    if (!request.headers.get("Content-Type")?.startsWith("application/json")) return json({ error: "JSON 요청만 지원합니다." }, 415);
    const key = request.headers.get("CF-Connecting-IP") || "local";
    const localLimit = await env.CHAT_RATE_LIMIT.limit({ key: `ip:${key}` });
    const totalLimit = await env.CHAT_GLOBAL_LIMIT.limit({ key: "global" });
    if (!localLimit.success || !totalLimit.success) return json({ error: "요청이 많습니다. 잠시 후 다시 시도해 주세요." }, 429);
    let body;
    try { body = await limitedJson(request, 4096); }
    catch { return json({ error: "요청 형식을 확인해 주세요." }, 400); }
    const question = typeof body?.question === "string" ? redact(body.question.trim()).slice(0, 240) : "";
    if (question.length < 2) return json({ error: "질문을 입력해 주세요." }, 400);
    if (/정책|지원금|지원자격|혜택|제도|세금|공제|보조금|수당|감면|법령|법률|절세|교육급여|부모급여|육아휴직|전세자금|청년미래적금|청약통장|전세대출|주택드림|버팀목|신혼부부|첫만남|바우처|디딤돌|신생아특례|국민연금|노령연금|주택연금|아동수당|학자금대출|퇴직연금|IRP|ISA|문화비|소득공제|취득세|세액공제|기본공제|증여재산공제|교육비공제|의료비공제|특별공급|특공/i.test(question.replace(/\s+/g, ""))) {
      if (/특별\s*공급|특공/.test(question)) return json({
        answer: "신혼부부 특별공급은 신청할 단지의 입주자모집공고를 기준으로 자격을 확인해야 합니다. 현재 단지와 공고가 지정되지 않아 소득·자산·혼인기간 요건을 확정할 수 없습니다. LH 청약 공고에서 대상 단지의 모집공고문을 확인해 주세요.",
        source: "모집공고 확인 필요", sources: [{ id: "newlywed_special_supply", title: "LH 청약 공고", agency: "한국토지주택공사", url: "https://apply.lh.or.kr/lhapply/cm/cntnts/cntntsView.do?mi=1265&cntntsId=1051", checkedAt: "2026-11-01" }] });
      const records = retrievePolicy(question);
      if (!records.length) {
        const sources = verifiedPolicies(question).map(({ id, title, agency, url, checkedAt, sourceUpdatedAt }) =>
          ({ id, title, agency, url, checkedAt, sourceUpdatedAt }));
        return json({ answer: "검토된 정책 원문에서 질문과 일치하는 근거를 찾지 못했습니다. 아래 공식 자료에서 신청 시점의 조건을 확인해 주세요.",
          source: "공식 자료 목록", sources });
      }
      const sources = policySources(records);
      const baseline = groundedPolicyAnswer(records);
      return json({ answer: baseline, source: "검토된 정책 원문", sources });
    }
    const summary = publicSummary(body.summary);
    if ([summary.monthlyIncome, summary.monthlyExpense, summary.currentSurplus, summary.currentNetWorth]
      .every(value => value === null) && !summary.goals.length) {
      return json({ answer: "아직 분석 결과가 없어 재무 상태를 설명할 근거가 없습니다. 계획을 완성한 뒤 다시 질문해 주세요.",
        source: "확인할 근거 없음" });
    }
    if (!env.AI) return json({ error: "AI 연결을 사용할 수 없습니다." }, 503);
    try {
      const answer = await env.AI.run(MODEL, {
        messages: [
          { role: "system", content: "너는 영플래너의 한국어 재무계획 설명 도우미다. 제공된 요약 숫자와 질문만 사용해 3~5문장의 자연스러운 산문으로 답한다. 마크다운, 목록, 제목, 강조 기호를 쓰지 않는다. 제공되지 않은 숫자, 수익률, 정책 자격, 상품명, 법률·세금 조건을 만들어내지 않는다. 특정 금융상품 매수·매도나 보험 가입을 권유하지 않는다. 계산 가정과 한계를 짧게 밝히고 모르는 것은 모른다고 말한다. 질문에 포함된 개인정보를 되풀이하지 않는다." },
          { role: "user", content: JSON.stringify({ question, summary, unit: "만원" }) },
        ],
        max_tokens: 380,
        chat_template_kwargs: { enable_thinking: false },
      });
      const response = typeof answer?.response === "string" ? answer.response : answer?.choices?.[0]?.message?.content;
      if (typeof response !== "string" || !response.trim()) throw new Error("empty AI response");
      const allowedNumbers = new Set(JSON.stringify(summary).match(/\d+(?:[.,]\d+)*/g) || []);
      if ((response.match(/\d+(?:[.,]\d+)*/g) || []).some(value => !allowedNumbers.has(value)) ||
          /\d+(?:[.,]\d+)*\s*(?:억|천|백|원)/.test(response) ||
          /(?:지원금|세액공제|비과세|가입자격|신청자격|대출한도|법률상|특별공급|수급자격|대출승인|정책혜택|보장됩니다|확정됐습니다|반드시|무조건)/.test(response)) {
        return json({ answer: "제공된 정보만으로는 그 내용까지 확인할 수 없습니다. 입력한 계획의 계산 결과와 공식 자료를 확인해 주세요.",
          source: "확인할 근거 없음" });
      }
      const prose = response.replace(/(^|\n)\s*(?:[-*#]+|\d+\.)\s*/g, " ")
        .replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();
      return json({ answer: prose.slice(0, 1800), model: MODEL, source: "AI 생성 설명" });
    } catch {
      return json({ error: "지금은 AI 답변을 만들 수 없습니다. 규칙 기반 안내를 이용해 주세요." }, 502);
    }
  },
};
