import { policyEvidence } from "./policy-evidence.mjs";

const normalize = value => String(value).toLowerCase().replace(/\s+/g, "");
const intentions = [
  [/한도|최대|상한|얼마|금액|지급액|지원액/, /금액|한도|지원|공제|기여금|납입/],
  [/조건|요건|자격|대상|누가|가능|나이|연령|몇\s*세|몇살|소득|무주택|혼인/, /대상|소득|자격|가입|요건/],
  [/신청|어디서|방법|절차/, /신청|방법|절차/],
  [/언제|기간|시기|기한|만료/, /기간|시기|기한|사용|수급|개시/],
  [/금리|이자/, /금리|이자/],
];
const questionWords = new Set(["정책", "자료", "소개", "내용", "특징", "기준", "알려", "알려줘", "알려주세요", "말해줘", "말해주세요", "주세요", "해줘", "대해", "설명",
  "자격", "대상", "금액", "한도", "최대", "언제", "받아", "받", "받나요", "어떻게", "어디서", "방법", "신청",
  "기간", "가능", "가격", "조건", "지급", "지원", "얼마", "나이", "연령", "몇살", "몇세", "될까요", "되나요",
  "있나요", "있어", "할까", "맞나요", "궁금해", "세", "살"]);

function detailWord(word) {
  return word.replace(/(?:받나요|하나요|해요|해줘|인가요|되나요|있나요|없나요|까지|부터|에서|으로|해|은|는|이|가|을|를|도|에|요)$/, "");
}

function identityScore(question, record, uniqueFragment) {
  const title = normalize(record.title);
  const aliases = record.aliases.filter(alias => normalize(alias).length >= 3);
  return (question.includes(title) ? 8 : 0) + (uniqueFragment && title.includes(uniqueFragment) ? 3 : 0) +
    aliases.reduce((score, alias) => score + (question.includes(normalize(alias)) ? 5 : 0), 0);
}

function claimScore(question, claim, words) {
  const topic = normalize(claim.topic);
  const statement = normalize(claim.statement);
  let score = topic.length > 1 && normalize(question).includes(topic) ? 6 : 0;
  for (const [queryPattern, topicPattern] of intentions) {
    if (queryPattern.test(question) && topicPattern.test(claim.topic)) score += 4;
  }
  for (const word of words) {
    if (word.length >= 2 && (topic.includes(word) || statement.includes(word))) score += 2;
  }
  return score;
}

export function retrievePolicy(question, limit = 3) {
  const q = normalize(question);
  const fragment = q.replace(/정책|자료|소개|내용|특징|알려|주세요|해줘/g, "");
  const uniqueFragment = fragment.length >= 3 &&
    policyEvidence.records.filter(record => normalize(record.title).includes(fragment)).length === 1 ? fragment : "";
  return policyEvidence.records.map(record => ({ record, identity: identityScore(q, record, uniqueFragment) }))
    .filter(item => item.identity > 0)
    .sort((a, b) => b.identity - a.identity)
    .slice(0, limit)
    .map(({ record }) => {
      const names = [record.title, ...record.aliases].map(normalize).sort((a, b) => b.length - a.length);
      const remaining = names.reduce((text, name) => text.replace(name, ""), q)
        .replace(uniqueFragment, "")
        .replace(/지원내용|지원정보/g, "")
        .replace(/정책|자료|소개|내용|특징|뭐|알려|주세요|해줘|대해|설명/g, "");
      const words = (question.toLowerCase().match(/[가-힣a-z]+|\d+[가-힣a-z%]*/g) || [])
        .filter(word => !names.some(name => name.includes(normalize(word))))
        .map(detailWord).filter(word => word.length >= 2 && !questionWords.has(word));
      const unknownDetail = words.some(word =>
        !record.claims.some(claim => normalize(claim.topic).includes(word) || normalize(claim.statement).includes(word)));
      if (unknownDetail) return { ...record, claims: [] };
      const ranked = record.claims.map(claim => ({ claim, score: claimScore(remaining, claim, words) }))
        .sort((a, b) => b.score - a.score);
      const best = ranked[0]?.score || 0;
      const claims = best > 0
        ? ranked.filter(item => item.score > 0 && item.score >= best - 3).slice(0, 2).map(item => item.claim)
        : remaining.length < 2 ? record.claims.slice(0, 2) : [];
      return { ...record, claims };
    }).filter(record => record.claims.length > 0);
}

export function policySources(records) {
  return records.flatMap(item => item.claims.map(claim => ({
    id: item.id, title: `${item.title} · ${claim.topic}`, agency: item.agency,
    url: item.url, checkedAt: policyEvidence.checkedAt, sourceUpdatedAt: item.sourceUpdatedAt,
    locators: [claim.locator], statement: claim.statement,
  })));
}

export function groundedPolicyAnswer(records) {
  if (!records.length) return "검토된 원문에서 질문에 답할 근거를 찾지 못했습니다. 공식 기관 자료에서 현재 조건을 확인해 주세요.";
  const statements = records.slice(0, 2).flatMap(item => item.claims.map(claim => claim.statement));
  return `${statements.join(" ")} 개인별 자격과 지급액은 이 답변으로 확정할 수 없습니다.`;
}
