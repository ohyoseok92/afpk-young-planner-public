"use strict";

// User-facing simulation report. Financial recommendations require a planner's review.
(() => {
  const pdfMake = window.pdfMake;
  if (!pdfMake) return;

  const blue = "#315bd4";
  const ink = "#1d2633";
  const muted = "#64717f";
  const light = "#e6eaf0";
  const pale = "#f2f5fb";
  const red = "#b8423c";
  const amount = (value) => Number(value || 0).toLocaleString("ko-KR", { maximumFractionDigits: 0 });
  const percent = (value) => value === null ? "계산 불가" : `${(value * 100).toFixed(1)}%`;
  const month = (value) => String(value || "-").replace("-", ".");
  const cell = (value, options = {}) => ({ text: String(value ?? "-"), ...options });
  const moneyCell = (value, options = {}) => cell(amount(value), { alignment: "right", ...options });
  const section = (number, title, pageBreak) => ({
    text: [{ text: `${number}  `, color: blue, bold: true }, { text: title, bold: true }],
    style: "section",
    ...(pageBreak ? { pageBreak: "before" } : {}),
  });
  const note = (text) => ({ text, style: "note", margin: [0, 3, 0, 9] });
  const table = (headings, rows, widths, bottomMargin = 13) => ({
    table: {
      headerRows: 1,
      widths,
      body: [
        headings.map((heading) => cell(heading, { bold: true, color: ink, fillColor: pale, margin: [2, 3, 2, 3] })),
        ...(rows.length ? rows : [headings.map((_, index) => cell(index === 0 ? "입력 또는 결과가 없습니다." : ""))]),
      ],
    },
    layout: {
      hLineWidth: (index) => (index === 0 ? 0 : 0.55),
      vLineWidth: () => 0,
      hLineColor: () => light,
      paddingTop: () => 5,
      paddingBottom: () => 5,
      paddingLeft: () => 5,
      paddingRight: () => 5,
    },
    margin: [0, 0, 0, bottomMargin],
  });

  function trajectorySvg(points, goals, events) {
    const width = 500, height = 170, left = 67, right = 9, top = 10, bottom = 25;
    const values = points.map((point) => Number(point.liquid));
    const low = Math.min(0, ...values), high = Math.max(1, ...values);
    const span = high - low || 1;
    const x = (index) => left + index * (width - left - right) / Math.max(1, points.length - 1);
    const y = (value) => top + (high - value) * (height - top - bottom) / span;
    const grid = Array.from({ length: 4 }, (_, index) => {
      const value = low + span * index / 3;
      const yy = y(value).toFixed(1);
      return `<line x1="${left}" y1="${yy}" x2="${width - right}" y2="${yy}" stroke="#e6eaf0" stroke-width="1"/><text x="${left - 5}" y="${Number(yy) + 3}" text-anchor="end" font-family="Arial" font-size="8" fill="#7c8894">${Math.round(value)}</text>`;
    }).join("");
    const path = points.map((point, index) => `${index ? "L" : "M"}${x(index).toFixed(1)} ${y(point.liquid).toFixed(1)}`).join(" ");
    const marked = new Set([...goals.map((goal) => goal.date), ...events.map((event) => event.start)]);
    const markers = points.map((point, index) => marked.has(point.month)
      ? `<circle cx="${x(index).toFixed(1)}" cy="${y(point.liquid).toFixed(1)}" r="3.4" fill="#f0a969" stroke="#ffffff" stroke-width="1.4"/>`
      : "").join("");
    const labels = [0, Math.floor((points.length - 1) / 2), points.length - 1]
      .filter((index, position, all) => all.indexOf(index) === position)
      .map((index) => `<text x="${x(index).toFixed(1)}" y="${height - 5}" text-anchor="${index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"}" font-family="Arial" font-size="9" fill="#7c8894">${points[index].month}</text>`)
      .join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${grid}<path d="${path}" fill="none" stroke="${blue}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${markers}${labels}</svg>`;
  }

  function compositionSvg(values, colors) {
    const total = values.reduce((sum, value) => sum + Math.max(0, Number(value)), 0);
    let current = 0;
    const bars = values.map((value, index) => {
      const width = total ? Math.max(0, Number(value)) / total * 500 : 0;
      const bar = `<rect x="${current.toFixed(2)}" y="0" width="${width.toFixed(2)}" height="20" fill="${colors[index]}"/>`;
      current += width;
      return bar;
    }).join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="20" viewBox="0 0 500 20"><rect width="500" height="20" fill="${light}"/>${bars}</svg>`;
  }

  function buildDefinition(plan, result, source) {
    const fields = plan.fields;
    const diagnostics = result.diagnostics;
    const outcomes = result.outcomes || [];
    const points = result.points || [];
    const achieved = outcomes.filter((goal) => goal.met).length;
    const shortfalls = outcomes.filter((goal) => !goal.met);
    const currentAssets = Number(fields.cash) + Number(fields.investments) + Number(fields.currentDeposit) + Number(fields.pension) + Number(fields.otherAssets);
    const debt = Number(fields.debt);
    const last = points.at(-1);
    const generated = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const householdLabels = { single: "1인 가구", couple: "2인 가구", family: "자녀가 있는 가구", other: "기타" };
    const housingLabels = { rent: "월세", lease: "전세", owned: "자가", other: "기타" };
    const riskLabels = { unknown: "미입력", conservative: "안정형", balanced: "중립형", growth: "적극형" };
    const medicalLabels = { unknown: "확인하지 않음", yes: "가입", no: "미가입" };
    const policyCategories = new Set(["공통", ...plan.goals.map((goal) => ({housing:"주거",marriage:"주거",childcare:"출산·육아",education:"교육",retirement:"노후"})[goal.category]).filter(Boolean)]);
    const relatedPolicies = (window.policyCatalog?.records || []).filter((item) => item.checkedAt && item.category !== "공통" && policyCategories.has(item.category));
    const checkedPolicies = (relatedPolicies.length ? relatedPolicies : (window.policyCatalog?.records || []).filter((item) => item.checkedAt && item.category === "공통")).slice(0, 3);
    const startIndex = Number(result.start.slice(0, 4)) * 12 + Number(result.start.slice(5)) - 1;
    const horizons = [
      ["단기 (3년 이내)", 0, 36], ["중기 (3~10년)", 37, 120], ["장기 (10년 초과)", 121, Infinity],
    ];
    const shortfallText = shortfalls.length
      ? `${shortfalls.length}개 목표에 부족액이 있습니다. 첫 부족 목표는 ${month(shortfalls[0].date)} ${shortfalls[0].name || "이름 없는 목표"}입니다.`
      : outcomes.length ? "입력 가정에서는 모든 목표일의 필요 금액을 충족합니다." : "목표가 없어 달성 여부를 판단하지 않았습니다.";
    const content = [
      { text: "YOUNG PLANNER", color: blue, bold: true, fontSize: 10, characterSpacing: 1, margin: [0, 25, 0, 12] },
      { text: "재무설계 분석보고서", style: "coverTitle" },
      { text: "입력 조건을 바탕으로 한 생애 자금 흐름 시뮬레이션", style: "coverSubtitle" },
      { canvas: [{ type: "line", x1: 0, y1: 0, x2: 507, y2: 0, lineWidth: 1.2, lineColor: blue }], margin: [0, 15, 0, 25] },
      table(["대상", "분석 기간", "생성일"], [[
        cell(plan.members.map((member) => member.name || "이름 미입력").join(" · ")),
        cell(`${month(result.start)} - ${month(result.end)}`),
        cell(generated),
      ]], ["*", 155, 90]),
      { text: "핵심 결과", style: "section", margin: [0, 22, 0, 10] },
      table(["현재 순자산", "계획상 이체 후 현금 잉여", "목표 충족", "종료 시 가용 자금"], [[
        moneyCell(result.currentNetWorth), moneyCell(result.currentSurplus),
        cell(`${achieved} / ${outcomes.length}`, { alignment: "center" }), moneyCell(last?.liquid),
      ]], ["*", "*", 70, "*"]),
      note("금액 단위: 만원 · 계획상 이체 후 현금 잉여는 생활지출·상환·정기 저축·계획한 투자 이체액을 뺀 값입니다. 현금 부족으로 이체를 일부 실행하지 못한 달은 월별 전망에 실제 이체액을 반영합니다. 종료 시 가용 자금은 현금과 사용 가능한 투자자산의 합계입니다."),
      { text: shortfallText, style: "lead", margin: [0, 14, 0, 16] },
      { text: "이 문서는 자동 계산 결과입니다. 목표금액에 입력한 물가 가정만 적용합니다. 생활비 물가·세금·대출 승인·정책 자격·투자 손실은 자동 반영하지 않았으며, 전문가의 최종 권고서가 아닙니다.", style: "warning" },
      section("01", "고객 정보와 목표", true),
      note("입력한 이름·나이·지역은 현재 브라우저에서 계산과 PDF 작성에만 사용합니다. 증빙자료는 수집하지 않으며, 실제 상담에서는 소득·자산·보험 가입 내역을 확인해야 합니다."),
      table(["구분", "입력 내용"], [
        [cell("가구·주거"), cell(`${householdLabels[fields.householdType] || "기타"} · ${housingLabels[fields.housingStatus] || "기타"} · ${fields.region || "지역 미입력"}`)],
        [cell("구성원"), cell(plan.members.map((member) => `${member.name || "이름 미입력"} (${member.age || "나이 미입력"}세, 월 실수령 ${amount(member.income)}만 원)`).join(" / "))],
        [cell("투자성향"), cell(riskLabels[fields.riskProfile] || "미입력")],
      ], [95, "*"]),
      { text: "재무목표와 기간", style: "subsection" },
      table(["기간", "목표 수", "필요 금액 합계"], horizons.map(([label, first, last]) => {
        const group = outcomes.filter((goal) => {
          const index = Number(goal.date.slice(0, 4)) * 12 + Number(goal.date.slice(5)) - 1 - startIndex;
          return index >= first && index <= last;
        });
        return [cell(label), cell(group.length, { alignment: "center" }), moneyCell(group.reduce((sum, goal) => sum + goal.amount, 0))];
      }), ["*", 80, 125]),
      table(["목표", "분야", "시점", "현재가치", "목표월 필요액", "처리"], plan.goals.map((goal, index) => [
        cell(goal.name || "이름 없는 목표"), cell(({emergency:"비상자금",housing:"주거",marriage:"결혼",childcare:"출산·육아",education:"교육",retirement:"노후",other:"기타"})[goal.category] || "기타"),
        cell(month(goal.date)), moneyCell(goal.amount), moneyCell(outcomes.find((item) => item.index === index)?.amount), cell(goal.type === "reserve" ? "유지" : "사용"),
      ]), ["*", 65, 62, 69, 82, 35]),
      note(`목표월 필요액 = 입력 현재가치 × (1 + 연 물가상승률 ${amount(fields.inflationRate ?? 0)}%)^(시작월부터 목표월까지 개월/12). 기간별 합계는 목표월 필요액이며 서로 다른 목표월의 명목금액을 단순 합산했습니다.`),

      section("02", "재무현황 분석", true),
      note("모든 금액 단위는 만원입니다. 자산과 부채는 입력 시점 잔액이며 시가·세금·거래비용은 별도로 검증하지 않았습니다."),
      table(["분류", "항목", "금액"], [
        [cell("자산"), cell("현금·예적금"), moneyCell(fields.cash)],
        [cell("자산"), cell("사용 가능한 투자자산"), moneyCell(fields.investments)],
        [cell("자산"), cell("현재 주거 보증금"), moneyCell(fields.currentDeposit)],
        [cell("자산"), cell("연금·청약 등 별도 자산"), moneyCell(fields.pension)],
        [cell("자산"), cell("기타 자산"), moneyCell(fields.otherAssets)],
        [cell("합계"), cell("자산 합계"), moneyCell(currentAssets, { bold: true })],
        [cell("부채"), cell("현재 부채 잔액"), moneyCell(debt)],
        [cell("순자산"), cell("자산 - 부채"), moneyCell(result.currentNetWorth, { bold: true, color: blue })],
      ], [60, "*", 95]),
      { text: "자산 구성", style: "subsection" },
      { svg: compositionSvg([fields.cash, fields.investments, fields.currentDeposit, fields.pension, fields.otherAssets], ["#315bd4", "#4d90c9", "#57b3bb", "#9cc5aa", "#b6bec8"]), width: 500, height: 20, margin: [0, 2, 0, 7] },
      note("왼쪽부터 현금·예적금 / 투자자산 / 주거 보증금 / 연금·청약 / 기타 자산. 부채는 구성 막대에서 제외했습니다."),
      { text: "월 현금흐름", style: "subsection" },
      table(["항목", "금액"], [
        [cell("가구 월 실수령 소득"), moneyCell(result.baseIncome)],
        [cell("월 기본지출"), moneyCell(result.baseExpense)],
        [cell("기존 부채 원금 상환·이자"), moneyCell(diagnostics.monthlyDebtService)],
        [cell("생활지출·상환 후 잉여"), moneyCell(result.preSavingsSurplus)],
        [cell("월 저축 이체 (현금·예적금)"), moneyCell(result.monthlySavings)],
        [cell("계획한 월 투자 이체"), moneyCell(result.monthlyInvestment)],
        [cell("계획상 이체 후 현금 잉여"), moneyCell(result.currentSurplus, { bold: true, color: result.currentSurplus < 0 ? red : blue })],
      ], ["*", 100]),
      { text: "월 지출 내역", style: "subsection" },
      table(["항목", "월 금액", "항목", "월 금액"], [
        [cell("주거비"), moneyCell(fields.housingExpense), cell("식비·생활비"), moneyCell(fields.foodExpense)],
        [cell("교통비"), moneyCell(fields.transportExpense), cell("보험료"), moneyCell(fields.insuranceExpense)],
        [cell("교육비"), moneyCell(fields.educationExpense), cell("양육비"), moneyCell(fields.childcareExpense)],
        [cell("기타 고정지출"), moneyCell(fields.otherFixed), cell("기타 변동지출"), moneyCell(fields.variable)],
      ], ["*", 65, "*", 65]),
      note("월 저축은 현금·예적금에 남고 투자 이체는 투자자산으로 이동합니다. 이체액을 총자산에서 지출로 중복 차감하지 않습니다. 이후 생활 변화는 월별 전망에 반영합니다."),
      ...(result.investmentShortfallMonths > 0 ? [note(`현금 부족으로 계획한 월 투자 이체를 전액 또는 일부 실행하지 못한 달이 ${result.investmentShortfallMonths}개월 있습니다. 월별 자금 전망은 실제 이체액을 사용했습니다.`)] : []),

      section("03", "재무상태 진단", true),
      note("아래 비율은 일반적인 적정 판정이 아니라 입력한 소득과 지출의 구조를 보여주는 지표입니다. 소득이 0이면 비율을 계산하지 않습니다."),
      table(["진단 항목", "계산 결과", "계산식"], [
        [cell("소비지출률"), cell(percent(diagnostics.consumptionRate)), cell("월 기본지출 ÷ 월 실수령 소득")],
        [cell("부채상환비율"), cell(percent(diagnostics.debtServiceRate)), cell("월 원금 상환·이자 ÷ 월 실수령 소득")],
        [cell("계획상 이체 후 현금 잉여비율"), cell(percent(diagnostics.savingRate)), cell("계획상 이체 후 현금 잉여 ÷ 월 실수령 소득")],
        [cell("현금 유지 기간"), cell(diagnostics.liquidityMonths === null ? "계산 불가" : `${diagnostics.liquidityMonths.toFixed(1)}개월`), cell("현금·예적금 ÷ 월 기본지출·상환")],
      ], [95, 90, "*"]),
      { text: "비상자금 점검", style: "subsection" },
      table(["기준 월 지출·상환", "목표 기간", "목표액", "현재 현금", "차이"], [[
        moneyCell(diagnostics.monthlyOutflow), cell(`${fields.emergencyMonths}개월`, { alignment: "center" }), moneyCell(diagnostics.emergencyTarget), moneyCell(fields.cash), moneyCell(Number(fields.cash) - diagnostics.emergencyTarget),
      ]], ["*", 64, 86, 84, 78]),
      note("비상자금 목표액 = 현재 월 기본지출·상환액 × 입력한 개월 수. 현재 현금만 비교했습니다. 투자자산의 매도 가능성은 확인하지 않았습니다."),
      { text: "보장 정보 확인", style: "subsection" },
      table(["확인 항목", "입력 현황", "다음 확인"], [
        [cell("사망보장금"), cell(fields.lifeCoverage === "" ? "미입력" : `${amount(fields.lifeCoverage)}만 원`), cell("가입 증권의 보장금액·기간·수익자")],
        [cell("실손의료보험"), cell(medicalLabels[fields.medicalCoverage] || "확인하지 않음"), cell("가입 여부와 보장 범위·면책 사항")],
      ], [105, 105, "*"]),
      note("보험료만으로 보장의 적정성을 판단하지 않습니다. 가족별 필요보장액과 약관을 확인하기 전에는 가입·해지·증액을 권고하지 않습니다."),

      section("04", "목표별 달성 전망", true),
      note(`입력한 현재가치를 연 물가 ${amount(fields.inflationRate ?? 0)}%로 목표월까지 환산해 가용 자금과 비교합니다. ‘유지할 자금’은 이후 지출 가능액의 하한으로, ‘사용할 돈’은 목표월에 차감합니다.`),
      table(["목표", "시점", "필요액", "가용 자금", "차이", "판정"], outcomes.map((goal) => [
        cell(goal.name || "이름 없는 목표"), cell(month(goal.date)), moneyCell(goal.amount), moneyCell(goal.available),
        moneyCell(goal.gap, { color: goal.met ? ink : red }), cell(goal.met ? "충족" : "부족", { color: goal.met ? blue : red, bold: true }),
      ]), ["*", 58, 66, 77, 63, 43]),
      { text: "월말 가용 자금의 흐름", style: "subsection", margin: [0, 10, 0, 4] },
      { svg: trajectorySvg(points, plan.goals, plan.events), width: 500, height: 170, margin: [0, 0, 0, 2] },
      note("금액 단위: 만원 · 파란 선: 현금 + 사용 가능한 투자자산 · 주황 점: 목표 또는 생활 변화가 있는 달"),
      { text: "생활 변화 입력", style: "subsection" },
      table(["시점", "변화", "계산 반영"], plan.events.map((event) => [
        cell(month(event.start)), cell(event.name || (event.type === "move" ? "이사" : "현금흐름 변화")),
        cell(event.type === "move"
          ? `새 보증금 ${amount(event.newDeposit)}만 원 · 새 대출 ${amount(event.newLoan)}만 원 · 대출금리 ${event.loanRate}%`
          : `월 소득 ${amount(event.incomeDelta)}만 원, 지출 ${amount(event.expenseDelta)}만 원 변화 · ${event.months || "계속"}개월`),
      ]), [65, 130, "*"]),

      section("05", "노후자금 참고 진단", true),
      note("장기자금 판단을 위한 단순 참고 계산입니다. 입력되지 않은 연금 수령액·수익률·세금은 추정하지 않았으며, 이 금액은 월별 목표 시뮬레이션에 자동 차감되지 않습니다."),
      table(["항목", "입력 또는 계산값"], [
        [cell("은퇴 예정 나이"), cell(`${fields.retirementAge}세`)],
        [cell("희망 생활비"), cell(`${amount(fields.retirementMonthly)}만 원/월`)],
        [cell("예상 공적·퇴직연금"), cell(diagnostics.pensionKnown ? `${amount(fields.expectedPensionMonthly)}만 원/월` : "미입력")],
        [cell("은퇴 후 계획 기간"), cell(`${fields.retirementYears}년`)],
        [cell("월 자체 마련 필요액"), cell(diagnostics.pensionKnown ? `${amount(diagnostics.retirementMonthlyGap)}만 원` : "연금 미입력으로 계산 보류")],
        [cell("연금·청약 등 현재 자산"), cell(`${amount(fields.pension)}만 원`)],
      ], [150, "*"]),
      { text: "필요자금 단순 계산", style: "subsection" },
      { text: diagnostics.pensionKnown
        ? `희망 생활비 ${amount(fields.retirementMonthly)}만 원 - 예상 연금 ${amount(fields.expectedPensionMonthly)}만 원 = 월 ${amount(diagnostics.retirementMonthlyGap)}만 원. ${fields.retirementYears}년간 필요한 명목 금액은 ${amount(diagnostics.retirementCapital)}만 원입니다. 현재 자산은 이 금액에서 차감하지 않았습니다.`
        : `예상 연금액이 비어 있습니다. 연금을 0원으로 놓으면 ${fields.retirementYears}년간 명목 필요액은 ${amount(diagnostics.retirementCapital)}만 원입니다. 이 수치는 부족액 판정에 사용하지 않습니다.`,
        style: "lead", margin: [0, 8, 0, 12] },
      note("계산식: (월 희망 생활비 - 월 예상 연금, 최소 0) × 12 × 계획 연수. 물가 상승, 운용수익, 은퇴 전 추가 저축, 연금 개시일·지급 기간, 세금은 반영하지 않았습니다."),
      { text: "확인할 자료", style: "subsection" },
      table(["자료", "확인 목적"], [
        [cell("국민연금 예상연금 조회"), cell("본인 기준 월 예상액과 수급 개시 나이")],
        [cell("퇴직연금·개인연금 명세"), cell("적립액, 지급 방식, 수령 시점")],
        [cell("은퇴 후 지출 계획"), cell("주거·의료·돌봄비를 포함한 희망 생활비")],
      ], [155, "*"]),

      section("06", "종합 점검과 실행 순서", true),
      { text: "자동 계산에서 확인된 사항", style: "subsection" },
      { ul: [
        ...(shortfalls.length ? [`${shortfalls.length}개 목표에 부족액이 있습니다. 목표 금액·시점·우선순위 조정은 금융 담당자와 검토해야 합니다.`] : ["입력한 목표는 현재 계산 가정에서 충족합니다. 실제 자금 이용 가능 여부는 별도 확인이 필요합니다."]),
        ...(points.some((point) => point.liquid < 0) ? ["가용 자금이 음수가 되는 달이 있습니다. 현금 확보 방안과 지출 시점을 점검해야 합니다."] : []),
        ...(result.currentSurplus < 0 ? ["현재 월 현금흐름이 적자입니다. 지속 가능한 지출·상환 조건을 확인해야 합니다."] : []),
        ...(plan.events.some((event) => event.type === "move") ? ["이사·전세대출 입력은 승인 가능성, 보증금 반환 시점, 계약 비용을 검증하지 않았습니다."] : []),
        "입력값과 증빙자료를 대조하고, 정책·대출 조건은 해당 기관의 최신 원문에서 확인해야 합니다.",
      ], margin: [0, 0, 0, 16], lineHeight: 1.45 },
      { text: "입력값에서 도출한 점검 순서", style: "subsection" },
      table(["순서", "확인할 일"], [
        [cell("1"), cell("소득·자산·부채·지출을 실제 명세서와 대조하고 입력값 수정")],
        [cell("2"), cell(diagnostics.emergencyGap > 0 ? `비상자금 목표까지 ${amount(diagnostics.emergencyGap)}만 원의 마련 순서 검토` : "현재 현금의 용도와 비상자금 목표 기간 재확인")],
        [cell("3"), cell(shortfalls.length ? `부족한 ${shortfalls.length}개 목표의 시점·금액·우선순위 조정안 비교` : "목표일 전후의 생활 변화와 예상 지출 재확인")],
        [cell("4"), cell(diagnostics.pensionKnown ? "연금 예상액·수령 시점과 노후 필요자금 가정 검증" : "국민·퇴직연금 예상 수령액을 확인해 노후 계산 갱신")],
        [cell("5"), cell("보험 증권의 보장 범위와 대출·정책 조건을 원문 및 전문가와 확인")],
        [cell("6"), cell("계약·가족·소득 변화가 생기면 계획을 갱신해 재계산")],
      ], [55, "*"]),
      { text: "계산에 사용한 주요 가정", style: "subsection" },
      table(["항목", "적용·미적용"], [
        [cell("투자수익률"), cell(fields.annualReturn===""?"투자자산·월 투자 이체 없음. 수익률 가정 미입력":`사용자가 입력한 연 ${fields.annualReturn}% 가정. 사용 가능한 투자자산에만 월 복리 적용; 별도 연금·청약 자산에는 미적용`)],
        [cell("소득·지출"), cell("입력한 월 금액을 유지하되 생활 변화 항목의 증감만 반영")],
        [cell("목표 비용"), cell("목표월 말 가용 자금과 비교, 지출 목표는 그달 차감")],
        [cell("미반영"), cell("생활비 물가·세금·투자 손실·대출 심사·정책 수급 자격·거래비용")],
      ], [95, "*"]),
      { text: "자료와 범위", style: "subsection" },
      { text: "수치의 출처는 사용자가 입력한 조건과 사이트의 월별 계산식입니다. 외부 통계와 정책 금액은 결과 계산에 자동 반영하지 않았습니다.", margin: [0, 0, 0, 7] },
      { text: "재무설계 절차 참고: 한국FPSB 재무설계 업무수행기준", color: blue, link: "https://www.fpsbkorea.org/download?attach_file_usn=10651&data_usn=156664", margin: [0, 0, 0, 5] },
      { text: "관련 제도는 영플래너 사이트의 ‘제도와 근거’ 화면에서 해당 기관 원문을 확인하세요.", style: "note" },
      { text: "목표 관련 공식 자료", style: "subsection" },
      note("아래 날짜는 영플래너가 기관 원문을 점검한 날입니다. 제도의 시행일이나 자격 확인일이 아니며, 지원액은 계산에 반영하지 않았습니다."),
      table(["자료", "기관·점검일", "기관 원문"], checkedPolicies.map((item) => [
        cell(item.title), cell(`${item.agency} · ${item.checkedAt}`), cell("원문 열기", { link: item.url, color: blue }),
      ]), ["*", 165, 65]),

      ...(window.latestResearch?.market ? [
        section("07", "투자·목표 확률 실험", false),
        note(`공개 ETF 4종의 ${window.latestResearch.market.sample.first}~${window.latestResearch.market.sample.last} 월별 조정 종가를 사용했습니다. 순차 백테스트는 36개월 훈련 뒤 다음 달을 평가하며 거래비용 0.1%를 반영하고 세금은 반영하지 않았습니다.`),
        ...(window.plannerAiReportNote ? [{ text: "AI 생성 해석", style: "subsection" }, note(window.plannerAiReportNote)] : []),
        table(["방법", "연환산 수익", "변동성", "최대낙폭"],
          Object.entries(window.latestResearch.market.walkForward.results).map(([name, value]) => [
            cell(name), cell(percent(value.cagr)), cell(percent(value.volatility)), cell(percent(value.mdd)),
          ]), ["*", 85, 75, 75]),
        ...(window.latestResearch.rows ? [
          note(`목표별 1,000회 몬테카를로 실험 · 자산배분: ${window.latestResearch.method}. 아래 확률은 선택한 표본과 정규분포 가정에 따른 모형 내 빈도입니다.`),
          table(["목표", "필요액", "달성 빈도", "하위 5%", "투자자산만"],
            window.latestResearch.rows.map((row) => [cell(row.name), moneyCell(row.amount), cell(percent(row.chance)), moneyCell(row.p5), cell(percent(row.sleeveChance))]),
            ["*", 75, 75, 75, 75]),
          ...(window.latestResearch.sensitivity ? [table(["목표", "기준", "연 기대수익 -2%p", "연 기대수익 +2%p", "변동성 1.25배"],
            window.latestResearch.sensitivity.map((row) => [cell(row.name), cell(percent(row.base)), cell(percent(row.downside)), cell(percent(row.upside)), cell(percent(row.volatile))]),
            ["*", 65, 95, 95, 92])] : []),
        ] : [note("목표별 확률 계산을 실행하지 않아 확률 표는 제외했습니다.")]),
        ...(window.latestResearch.validation ? [
          { text: "과거 위기 참고 실험", style: "subsection" },
          note("현재 HRP 비중에 다른 자산군 자료의 과거 충격을 적용했습니다. 당시 ETF 수익이나 투자 가능한 포트폴리오의 백테스트가 아닙니다."),
          note("대체자료: OECD 한국 월별 주가 지수, Nasdaq 월평균, 한국 10년 국채 금리의 듀레이션 근사, 세계은행 금 월평균, 원·달러 월평균. 배당·세금·실제 ETF 추적오차를 반영하지 않았습니다."),
          note("2008년과 2020년은 공통 ETF 가격 이력이 없어 동일 조합의 위기 검증을 할 수 없습니다. 아래 표는 대체자료로 만든 참고값입니다."),
          table(["구간", "현재 HRP", "HRP 최대낙폭", "주식 60·채권 40"],
            window.latestResearch.validation.stress.map((item) => [cell(`${item.label} (${item.first}~${item.last})`),
              cell(percent(item.portfolios["현재 HRP 고정비중"].return)), cell(percent(item.portfolios["현재 HRP 고정비중"].maxDrawdown)),
              cell(percent(item.portfolios["주식 60·채권 40 고정비중"].return))]),
            ["*", 80, 88, 95]),
        ] : []),
      ] : []),
      section("부록", "월별 현금흐름 상세", false),
      note(`${month(result.start)}부터 ${month(result.end)}까지의 월말 수치입니다. 금액 단위: 만원. 가용 자금은 현금과 사용 가능한 투자자산의 합계입니다.`),
      table(["월", "소득", "지출·상환", "월 순흐름", "가용 자금", "순자산"], points.map((point) => [
        cell(month(point.month)), moneyCell(point.income), moneyCell(point.expense), moneyCell(point.netFlow), moneyCell(point.liquid), moneyCell(point.netWorth),
      ]), [64, 66, 81, 82, 91, "*"], 0),
    ];

    return {
      pageSize: "A4",
      pageMargins: [44, 52, 44, 48],
      info: { title: "영플래너 재무설계 분석보고서", author: "영플래너", subject: "입력값 기반 자동 계산 시뮬레이션" },
      defaultStyle: { font: "NanumGothic", fontSize: 9, color: ink, lineHeight: 1.28 },
      styles: {
        coverTitle: { fontSize: 27, bold: true, color: ink, margin: [0, 0, 0, 7] },
        coverSubtitle: { fontSize: 11, color: muted },
        section: { fontSize: 15, bold: true, color: ink, margin: [0, 23, 0, 10] },
        subsection: { fontSize: 11, bold: true, color: ink, margin: [0, 8, 0, 9] },
        lead: { fontSize: 12, bold: true, color: ink, lineHeight: 1.55 },
        warning: { fontSize: 9, color: "#7a4b26", fillColor: "#fff5ea", margin: [0, 0, 0, 10] },
        note: { fontSize: 8, color: muted, lineHeight: 1.5 },
      },
      header: { text: "영플래너  /  재무설계 분석보고서", font: "NanumGothic", fontSize: 8, color: muted, margin: [44, 23, 44, 0] },
      footer: (currentPage, pageCount) => ({
        columns: [
          { text: "입력값 기준 자동 계산 · 전문가 검토 전", alignment: "left" },
          { text: `${currentPage} / ${pageCount}`, alignment: "right" },
        ],
        font: "NanumGothic", fontSize: 8, color: muted, margin: [44, 0, 44, 0],
      }),
      content,
    };
  }

  window.downloadPlannerPdf = (plan, result, onComplete, source) => {
    const fonts = {
      NanumGothic: {
        normal: `${location.origin}/fonts/NanumGothic-Regular.ttf`,
        bold: `${location.origin}/fonts/NanumGothic-Bold.ttf`,
        italics: `${location.origin}/fonts/NanumGothic-Regular.ttf`,
        bolditalics: `${location.origin}/fonts/NanumGothic-Bold.ttf`,
      },
    };
    const definition = buildDefinition(plan, result, source);
    pdfMake.createPdf(definition, null, fonts).download("young-planner-report.pdf", onComplete);
  };
  const button = document.getElementById("download-report");
  if (button) {
    button.disabled = false;
    button.innerHTML = 'PDF 보고서 다운로드 <span aria-hidden="true">↓</span>';
  }
})();
