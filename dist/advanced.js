"use strict";

function monthlyInvestableAmount(plan, result) {
  const requested = Number(plan.fields.monthlyInvestment) || 0;
  const availableAfterSavings = (Number(result.preSavingsSurplus) || 0) - (Number(result.monthlySavings) || 0);
  return Math.min(requested, Math.max(0, availableAfterSavings));
}

// Research results are kept separate from the household's deterministic plan.
(() => {
  const root = document.getElementById("research-content");
  if (!root || document.body.dataset.page !== "results") return;
  const snapshot = window.getPlannerSnapshot?.();
  if (!snapshot) return;
  const {plan, result} = snapshot;
  const money = (n) => `${Math.round(n).toLocaleString("ko-KR")}만 원`;
  const percent = (n, digits=1) => `${(n * 100).toFixed(digits)}%`;
  const safe = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const monthNumber = (s) => Number(s.slice(0,4)) * 12 + Number(s.slice(5)) - 1;
  const monthText = (n) => `${Math.floor(n/12)}-${String(n%12+1).padStart(2,"0")}`;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const num = (x) => Number(x) || 0;
  let market;

  function scenarioCard() {
    const choices = plan.goals.map((g,i)=>`<option value="${i}">${safe(g.name)} · ${safe(g.date)}</option>`).join("");
    return `<section class="research-card"><h4>목표 대안 비교</h4><p>목표일·금액·월 현금흐름을 바꿔 기존 계산식으로 다시 비교합니다.</p>
      <div class="research-controls"><label>목표<select id="research-goal">${choices}</select></label>
      <label>시점 늦추기<select id="research-delay"><option value="0">그대로</option><option value="12">12개월</option><option value="24">24개월</option></select></label>
      <label>목표액 조정<select id="research-target"><option value="1">그대로</option><option value="0.9">10% 줄이기</option><option value="0.8">20% 줄이기</option></select></label>
      <label>월 현금흐름 개선<select id="research-flow"><option value="0">그대로</option><option value="20">20만 원</option><option value="50">50만 원</option><option value="100">100만 원</option></select></label></div>
      <div id="research-scenario-result" class="research-comparison"></div>
      <small>월 현금흐름 개선액은 추가 소득 또는 실제 지출 절감이 가능할 때만 달성할 수 있습니다.</small></section>`;
  }

  function compareScenario() {
    const index = num(document.getElementById("research-goal").value);
    const delay = num(document.getElementById("research-delay").value);
    const ratio = num(document.getElementById("research-target").value);
    const flow = num(document.getElementById("research-flow").value);
    const output = document.getElementById("research-scenario-result");
    const changed = clone(plan);
    const goal = changed.goals[index];
    if (!goal) { output.textContent = "비교할 목표를 선택해 주세요."; return; }
    const targetMonth = monthNumber(goal.date) + delay;
    if (targetMonth > monthNumber(changed.fields.startMonth) + 359) {
      output.textContent = "목표 시점은 계산 시작월부터 30년 이내에서만 비교할 수 있습니다.";
      return;
    }
    goal.date = monthText(targetMonth);
    goal.amount = num(goal.amount) * ratio;
    if (flow) changed.events.push({type:"flow",name:"월 현금흐름 개선 실험",start:changed.fields.startMonth,months:0,incomeDelta:flow,expenseDelta:0});
    const original = result.outcomes.find(g => g.index === index);
    const updated = window.runPlannerScenario(changed).outcomes.find(g => g.index === index);
    if (!original || !updated) { output.textContent = "변경한 목표의 결과를 계산할 수 없습니다. 시점과 금액을 확인해 주세요."; return; }
    const status = (g) => g.met ? `${money(g.gap)} 여유` : `${money(-g.gap)} 부족`;
    output.innerHTML = `<div><span>현재 계획</span><strong>${status(original)}</strong><small>${safe(original.date)} · 목표 ${money(original.amount)}</small></div><div><span>변경한 경우</span><strong>${status(updated)}</strong><small>${safe(updated.date)} · 목표 ${money(updated.amount)}</small></div>`;
  }

  function riskCard(data) {
    const labels = ["목표까지 기간", "손실을 견딜 범위", "비상자금 여유", "소득 안정성"];
    const text = [
      ["1년 이내", "1~3년", "3~5년", "5~10년", "10년 초과"],
      ["원금 손실도 어려움", "소폭 손실만", "중간 수준", "상당한 손실", "큰 변동도 감수"],
      ["거의 없음", "1개월 미만", "1~3개월", "3~6개월", "6개월 이상"],
      ["매우 불안정", "불안정", "보통", "안정적", "매우 안정적"],
    ];
    return `<section class="research-card"><h4>투자성향 분류 실험</h4><p>4개 답변을 규칙 라벨로 학습한 로지스틱 회귀로 분류합니다. 실제 투자 적합성 판정에 사용하지 않습니다.</p><div class="research-controls">${labels.map((label,i)=>`<label>${label}<select class="research-risk">${text[i].map((t,v)=>`<option value="${v}" ${v===2?"selected":""}>${safe(t)}</option>`).join("")}</select></label>`).join("")}</div><div id="research-risk-result" class="research-callout"></div><small>${safe(data.limitation)} · 미사용 설문 조합의 규칙 라벨 일치율 ${percent(data.holdoutAccuracy)}</small></section>`;
  }

  function classifyRisk(data) {
    const x = [...document.querySelectorAll(".research-risk")].map(e=>num(e.value));
    const scores = data.coefficients.map((row,i)=>row.reduce((sum,c,j)=>sum+c*x[j],data.intercepts[i]));
    const chosen = scores.indexOf(Math.max(...scores));
    document.getElementById("research-risk-result").textContent = `실험 분류: ${data.classes[chosen]}형 · 가입 적합성이나 손실 감내 능력을 확정하지 않습니다.`;
  }

  function cholesky(matrix) {
    const n=matrix.length, out=Array.from({length:n},()=>Array(n).fill(0));
    for(let i=0;i<n;i++)for(let j=0;j<=i;j++){
      let sum=matrix[i][j];for(let k=0;k<j;k++)sum-=out[i][k]*out[j][k];
      out[i][j]=i===j?Math.sqrt(Math.max(sum,1e-10)):sum/out[j][j];
    }
    return out;
  }
  function rng(seed) { let state=seed>>>0; return ()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;}; }
  function normal(random) {return Math.sqrt(-2*Math.log(Math.max(random(),1e-12)))*Math.cos(2*Math.PI*random());}
  function weighted(weights,returns) {return weights.reduce((sum,w,i)=>sum+w*returns[i],0);}
  function weightsForGoal(base,till,tickers) {
    const w=tickers.map(t=>num(base[t]));
    const equityScale=Math.max(0,Math.min(1,till/36));
    const shifted=(w[0]+w[1])*(1-equityScale);
    w[0]*=equityScale;w[1]*=equityScale;w[2]+=shifted;
    return w;
  }
  function quantile(values,q) {const sorted=values.slice().sort((a,b)=>a-b);return sorted[Math.floor((sorted.length-1)*q)];}

  function runMonteCarlo(data,method,{returnShiftAnnual=0,volScale=1}={}) {
    const tickers=data.assets.map(a=>a.ticker), base=data.weights[method];
    const cov=data.annualCovariance, lower=cholesky(cov.map(row=>row.map(v=>v/12)));
    const mu=tickers.map(t=>Math.log(1+Math.max(-.95,num(data.expectedAnnualReturns[t])+returnShiftAnnual))/12);
    const months=result.points.length, start=monthNumber(plan.fields.startMonth);
    const out=plan.goals.map(()=>({overall:[],sleeve:[]}));
    const random=rng(20261027);
    const targets=plan.goals.map(g=>window.goalFutureValue(g.amount,plan.fields.startMonth,g.date,plan.fields.inflationRate ?? 0));
    const total=targets.reduce((sum,amount)=>sum+amount,0);
    const shares=targets.map(amount=>amount/total);
    const initial=num(plan.fields.investments), investableMonthly=monthlyInvestableAmount(plan,result);
    for(let draw=0;draw<1000;draw++){
      const sleeves=shares.map(share=>initial*share), sampled=[];
      for(let month=0;month<months;month++){
        const z=tickers.map(()=>normal(random));
        const assets=tickers.map((_,i)=>{
          let shock=0;for(let j=0;j<=i;j++)shock+=lower[i][j]*z[j];
          return Math.max(-.95,Math.exp(mu[i]-.5*cov[i][i]*volScale*volScale/12+shock*volScale)-1);
        });
        const nextGoal=plan.goals.map(g=>monthNumber(g.date)-start-month).filter(v=>v>=0).sort((a,b)=>a-b)[0]??36;
        sampled.push(weighted(weightsForGoal(base,nextGoal,tickers),assets));
        plan.goals.forEach((goal,i)=>{
          const remaining=monthNumber(goal.date)-start-month;
          if(remaining<0)return;
          sleeves[i]=sleeves[i]*(1+weighted(weightsForGoal(base,remaining,tickers),assets))+investableMonthly*shares[i];
          if(remaining===0)out[i].sleeve.push(sleeves[i]);
        });
      }
      const projected=window.runPlannerScenario(plan,sampled);
      projected.outcomes.forEach(g=>out[g.index].overall.push(g.available));
    }
    return out.map((item,i)=>({
      name:plan.goals[i].name, amount:targets[i],
      chance:item.overall.filter(v=>v>=targets[i]).length/1000,
      p5:quantile(item.overall,.05), median:quantile(item.overall,.5),
      sleeveChance:item.sleeve.filter(v=>v>=targets[i]).length/1000,
    }));
  }

  function modelCard(data) {
    const methods=Object.keys(data.weights);
    const first=data.sample.first,last=data.sample.last;
    const stress=Object.entries(data.stress).map(([year,value])=>`<li>${year}: ${typeof value==="string"?safe(value):`${safe(value.period)} 구간 · 동일가중 ${percent(value["동일가중"])}, HRP ${percent(value.HRP)}`}</li>`).join("");
    const backtest=Object.entries(data.walkForward.results).map(([name,v])=>`<tr><th scope="row">${safe(name)}</th><td>${percent(v.cagr)}</td><td>${percent(v.volatility)}</td><td>${percent(v.mdd)}</td><td>${v.sharpe??"—"}</td><td>${v.sortino??"—"}</td></tr>`).join("");
    const sensitivity=data.walkForward.sensitivity.map(row=>`<tr><th scope="row">${safe(row.label)}</th><td>${percent(row.hrpCagr)}</td><td>${percent(row.benchmarkCagr)}</td></tr>`).join("");
    return `<section class="research-card"><h4>목표 달성 확률 실험</h4><p>${safe(first)}~${safe(last)} 국내 상장 ETF 4종의 월별 조정 종가로 추정한 수익률·공분산을 사용합니다. 1,000개 경로를 생성하며 가까운 목표일에는 주식 비중을 점차 채권으로 옮깁니다.</p><div class="research-controls"><label>비교할 자산배분<select id="research-model">${methods.map(name=>`<option value="${safe(name)}" ${name==="HRP"?"selected":""}>${safe(name)}</option>`).join("")}</select></label><div class="research-control-action"><button type="button" class="button button-primary" id="research-run">확률 계산하기</button></div></div><div id="research-probability" class="research-probability"><p>계산 버튼을 누르면 목표별 결과가 표시됩니다.</p></div><button type="button" class="plain-button" id="research-ai" disabled>AI 해석 작성</button><div id="research-ai-note" class="research-callout" hidden></div><small>AI 해석을 누르면 목표별 금액·확률 요약이 Cloudflare Workers AI로 전송되고, 생성한 글은 PDF 보고서에도 들어갑니다.</small><small>확률은 과거 표본과 정규분포 가정에 따른 모형 내 빈도입니다. 미래의 실제 달성 확률이나 투자 권고가 아닙니다. 목표별 별도 투자자산 비교는 현금·생활비를 포함하지 않습니다.</small></section>
      <section class="research-card"><h4>자산배분과 순차 백테스트</h4><p>훈련 ${data.assumptions.trainingMonths}개월 → 다음 달 평가를 반복했습니다. 평가 기간 ${safe(data.walkForward.firstTest)}~${safe(data.walkForward.lastTest)}, 기본 분기 재계산과 HRP 연간·5% 밴드 비교, 매매 회전율 비용 ${percent(data.assumptions.transactionCostRate,2)}, 세금 미반영.</p><div class="research-table-wrap"><table class="research-table"><thead><tr><th>방법</th><th>연환산 수익</th><th>변동성</th><th>최대낙폭</th><th>샤프</th><th>소르티노</th></tr></thead><tbody>${backtest}</tbody></table></div><h5>거래비용·연간 차감 가정 민감도</h5><div class="research-table-wrap"><table class="research-table"><thead><tr><th>가정</th><th>HRP 연환산 수익</th><th>주식 60·채권 40</th></tr></thead><tbody>${sensitivity}</tbody></table></div><small>연간 0.5%·1.0% 차감은 세금과 기타 비용이 결과에 미치는 영향을 보기 위한 가정입니다. 실제 계좌 과세를 계산한 값은 아닙니다.</small><p class="research-small">현재 HMM 판별: ${safe(data.regime.current)} · 관측 ${data.regime.observations}개월. HRP+HMM은 변동성 높은 국면에 주식 비중을 줄인 실험입니다. 분류 결과와 수익 개선은 보장되지 않습니다.</p><ul class="research-stress">${stress}</ul><small>${data.limitations.map(safe).join(" · ")}</small></section>`;
  }

  function validationCard(data) {
    if(!data)return `<section class="research-card"><h4>과거 위기 참고 실험</h4><p>대체 자료 스냅샷을 불러오지 못해 표시할 수 없습니다.</p></section>`;
    const rows=data.stress.map(item=>`<tr><th scope="row">${safe(item.label)}<small>${safe(item.first)}~${safe(item.last)}</small></th><td>${percent(item.portfolios["현재 HRP 고정비중"].return)}</td><td>${percent(item.portfolios["현재 HRP 고정비중"].maxDrawdown)}</td><td>${percent(item.portfolios["주식 60·채권 40 고정비중"].return)}</td></tr>`).join("");
    const sources=[...data.proxyMap,...data.additionalSources].filter(item=>item.url?.startsWith("https://")).map(item=>`<li><a href="${safe(item.url)}" target="_blank" rel="noopener noreferrer">${safe(item.proxy||item.name)}</a></li>`).join("");
    return `<section class="research-card"><h4>2008·2020·2022 위기 참고 실험</h4><p>현재 HRP 비중을 과거 자산군 대체자료에 고정 적용했습니다. 당시 매수할 수 있었던 ETF 포트폴리오의 성과나 순차 백테스트가 아닙니다.</p><div class="research-table-wrap"><table class="research-table"><thead><tr><th>구간</th><th>현재 HRP 기간 수익</th><th>HRP 최대낙폭</th><th>주식 60·채권 40 기간 수익</th></tr></thead><tbody>${rows}</tbody></table></div><small>대체자료 ${safe(data.sample.first)}~${safe(data.sample.last)} · 한국 주가지수, Nasdaq, 한국 10년 국채 금리의 2.7년 듀레이션 근사, 세계은행 금 가격, 원·달러 환율. 월평균 가격·배당 제외·세금 미반영 등으로 실제 ETF 손익과 다릅니다.</small><details class="research-sources"><summary>대체자료 출처와 한계</summary><ul>${sources}</ul><p>${data.limitations.map(safe).join(" · ")}</p></details></section>`;
  }

  async function init() {
    try {
      const response=await fetch("./market-model.json",{cache:"no-store"});
      if(!response.ok)throw Error("시장 자료를 불러오지 못했습니다.");
      market=await response.json();
      let validation=null;
      try {const v=await fetch("./model-validation.json",{cache:"no-store"});if(v.ok){const found=await v.json();if(found.marketSnapshotSha256===market.sample.sha256)validation=found;}}catch{/* ETF 분석은 계속 표시 */}
      window.latestResearch={market,validation,method:null,rows:null};
      root.innerHTML=`<div class="research-intro"><strong>연구용 분석</strong><span>자료 기준 ${safe(market.sample.last)} · ${market.sample.months}개월 · 출처 <a href="https://finance.yahoo.com/" target="_blank" rel="noopener noreferrer">Yahoo Finance 공개 가격</a></span></div>${scenarioCard()}${riskCard(market.riskClassifier)}${modelCard(market)}${validationCard(validation)}`;
      root.querySelectorAll("#research-goal,#research-delay,#research-target,#research-flow").forEach(e=>e.addEventListener("change",compareScenario));
      root.querySelectorAll(".research-risk").forEach(e=>e.addEventListener("change",()=>classifyRisk(market.riskClassifier)));
      compareScenario();classifyRisk(market.riskClassifier);
      document.getElementById("research-run").addEventListener("click",()=>{
        const button=document.getElementById("research-run");button.disabled=true;button.textContent="계산 중...";
        setTimeout(()=>{
          try {
            const method=document.getElementById("research-model").value;
            const rows=runMonteCarlo(market,method);
            const downside=runMonteCarlo(market,method,{returnShiftAnnual:-.02});
            const upside=runMonteCarlo(market,method,{returnShiftAnnual:.02});
            const volatile=runMonteCarlo(market,method,{volScale:1.25});
            const sensitivity=rows.map((row,i)=>({name:row.name,base:row.chance,downside:downside[i].chance,upside:upside[i].chance,volatile:volatile[i].chance}));
            window.latestResearch={market,validation,method,rows,sensitivity};window.plannerAiReportNote=null;
            document.getElementById("research-ai").disabled=false;
            document.getElementById("research-ai-note").hidden=true;
            document.getElementById("research-probability").innerHTML=`<div class="research-table-wrap"><table class="research-table"><thead><tr><th>목표</th><th>모형 내 달성 빈도</th><th>가용 자금 중앙값</th><th>하위 5%</th><th>별도 투자자산만</th></tr></thead><tbody>${rows.map(r=>`<tr><th scope="row">${safe(r.name)}</th><td>${percent(r.chance)}</td><td>${money(r.median)}</td><td>${money(r.p5)}</td><td>${percent(r.sleeveChance)}</td></tr>`).join("")}</tbody></table></div><p>적용 자산배분: ${safe(method)} · ${market.sample.months}개월 자료를 추정에 사용 · 고정 시드로 재현 가능</p><h5>가정 변화에 따른 달성 빈도</h5><div class="research-table-wrap"><table class="research-table"><thead><tr><th>목표</th><th>기준</th><th>연 기대수익 -2%p</th><th>연 기대수익 +2%p</th><th>변동성 1.25배</th></tr></thead><tbody>${sensitivity.map(r=>`<tr><th scope="row">${safe(r.name)}</th><td>${percent(r.base)}</td><td>${percent(r.downside)}</td><td>${percent(r.upside)}</td><td>${percent(r.volatile)}</td></tr>`).join("")}</tbody></table></div><small>모든 경우에 같은 난수 시드를 사용했습니다. 기대수익과 변동성 변화는 예측치가 아닌 민감도 가정입니다.</small>`;
          } catch(error) { document.getElementById("research-probability").textContent=`계산할 수 없습니다: ${error.message}`; }
          finally {button.disabled=false;button.textContent="확률 다시 계산하기";}
        },20);
      });
      document.getElementById("research-ai").addEventListener("click",async()=>{
        const button=document.getElementById("research-ai"),note=document.getElementById("research-ai-note"),research=window.latestResearch;
        if(!research?.rows)return;
        button.disabled=true;button.textContent="AI 해석 작성 중...";
        try{
          const summary={goals:research.rows.slice(0,5).map(row=>({amount:row.amount,chance:row.chance,p5:row.p5,median:row.median,sleeveChance:row.sleeveChance}))};
          const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({question:"제공된 목표별 확률 실험을 고객용 보고서 문단으로 해석해 줘. 확률의 모형 한계와 투자 권고가 아님을 밝혀 줘.",summary})});
          const payload=await response.json();if(!response.ok||!payload.answer)throw Error(payload.error||"AI 답변 오류");
          window.plannerAiReportNote=payload.answer;note.textContent=payload.answer;note.hidden=false;
        }catch(error){note.textContent=error.message;note.hidden=false;}
        finally{button.disabled=false;button.textContent="AI 해석 다시 작성";}
      });
    } catch(error) {root.textContent=`시장 실험 자료를 사용할 수 없습니다. ${error.message}`;}
  }
  init();
})();
