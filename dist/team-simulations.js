"use strict";

(() => {
  const root = document.getElementById("team-simulation-content");
  const snapshot = window.getPlannerSnapshot?.();
  const core = window.teamSimCore;
  if (!root || !snapshot || !core) return;
  const { plan, result } = snapshot;
  const money = value => {
    const rounded=Math.round(value), amount=Math.abs(rounded), sign=rounded<0?"-":"";
    const eok=Math.floor(amount/10000), man=amount%10000;
    return `${sign}${eok?`${fmt(eok)}억${man?` ${fmt(man)}만`:""}`:`${fmt(man)}만`} 원`;
  };
  const number = (id) => {
    const input=document.getElementById(id),raw=input?.value.trim() ?? "";
    if(raw===""||!Number.isFinite(Number(raw)))throw Error("비어 있거나 숫자가 아닌 입력값이 있습니다. 각 항목을 확인해 주세요.");
    return Number(raw);
  };
  const fmt = value => Number(value).toLocaleString("ko-KR", {maximumFractionDigits: 1});
  const firstAge = Number(plan.members?.[0]?.age);
  const plannedRetirementAge = Number(plan.fields.retirementAge) || 60;
  const knownAdultAge = Number.isInteger(firstAge) && firstAge >= 18 && firstAge <= 100;
  const purchaseAge = knownAdultAge ? Math.max(firstAge, 40) : 40;
  const retirementAge = Math.max(plannedRetirementAge, purchaseAge);
  const ageNote = retirementAge!==plannedRetirementAge
    ? "입력한 나이가 은퇴 예정 나이보다 높아, 이 비교의 은퇴 나이를 현재 나이로 맞췄습니다. 두 나이를 확인해 주세요."
    : "";
  const living = Number(plan.fields.retirementMonthly) * (1 + Number(plan.fields.inflationRate || 0) / 100) ** Math.max(0, retirementAge - (firstAge || retirementAge));
  root.innerHTML = `
    <section class="research-card team-sim-card" aria-labelledby="team-mc-title">
      <h4 id="team-mc-title">목표 자산 몬테카를로</h4>
      <p>본 계획과 별도로 초기 자금, 월 납입액과 투자 가정을 입력해 목표 금액에 도달한 경로의 비율을 계산합니다. 아래 값은 수정 가능한 예시입니다.</p>
      <div class="team-fields">
        <label>초기 자금 <span>만원</span><input id="team-mc-initial" type="number" min="0" step="any" value="1500"></label>
        <label>매월 납입 <span>만원</span><input id="team-mc-monthly" type="number" min="0" step="any" value="160"></label>
        <label>목표 금액 <span>만원</span><input id="team-mc-target" type="number" min="0.01" step="any" value="25000"></label>
        <label>투자 기간 <span>년</span><input id="team-mc-years" type="number" min="1" max="40" step="1" value="10"></label>
        <label>가정 수익률 <span>연 %</span><input id="team-mc-return" type="number" min="-99" max="100" step="any" value="4"></label>
        <label>가정 변동성 <span>연 %</span><input id="team-mc-vol" type="number" min="0" max="200" step="any" value="12"></label>
      </div>
      <button type="button" class="button button-primary" id="team-mc-run">2만 회 계산하기</button>
      <div id="team-mc-output" class="team-output" aria-live="polite"><p>입력값을 확인한 뒤 계산해 보세요.</p></div>
      <p class="team-note">2만 개 경로를 고정 난수로 계산합니다. 변동성 12%는 바꿀 수 있습니다. 월 손실은 투자 원금을 넘지 않도록 제한합니다. <a href="https://www.cboe.com/tradable-products/vix/" target="_blank" rel="noopener noreferrer">VIX</a>는 미국 S&amp;P 500 옵션의 단기 기대 변동성이므로 개인 포트폴리오의 장기 변동성으로 볼 수 없습니다. 결과는 정규분포·고정 수익률 가정의 모형 내 빈도이며 미래 성과는 아닙니다.</p>
    </section>
    <section class="research-card team-sim-card" aria-labelledby="team-home-title">
      <h4 id="team-home-title">주택 매입 조건 비교</h4>
      <p>구입할 주택가격과 자기자금, 대출 조건을 입력해 비교합니다. 자기자금은 입력한 시점에 마련할 금액이며 현재 보유 현금으로 처리하지 않습니다.</p>
      <div class="team-fields">
        <label>주택가격 1 <span>만원</span><input id="team-home-price-1" type="number" min="0.01" max="1000000" step="any" value="50000"></label>
        <label>주택가격 2 <span>만원</span><input id="team-home-price-2" type="number" min="0.01" max="1000000" step="any" value="65000"></label>
        <label>주택가격 3 <span>만원</span><input id="team-home-price-3" type="number" min="0.01" max="1000000" step="any" value="75000"></label>
        <label>구입 시 자기자금 <span>만원</span><input id="team-home-equity" type="number" min="0" max="1000000" step="any" value="25000"></label>
        <label>주택담보대출 금리 <span>연 %</span><input id="team-home-rate" type="number" min="0" max="30" step="any" value="4.5"></label>
        <label>원리금 상환 기간 <span>년</span><input id="team-home-term" type="number" min="1" max="40" step="1" value="25"></label>
        <label>주택 구입 나이 <span>세</span><input id="team-home-age" type="number" min="18" max="100" step="1" value="${purchaseAge}"></label>
        <label>은퇴 나이 <span>세</span><input id="team-home-retire" type="number" min="18" max="100" step="1" value="${retirementAge}"></label>
        <label>은퇴 시 월 생활비 <span>만원</span><input id="team-home-living" type="number" min="0" step="any" value="${Math.round(living || 0)}"></label>
      </div>
      <button type="button" class="button button-primary" id="team-home-run">구입 조건 비교하기</button>
      <div id="team-home-output" class="team-output" aria-live="polite"></div>
      <p class="team-note">${ageNote} 초기 금리 4.5%와 상환 기간 25년은 바꿀 수 있습니다. 현금흐름 비교는 현재 월세를 대출 상환액으로 바꾸고 다른 소득·지출을 고정한 값입니다. 취득세·중개료·보유세·관리비·대출 심사와 은퇴 후 소득은 반영하지 않습니다. 주택연금은 가입 조건과 지급 방식에 따라 달라져 금액을 임의로 계산하지 않습니다. <a href="https://www.hf.go.kr/ko/sub03/sub03_02_02.do" target="_blank" rel="noopener noreferrer">한국주택금융공사 예상연금 조회</a>에서 확인할 수 있습니다.</p>
    </section>`;
  const mcOutput = document.getElementById("team-mc-output");
  const mcButton = document.getElementById("team-mc-run");
  document.getElementById("team-mc-run").addEventListener("click", () => {
    const input = {initial:number("team-mc-initial"),monthly:number("team-mc-monthly"),target:number("team-mc-target"),
      years:number("team-mc-years"),annualReturn:number("team-mc-return")/100,annualVol:number("team-mc-vol")/100,trials:20000};
    try {
      // Validate synchronously before starting a worker.
      core.monteCarlo({...input,trials:1});
      mcButton.disabled = true;
      mcOutput.textContent = "2만 개 경로를 계산하고 있습니다.";
      const worker = new Worker("./goal-monte-carlo-worker.js?v=20261110a");
      worker.onmessage = ({data}) => {
        worker.terminate();mcButton.disabled = false;
        if(data.error){mcOutput.textContent=data.error;return;}
        const value=data.result;
        mcOutput.innerHTML=`<div class="team-metrics"><div><span>목표 달성 빈도</span><strong>${fmt(value.successProbability*100)}%</strong></div><div><span>평균 자산</span><strong>${money(value.mean)}</strong></div><div><span>중앙값</span><strong>${money(value.median)}</strong></div><div><span>하위 5%</span><strong>${money(value.p5)}</strong></div></div>`;
      };
      worker.onerror = () => {worker.terminate();mcButton.disabled=false;mcOutput.textContent="계산을 완료하지 못했습니다. 다시 시도해 주세요.";};
      worker.postMessage({id:1,input});
    } catch(error) {mcButton.disabled=false;mcOutput.textContent=error.message;}
  });
  document.getElementById("team-home-run").addEventListener("click", () => {
    const output=document.getElementById("team-home-output");
    try {
      const rows=core.housing({prices:[number("team-home-price-1"),number("team-home-price-2"),number("team-home-price-3")],equity:number("team-home-equity"),annualRate:number("team-home-rate")/100,
        termYears:number("team-home-term"),purchaseAge:number("team-home-age"),retirementAge:number("team-home-retire"),
        currentSurplus:result.currentSurplus,rent:plan.fields.housingStatus==="rent"?(Number(plan.fields.housingExpense)||0):0,livingAtRetirement:number("team-home-living")});
      output.innerHTML=`<p class="team-table-hint">표를 좌우로 움직이면 은퇴 시 금액까지 볼 수 있습니다.</p><div class="research-table-wrap"><table class="research-table"><thead><tr><th scope="col">주택 가격</th><th scope="col">대출액</th><th scope="col">월 원리금</th><th scope="col">매입 후 월 잉여</th><th scope="col">은퇴 시 대출 잔액</th><th scope="col">은퇴 시 생활비+원리금</th></tr></thead><tbody>${rows.map(row=>`<tr><th scope="row">${money(row.price)}</th><td>${money(row.loan)}</td><td>${money(row.monthlyPayment)}</td><td class="${row.currentBudgetAfterPurchase<0?"team-negative":""}">${money(row.currentBudgetAfterPurchase)}</td><td>${money(row.debtAtRetirement)}</td><td>${money(row.retirementMonthlyNeed)}</td></tr>`).join("")}</tbody></table></div><p class="team-result-note">현재 입력한 정기 저축·투자 이체 후 월 잉여 ${money(result.currentSurplus)}${plan.fields.housingStatus==="rent"?`, 대체되는 월세 ${money(Number(plan.fields.housingExpense)||0)}`:""}을 기준으로 비교했습니다.</p>`;
    } catch(error) {output.textContent=error.message;}
  });
  document.getElementById("team-home-run").click();
})();
