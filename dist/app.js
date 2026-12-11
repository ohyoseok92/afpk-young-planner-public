"use strict";

// Browser-only financial scenario. Amounts are in 10,000 KRW (만원).
const $ = (id) => document.getElementById(id);
const page = document.body.dataset.page || "home";
const sessionKey = "young-planner-plan-v1";
const currentMonth = new Intl.DateTimeFormat("en-CA", {year:"numeric",month:"2-digit",timeZone:"Asia/Seoul"}).format(new Date());
const fixedIds = ["region","startMonth","householdType","maritalStatus","housingStatus","childrenCount","annualGross","riskProfile","cash","investments","currentDeposit","pension","otherAssets","debt","debtRate","housingExpense","foodExpense","transportExpense","insuranceExpense","educationExpense","childcareExpense","otherFixed","variable","debtPayment","monthlySavings","monthlyInvestment","annualReturn","inflationRate","emergencyMonths","lifeCoverage","medicalCoverage","retirementAge","retirementMonthly","expectedPensionMonthly","retirementYears"];
const assetEntryIds = ["cash","investments","currentDeposit","pension","otherAssets","debt"];
const expenseIds = ["housingExpense","foodExpense","transportExpense","insuranceExpense","educationExpense","childcareExpense","otherFixed","variable"];
const reviewedCards = typeof window !== "undefined" ? (window.policyEvidence?.records||[]).map(item=>({
  id:item.id,title:item.title,agency:item.agency,url:item.url,
  category:item.concepts.includes("주거")?"주거":item.concepts.includes("출산·육아")?"출산·육아":item.concepts.includes("노후")?"노후":"공통",
  description:"확인한 대상·지원 내용의 근거 문장을 챗봇에서 찾아볼 수 있습니다.",
  checkedAt:window.policyEvidence.checkedAt,sourceUpdatedAt:item.sourceUpdatedAt,
  keywords:[...item.aliases,...item.concepts]
})) : [];
const policySources = typeof window !== "undefined" ? [
  ...reviewedCards,...(window.policyCatalog?.records||[]).filter(item=>!reviewedCards.some(checked=>checked.url===item.url))
] : [];
const defaultPlan = {
  members:[{name:"", age:"", occupation:"", income:""}],
  goals:[],
  events:[],
  fields:{region:"",startMonth:currentMonth,householdType:"",maritalStatus:"",housingStatus:"",childrenCount:"",annualGross:"",riskProfile:"unknown",cash:"",investments:"",currentDeposit:"",pension:"",otherAssets:"",debt:"",debtRate:"",housingExpense:"",foodExpense:"",transportExpense:"",insuranceExpense:"",educationExpense:"",childcareExpense:"",otherFixed:"",variable:"",debtPayment:"",monthlySavings:0,monthlyInvestment:"",annualReturn:"",inflationRate:0,emergencyMonths:3,lifeCoverage:"",medicalCoverage:"unknown",retirementAge:65,retirementMonthly:200,expectedPensionMonthly:"",retirementYears:25}
};
// Synthetic household for exploring the planner.
const examplePlan = {
  members:[{name:"가상 고객 A",age:29,occupation:"직장인",income:320},{name:"가상 고객 B",age:33,occupation:"직장인",income:240}],
  goals:[
    {name:"결혼 준비",category:"marriage",priority:1,date:"2028-08",amount:1800,type:"spend"},
    {name:"육아 예비비",category:"childcare",priority:2,date:"2029-11",amount:700,type:"reserve"}
  ],
  events:[{type:"move",name:"전세 이사",start:"2028-04",newDeposit:18000,newLoan:14000,loanRate:3.1,expenseDelta:-50}],
  fields:{region:"경기",startMonth:"2026-12",householdType:"couple",maritalStatus:"planned",housingStatus:"rent",childrenCount:0,annualGross:8200,riskProfile:"unknown",cash:3200,investments:1500,currentDeposit:2000,pension:400,otherAssets:300,debt:1200,debtRate:4,housingExpense:70,foodExpense:80,transportExpense:20,insuranceExpense:10,educationExpense:0,childcareExpense:0,otherFixed:50,variable:80,debtPayment:20,monthlySavings:60,monthlyInvestment:40,annualReturn:5,inflationRate:0,emergencyMonths:3,lifeCoverage:"",medicalCoverage:"yes",retirementAge:65,retirementMonthly:260,expectedPensionMonthly:"",retirementYears:25}
};
let members = [];
let goals = [];
let events = [];
let latest = null;
let policyFilter = "내 목표";
let planSource = "draft";
let planComplete = false;
let activeStep = 0;
let formError = "";

const deepClone = (value) => JSON.parse(JSON.stringify(value));
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
const fmt = (value, digits=0) => Number(value).toLocaleString("ko-KR",{maximumFractionDigits:digits,minimumFractionDigits:digits});
const money = (value) => fmt(value) + "만 원";
const validMonth = (value) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const monthIndex = (value) => { const [year,month]=value.split("-").map(Number); return year*12+month-1; };
const monthString = (index) => String(Math.floor(index/12)).padStart(4,"0")+"-"+String(index%12+1).padStart(2,"0");
const monthLabel = (value) => value ? value.replace("-",".") : "—";
const number = (value) => Number(value);

function loadPlan(plan) {
  const data=deepClone(plan);
  members=data.members; goals=data.goals; events=data.events;
  for (const id of fixedIds) $(id).value=data.fields[id] ?? defaultPlan.fields[id];
  renderDynamic();
  update();
}
function renderDynamic() {
  $("members").innerHTML=members.map((member,index)=>`<div class="dynamic-card" data-kind="member" data-index="${index}"><div class="dynamic-head"><strong>구성원 ${index+1}</strong><button class="remove-button" type="button" data-remove="member" data-index="${index}" aria-label="구성원 삭제">×</button></div><div class="dynamic-fields"><label>표시 이름<input data-prop="name" value="${escapeHtml(member.name)}" maxlength="30" placeholder="예: 나"></label><label>월 실수령 소득 <small>만원</small><input data-prop="income" type="number" min="0" max="100000" step="10" value="${member.income}"></label><label>나이 <small>세 · 선택</small><input data-prop="age" type="number" min="0" max="120" step="1" value="${escapeHtml(member.age)}" placeholder="미입력"></label><label>직업·고용형태 <small>선택</small><input data-prop="occupation" value="${escapeHtml(member.occupation)}" maxlength="40" placeholder="예: 직장인"></label></div></div>`).join("");
  $("goals").innerHTML=goals.map((goal,index)=>`<div class="dynamic-card" data-kind="goal" data-index="${index}"><div class="dynamic-head"><strong>재무목표 ${index+1}</strong><button class="remove-button" type="button" data-remove="goal" data-index="${index}" aria-label="목표 삭제">×</button></div><div class="dynamic-fields"><label>목표 이름<input data-prop="name" value="${escapeHtml(goal.name)}" maxlength="40" placeholder="예: 교육비"></label><label>목표 시점<input data-prop="date" type="month" value="${escapeHtml(goal.date)}"></label><label>현재가치 금액 <small>만원</small><input data-prop="amount" type="number" min="0" max="1000000" step="100" value="${goal.amount}"></label><label>목표 형태<select data-prop="type"><option value="spend" ${goal.type==="spend"?"selected":""}>사용할 돈</option><option value="reserve" ${goal.type==="reserve"?"selected":""}>유지할 자금</option></select></label><label>목표 분야<select data-prop="category"><option value="emergency" ${goal.category==="emergency"?"selected":""}>비상자금</option><option value="housing" ${goal.category==="housing"?"selected":""}>주거</option><option value="marriage" ${goal.category==="marriage"?"selected":""}>결혼</option><option value="childcare" ${goal.category==="childcare"?"selected":""}>출산·육아</option><option value="education" ${goal.category==="education"?"selected":""}>교육</option><option value="retirement" ${goal.category==="retirement"?"selected":""}>노후</option><option value="other" ${goal.category==="other"?"selected":""}>기타</option></select></label><label>같은 달 우선순위<select data-prop="priority"><option value="1" ${number(goal.priority)===1?"selected":""}>1 · 먼저</option><option value="2" ${number(goal.priority)===2?"selected":""}>2 · 다음</option><option value="3" ${number(goal.priority)===3?"selected":""}>3 · 나중</option></select></label></div></div>`).join("");
  $("events").innerHTML=events.map((event,index)=>event.type==="flow"
    ? `<div class="dynamic-card" data-kind="event" data-index="${index}"><div class="dynamic-head"><strong>소득·지출 변화 ${index+1}</strong><button class="remove-button" type="button" data-remove="event" data-index="${index}" aria-label="사건 삭제">×</button></div><div class="dynamic-fields"><label class="wide">변화 이름<input data-prop="name" value="${escapeHtml(event.name)}" maxlength="40" placeholder="예: 이직"></label><label>시작월<input data-prop="start" type="month" value="${escapeHtml(event.start)}"></label><label>지속 개월 <small>0=계속</small><input data-prop="months" type="number" min="0" max="360" step="1" value="${event.months}"></label><label>월 소득 증감 <small>만원</small><input data-prop="incomeDelta" type="number" min="-100000" max="100000" step="10" value="${event.incomeDelta}"></label><label>월 지출 증감 <small>만원</small><input data-prop="expenseDelta" type="number" min="-100000" max="100000" step="10" value="${event.expenseDelta}"></label></div></div>`
    : `<div class="dynamic-card" data-kind="event" data-index="${index}"><div class="dynamic-head"><strong>이사·보증금 변화 ${index+1}</strong><button class="remove-button" type="button" data-remove="event" data-index="${index}" aria-label="사건 삭제">×</button></div><div class="dynamic-fields"><label class="wide">변화 이름<input data-prop="name" value="${escapeHtml(event.name)}" maxlength="40" placeholder="예: 전세 입주"></label><label>이사월<input data-prop="start" type="month" value="${escapeHtml(event.start)}"></label><label>새 보증금 <small>만원</small><input data-prop="newDeposit" type="number" min="0" max="1000000" step="100" value="${event.newDeposit}"></label><label>새 전세대출 <small>만원</small><input data-prop="newLoan" type="number" min="0" max="1000000" step="100" value="${event.newLoan}"></label><label>대출 연이율 <small>%</small><input data-prop="loanRate" type="number" min="0" max="30" step="0.1" value="${event.loanRate}"></label><label>월 주거비 증감 <small>만원</small><input data-prop="expenseDelta" type="number" min="-100000" max="100000" step="10" value="${event.expenseDelta}"></label></div></div>`
  ).join("");
}
function getFields() { return Object.fromEntries(fixedIds.map((id)=>[id,$(id).value])); }
function getPlan() { return {members:deepClone(members),goals:deepClone(goals),events:deepClone(events),fields:getFields()}; }
function readStoredPlan() {
  try {
    const saved=JSON.parse(sessionStorage.getItem(sessionKey)||"null");
    if(![1,2].includes(saved?.version)||!Array.isArray(saved.plan?.members)||!Array.isArray(saved.plan?.goals)||!Array.isArray(saved.plan?.events)||!saved.plan.fields||typeof saved.plan.fields!=="object")return null;
    // Version 1 silently inserted 0%, so its intent cannot be established for investing plans.
    if(saved.version===1 && Number(saved.plan.fields.annualReturn)===0 &&
      (Number(saved.plan.fields.investments)>0||Number(saved.plan.fields.monthlyInvestment)>0)){
      saved.plan.fields.annualReturn="";
      saved.complete=false;
    }
    return saved;
  } catch { return null; }
}
function persistPlan(plan) {
  if(page!=="plan")return;
  try { sessionStorage.setItem(sessionKey,JSON.stringify({version:2,source:planSource,complete:planComplete,plan})); } catch { /* Private browsing can disable storage. */ }
}
function validate(plan) {
  const problems=[];
  if (!validMonth(plan.fields.startMonth)) problems.push("계산 시작월을 입력해 주세요.");
  else if (Number(plan.fields.startMonth.slice(0,4))<1900||Number(plan.fields.startMonth.slice(0,4))>9969) problems.push("계산 시작월은 1900년부터 9969년 사이여야 합니다.");
  if (!plan.fields.householdType || !plan.fields.housingStatus) problems.push("가구와 주거 형태를 선택해 주세요.");
  if (plan.members.length<1) problems.push("가구 구성원을 한 명 이상 입력해 주세요.");
  if (plan.members.length>20||plan.goals.length>100||plan.events.length>100) problems.push("구성원은 20명, 목표와 생활 변화는 각각 100개 이내로 입력해 주세요.");
  for (const member of plan.members) {
    if (!String(member.name || "").trim()) problems.push("구성원 표시 이름을 입력해 주세요.");
    if (member.income==="" || !Number.isFinite(number(member.income)) || number(member.income)<0 || number(member.income)>100000) problems.push("구성원 월 실수령 소득은 0~100,000만 원으로 입력해 주세요.");
    if ((member.age??"")!=="" && (!Number.isInteger(number(member.age))||number(member.age)<0||number(member.age)>120)) problems.push("구성원 나이는 0~120세로 입력해 주세요.");
  }
  if (!assetEntryIds.some((id)=>plan.fields[id]!=="")) problems.push("자산·부채에서 최소 한 항목을 입력해 주세요. 없는 경우 0을 입력할 수 있습니다.");
  if (number(plan.fields.debt)>0 && (plan.fields.debtRate===""||plan.fields.debtPayment==="")) problems.push("부채가 있으면 기존 부채 연이율과 월 원금 상환 가정을 확인해 입력해 주세요. 0도 직접 입력할 수 있습니다.");
  if (expenseIds.reduce((sum,id)=>sum+number(plan.fields[id]),0)<=0) problems.push("한 달의 생활지출을 한 항목 이상 입력해 주세요.");
  if ((number(plan.fields.investments)>0||number(plan.fields.monthlyInvestment)>0)&&plan.fields.annualReturn==="") problems.push("투자자산이나 월 투자 이체가 있으면 연 투자수익률 가정을 입력해 주세요. 0%도 직접 선택할 수 있습니다.");
  if (plan.goals.length<1) problems.push("재무목표를 한 개 이상 추가해 주세요.");
  const numericIds=["childrenCount","cash","investments","currentDeposit","pension","otherAssets","debt","debtRate",...expenseIds,"debtPayment","monthlySavings","monthlyInvestment","annualReturn","inflationRate","emergencyMonths","retirementAge","retirementMonthly","retirementYears"];
  if (numericIds.some((id)=>plan.fields[id]!==""&&!Number.isFinite(number(plan.fields[id])))) problems.push("금액과 수익률은 숫자로 입력해 주세요.");
  if (numericIds.filter((id)=>id!=="annualReturn"&&id!=="inflationRate").some((id)=>number(plan.fields[id])<0)) problems.push("자산·부채·지출·상환액은 0 이상이어야 합니다.");
  const boundedFields=[...["cash","investments","currentDeposit","pension","otherAssets","debt"].map((id)=>[id,1000000]),...expenseIds.map((id)=>[id,100000]),...["debtPayment","monthlySavings","monthlyInvestment","retirementMonthly"].map((id)=>[id,100000])];
  if (boundedFields.some(([id,max])=>plan.fields[id]!==""&&(!Number.isFinite(number(plan.fields[id]))||number(plan.fields[id])<0||number(plan.fields[id])>max))) problems.push("자산·부채·월 금액이 입력 범위를 벗어났습니다.");
  if (plan.fields.annualGross!==""&&(!Number.isFinite(number(plan.fields.annualGross))||number(plan.fields.annualGross)<0||number(plan.fields.annualGross)>1000000)) problems.push("연 세전소득은 0~1,000,000만 원으로 입력해 주세요.");
  if (plan.fields.lifeCoverage!==""&&(!Number.isFinite(number(plan.fields.lifeCoverage))||number(plan.fields.lifeCoverage)<0||number(plan.fields.lifeCoverage)>1000000)) problems.push("사망보장금은 0~1,000,000만 원으로 입력해 주세요.");
  if (plan.fields.expectedPensionMonthly!==""&&(!Number.isFinite(number(plan.fields.expectedPensionMonthly))||number(plan.fields.expectedPensionMonthly)<0||number(plan.fields.expectedPensionMonthly)>100000)) problems.push("예상 연금액은 0~100,000만 원으로 입력해 주세요.");
  if (plan.fields.emergencyMonths===""||!Number.isInteger(number(plan.fields.emergencyMonths))||number(plan.fields.emergencyMonths)<1||number(plan.fields.emergencyMonths)>24) problems.push("비상자금 목표 기간은 1~24개월로 입력해 주세요.");
  if (plan.fields.retirementAge===""||!Number.isInteger(number(plan.fields.retirementAge))||number(plan.fields.retirementAge)<40||number(plan.fields.retirementAge)>100) problems.push("은퇴 예정 나이는 40~100세로 입력해 주세요.");
  if (plan.fields.retirementYears===""||!Number.isInteger(number(plan.fields.retirementYears))||number(plan.fields.retirementYears)<1||number(plan.fields.retirementYears)>60) problems.push("은퇴 후 계획 기간은 1~60년으로 입력해 주세요.");
  if (plan.fields.retirementMonthly===""||!Number.isFinite(number(plan.fields.retirementMonthly))||number(plan.fields.retirementMonthly)<0) problems.push("은퇴 후 희망 생활비를 확인해 주세요.");
  if (!["unknown","yes","no"].includes(plan.fields.medicalCoverage)) problems.push("실손의료보험 가입 여부를 확인해 주세요.");
  if (!Number.isInteger(number(plan.fields.childrenCount))||number(plan.fields.childrenCount)<0||number(plan.fields.childrenCount)>20) problems.push("자녀 수는 0~20명의 정수로 입력해 주세요.");
  if (number(plan.fields.debtRate)>50) problems.push("기존 부채 금리는 50% 이하로 입력해 주세요.");
  if (number(plan.fields.annualReturn)<-50 || number(plan.fields.annualReturn)>50) problems.push("연 수익률은 -50%~50%로 입력해 주세요.");
  if (plan.fields.inflationRate===""||number(plan.fields.inflationRate)<-10 || number(plan.fields.inflationRate)>30) problems.push("목표 물가상승률은 -10%~30%로 입력해 주세요. 0%도 직접 입력할 수 있습니다.");
  const start=validMonth(plan.fields.startMonth)?monthIndex(plan.fields.startMonth):0;
  for (const goal of plan.goals) {
    if (!String(goal.name || "").trim()) problems.push("목표 이름을 입력해 주세요.");
    if (!validMonth(goal.date) || monthIndex(goal.date)<start || monthIndex(goal.date)>start+359) problems.push("목표 시점은 시작월부터 30년 이내여야 합니다.");
    if (goal.amount==="" || !Number.isFinite(number(goal.amount)) || number(goal.amount)<=0 || number(goal.amount)>1000000) problems.push("목표금액은 0 초과~1,000,000만 원으로 입력해 주세요.");
  }
  for (const event of plan.events) {
    if (!validMonth(event.start) || monthIndex(event.start)<start || monthIndex(event.start)>start+359) problems.push("생활 변화 시점은 시작월부터 30년 이내여야 합니다.");
    if (event.type==="move" && number(event.newLoan)>number(event.newDeposit)) problems.push("새 전세대출은 새 보증금보다 클 수 없습니다.");
    if (event.type==="flow" && (event.months===""||!Number.isInteger(number(event.months)) || number(event.months)<0)) problems.push("지속 개월 수는 0 이상의 정수여야 합니다.");
    if (!String(event.name||"").trim()) problems.push("생활 변화 이름을 입력해 주세요.");
    if (event.type==="flow" && (number(event.months)>360||[event.incomeDelta,event.expenseDelta].some((value)=>value===""||!Number.isFinite(number(value))||Math.abs(number(value))>100000))) problems.push("소득·지출 변화는 월 ±100,000만 원, 기간은 0~360개월로 입력해 주세요.");
    if (event.type==="move" && ([event.newDeposit,event.newLoan].some((value)=>value===""||!Number.isFinite(number(value))||number(value)<0||number(value)>1000000)||event.loanRate===""||!Number.isFinite(number(event.loanRate))||number(event.loanRate)<0||number(event.loanRate)>30||event.expenseDelta===""||!Number.isFinite(number(event.expenseDelta))||Math.abs(number(event.expenseDelta))>100000)) problems.push("이사 보증금·대출·금리·월 주거비 증감 입력 범위를 확인해 주세요.");
    if (event.type!=="flow"&&event.type!=="move") problems.push("생활 변화 유형을 확인해 주세요.");
  }
  if (validMonth(plan.fields.startMonth)&&plan.events.every((event)=>validMonth(event.start))&&plan.events.length<=100) {
    const baseIncome=plan.members.reduce((sum,member)=>sum+number(member.income),0);
    const baseExpense=expenseIds.reduce((sum,id)=>sum+number(plan.fields[id]),0);
    let housingDelta=0;
    for(let t=start;t<=start+359;t++){
      for(const event of plan.events)if(event.type==="move"&&monthIndex(event.start)===t)housingDelta=number(event.expenseDelta);
      const active=plan.events.filter((event)=>event.type==="flow"&&t>=monthIndex(event.start)&&(number(event.months)===0||t<monthIndex(event.start)+number(event.months)));
      if(baseExpense+housingDelta+active.reduce((sum,event)=>sum+number(event.expenseDelta),0)<-1e-7){problems.push("생활 변화 후 월 생활지출은 0원 미만이 될 수 없습니다.");break;}
      if(baseIncome+active.reduce((sum,event)=>sum+number(event.incomeDelta),0)<-1e-7){problems.push("생활 변화 후 월 소득은 0원 미만이 될 수 없습니다.");break;}
    }
  }
  return [...new Set(problems)];
}
function simulate(plan, sampledMonthlyReturns=null) {
  const f=plan.fields;
  const start=monthIndex(f.startMonth);
  const lastRelevant=Math.max(start+59,...plan.goals.map((g)=>monthIndex(g.date)+12),...plan.events.map((e)=>monthIndex(e.start)+(e.type==="flow"?Math.max(12,number(e.months)):24)));
  const end=Math.min(start+359,lastRelevant);
  let cash=number(f.cash), investments=number(f.investments), deposit=number(f.currentDeposit), debt=number(f.debt);
  let leaseLoan=0, leaseRate=0, housingCostDelta=0, reserveFloor=0;
  const baseIncome=plan.members.reduce((sum,m)=>sum+number(m.income),0);
  const baseExpense=expenseIds.reduce((sum,id)=>sum+number(f[id]),0);
  const annualReturn=number(f.annualReturn)/100;
  const monthlyReturn=Math.pow(1+annualReturn,1/12)-1;
  const points=[], outcomes=[], eventNotes=[];
  const goalsByDate=plan.goals.map((g,i)=>({...g,index:i,currentAmount:number(g.amount),amount:goalFutureValue(g.amount,f.startMonth,g.date,f.inflationRate ?? 0)})).sort((a,b)=>monthIndex(a.date)-monthIndex(b.date)||number(a.priority)-number(b.priority)||a.index-b.index);
  for(let t=start;t<=end;t++){
    const month=monthString(t);
    const moving=plan.events.filter((e)=>e.type==="move"&&e.start===month);
    for(const event of moving){
      const equity=number(event.newDeposit)-number(event.newLoan);
      cash+=deposit-leaseLoan-equity;
      deposit=number(event.newDeposit);leaseLoan=number(event.newLoan);leaseRate=number(event.loanRate);housingCostDelta=number(event.expenseDelta);
      eventNotes.push({month,name:event.name,description:`이전 보증금과 기존 전세대출 정산·새 자기자금 ${money(equity)} 투입`});
    }
    let income=baseIncome, expense=baseExpense+housingCostDelta;
    for(const event of plan.events.filter((e)=>e.type==="flow")){
      const began=monthIndex(event.start), duration=number(event.months);
      if(t>=began&&(duration===0||t<began+duration)){income+=number(event.incomeDelta);expense+=number(event.expenseDelta);}
      if(t===began) eventNotes.push({month,name:event.name,description:"월 소득·지출 변화 시작"});
    }
    const oldDebtInterest=debt*number(f.debtRate)/100/12;
    const principal=Math.min(Math.max(0,number(f.debtPayment)),debt);
    debt-=principal;
    const leaseInterest=leaseLoan*leaseRate/100/12;
    const netFlow=income-expense-principal-oldDebtInterest-leaseInterest;
    cash+=netFlow;
    investments*=1+(sampledMonthlyReturns?sampledMonthlyReturns[t-start]:monthlyReturn);
    const plannedInvestment=Math.max(0,number(f.monthlyInvestment));
    const invested=Math.min(plannedInvestment,Math.max(0,cash));
    const investmentShortfall=plannedInvestment-invested;
    cash-=invested;investments+=invested;
    const freeCashFlow=netFlow-number(f.monthlySavings ?? 0)-invested;
    for(const goal of goalsByDate.filter((g)=>g.date===month)){
      const available=cash+investments;
      const spendable=available-reserveFloor;
      const gap=spendable-number(goal.amount);
      const funded=goal.type==="reserve"?0:Math.min(number(goal.amount),Math.max(0,spendable));
      outcomes.push({index:goal.index,name:goal.name,date:goal.date,currentAmount:goal.currentAmount,amount:number(goal.amount),type:goal.type,available:spendable,gap,met:gap>=-1e-7,funded,unfunded:goal.type==="reserve"?Math.min(number(goal.amount),Math.max(0,-gap)):number(goal.amount)-funded});
      if(goal.type==="reserve") reserveFloor+=number(goal.amount);
      else {
        cash-=funded;
        if(cash<0&&investments>0){const transfer=Math.min(-cash,investments);cash+=transfer;investments-=transfer;}
      }
    }
    points.push({month,cash,investments,liquid:cash+investments,deposit,debt,leaseLoan,netWorth:cash+investments+deposit+number(f.pension)+number(f.otherAssets)-debt-leaseLoan,income,expense:expense+oldDebtInterest+leaseInterest+principal,plannedInvestment,invested,investmentShortfall,freeCashFlow,netFlow});
  }
  const monthlyDebtService=Math.min(number(f.debtPayment),number(f.debt))+number(f.debt)*number(f.debtRate)/100/12;
  const preSavingsSurplus=baseIncome-baseExpense-monthlyDebtService;
  const monthlySavings=number(f.monthlySavings ?? 0);
  const monthlyInvestment=number(f.monthlyInvestment);
  const currentSurplus=preSavingsSurplus-monthlySavings-monthlyInvestment;
  const monthlyOutflow=baseExpense+monthlyDebtService;
  const emergencyTarget=monthlyOutflow*number(f.emergencyMonths);
  const pensionKnown=f.expectedPensionMonthly!=="";
  const pensionIncome=pensionKnown?number(f.expectedPensionMonthly):0;
  const retirementMonthlyGap=Math.max(0,number(f.retirementMonthly)-pensionIncome);
  const retirementCapital=retirementMonthlyGap*12*number(f.retirementYears);
  const diagnostics={monthlyDebtService,monthlyOutflow,emergencyTarget,emergencyGap:Math.max(0,emergencyTarget-number(f.cash)),liquidityMonths:monthlyOutflow>0?number(f.cash)/monthlyOutflow:null,savingRate:baseIncome>0?currentSurplus/baseIncome:null,debtServiceRate:baseIncome>0?monthlyDebtService/baseIncome:null,consumptionRate:baseIncome>0?baseExpense/baseIncome:null,retirementMonthlyGap,retirementCapital,pensionKnown};
  return {start:plan.fields.startMonth,end:monthString(end),baseIncome,baseExpense,preSavingsSurplus,monthlySavings,monthlyInvestment,currentSurplus,currentNetWorth:number(f.cash)+number(f.investments)+number(f.currentDeposit)+number(f.pension)+number(f.otherAssets)-number(f.debt),points,outcomes,eventNotes,reserveFloor,investmentShortfallMonths:points.filter((point)=>point.investmentShortfall>1e-7).length,diagnostics};
}
function update() {
  const plan=getPlan(), errors=validate(plan);
  persistPlan(plan);
  renderPolicies();
  $("validation").hidden=page!=="results"||errors.length===0;$("validation").textContent=errors.join(" ");
  $("plan-validation").hidden=!formError;$("plan-validation").textContent=formError;
  if(page==="plan") $("planner-status").textContent=planComplete?"완료한 계획을 수정하고 있습니다. 변경 후 결과를 다시 만들어 주세요.":planSource==="sample"?"샘플 계획을 불러왔습니다. 값을 바꿔 기능을 체험하거나 새 계획을 시작해 보세요.":planSource==="b"?"이전 샘플 계획을 수정하고 있습니다.":"작성 중인 계획입니다. 입력 내용은 현재 탭에서 이어서 쓸 수 있습니다.";
  if(errors.length){
    latest=null;
    ["metric-final","metric-net","metric-surplus","metric-goals","hero-surplus"].forEach((id)=>$(id).textContent="—");
    $("asset-net").textContent=["cash","investments","currentDeposit","pension","otherAssets","debt"].some((id)=>plan.fields[id]!=="")?money(["cash","investments","currentDeposit","pension","otherAssets"].reduce((sum,id)=>sum+number(plan.fields[id]),0)-number(plan.fields.debt)):"—";
    const hasExpense=expenseIds.some((id)=>plan.fields[id]!=="");
    const enteredIncome=plan.members.filter((member)=>member.income!=="").reduce((sum,member)=>sum+number(member.income),0);
    const baseExpense=expenseIds.reduce((sum,id)=>sum+number(plan.fields[id]),0);
    $("flow-expense").textContent=hasExpense?money(baseExpense):"—";
    $("flow-surplus").textContent=hasExpense&&plan.members.some((member)=>member.income!=="")?money(enteredIncome-baseExpense-Math.min(number(plan.fields.debtPayment),number(plan.fields.debt))-number(plan.fields.debt)*number(plan.fields.debtRate)/100/12-number(plan.fields.monthlySavings)-number(plan.fields.monthlyInvestment)):"—";
    $("result-period").textContent="입력 확인 필요";$("hero-period").textContent="입력 확인 필요";$("hero-primary-label").textContent="입력 확인 필요";$("hero-secondary").textContent="계획 입력값을 확인해 주세요.";$("result-narrative").textContent="입력 항목을 확인하면 결과가 다시 표시됩니다.";$("hero-goals").innerHTML="";$("hero-line").innerHTML="";$("chart").innerHTML="";$("diagnosis-content").innerHTML="";$("goal-results").innerHTML="";$("benchmarks").innerHTML="";return;
  }
  const result=simulate(plan);latest={plan,result};
  $("result-period").textContent=monthLabel(result.start)+" → "+monthLabel(result.end);
  $("metric-final").textContent=money(result.points.at(-1).liquid);
  $("metric-net").textContent=money(result.currentNetWorth);
  $("metric-surplus").textContent=money(result.currentSurplus);
  $("metric-goals").textContent=result.outcomes.filter((g)=>g.met).length+" / "+result.outcomes.length+"개";
  $("asset-net").textContent=money(result.currentNetWorth);
  $("flow-expense").textContent=money(result.baseExpense);
  $("flow-surplus").textContent=money(result.currentSurplus);
  renderHero(plan,result);
  const missed=result.outcomes.find((g)=>!g.met);
  const firstGoal=result.outcomes[0];
  $("result-narrative").textContent=missed?`${monthLabel(missed.date)} ‘${missed.name||"이름 없는 목표"}’ 목표에 ${money(-missed.gap)} 부족합니다.`:firstGoal?`${monthLabel(firstGoal.date)} ‘${firstGoal.name||"이름 없는 목표"}’ 목표는 현재 가정에서 준비할 수 있습니다.`:"목표를 추가하면 필요한 시점의 자금이 충분한지 확인할 수 있습니다.";
  renderChart(result,plan);renderDiagnosis(plan,result);renderGoals(result);renderBenchmarks(plan,result);
}
function renderDiagnosis(plan,result) {
  const f=plan.fields,d=result.diagnostics;
  const ratio=(value)=>value===null?"계산 불가":`${fmt(value*100,1)}%`;
  const income=Math.max(1,result.baseIncome);
  const portions=[
    {name:"생활지출",value:result.baseExpense,color:"#315bd4"},
    {name:"부채 상환·이자",value:d.monthlyDebtService,color:"#8ba1cd"},
    {name:"정기 저축·투자 이체",value:result.monthlySavings+result.monthlyInvestment,color:"#7495c5"},
    {name:"계획상 이체 후 현금 잉여",value:Math.max(0,result.currentSurplus),color:"#28a68a"},
  ];
  const assetParts=[
    {name:"현금·예적금",value:number(f.cash)},
    {name:"투자자산",value:number(f.investments)},
    {name:"주거 보증금",value:number(f.currentDeposit)},
    {name:"연금·청약",value:number(f.pension)},
    {name:"기타 자산",value:number(f.otherAssets)},
  ];
  const assetTotal=assetParts.reduce((sum,item)=>sum+item.value,0);
  const horizons=[{name:"단기 · 3년 이내",min:0,max:36},{name:"중기 · 3~10년",min:37,max:120},{name:"장기 · 10년 초과",min:121,max:Infinity}];
  const start=monthIndex(result.start);
  $("diagnosis-content").innerHTML=`
    <div class="diagnosis-grid">
      <section class="diagnosis-panel"><h4>월 소득의 사용처</h4><p>생활지출·상환 후 잉여 ${money(result.preSavingsSurplus)}에서 정기 저축 ${money(result.monthlySavings)}과 투자 이체 ${money(result.monthlyInvestment)}를 나누면 현금 잉여는 ${money(result.currentSurplus)}입니다.</p><div class="flow-bar" role="img" aria-label="생활지출 ${money(result.baseExpense)}, 부채 상환과 이자 ${money(d.monthlyDebtService)}, 정기 저축·투자 이체 ${money(result.monthlySavings+result.monthlyInvestment)}, 계획상 이체 후 현금 잉여 ${money(result.currentSurplus)}">${portions.map((item)=>`<span style="width:${Math.max(0,Math.min(100,item.value/income*100))}%;background:${item.color}"></span>`).join("")}</div><dl>${portions.map((item)=>`<div><dt>${item.name}</dt><dd>${money(item.name==="계획상 이체 후 현금 잉여"?result.currentSurplus:item.value)}</dd></div>`).join("")}</dl><small>저축 이체는 현금·예적금에 남고 투자 이체는 투자자산으로 옮깁니다. 둘 다 총자산에서 다시 차감하지 않습니다. 소비지출률 ${ratio(d.consumptionRate)} · 부채상환비율 ${ratio(d.debtServiceRate)} · 현금 잉여비율 ${ratio(d.savingRate)}. 소득이 0이면 비율을 계산하지 않습니다.</small></section>
      <section class="diagnosis-panel"><h4>현재 자산 구성</h4><p>자산 합계 ${money(assetTotal)} · 순자산 ${money(result.currentNetWorth)}</p><div class="asset-bars">${assetParts.map((item)=>`<div><span>${item.name}</span><div><i style="width:${assetTotal?Math.max(0,Math.min(100,item.value/assetTotal*100)):0}%"></i></div><strong>${money(item.value)}</strong></div>`).join("")}</div><small>보증금·연금·기타 자산은 목표일의 가용 자금에 자동 포함하지 않습니다.</small></section>
    </div>
    <div class="diagnosis-metrics"><div><span>비상자금 목표</span><strong>${money(d.emergencyTarget)}</strong><small>월 지출·상환 ${money(d.monthlyOutflow)} × ${escapeHtml(f.emergencyMonths)}개월</small></div><div><span>현금으로 버틸 수 있는 기간</span><strong>${d.liquidityMonths===null?"계산 불가":`${fmt(d.liquidityMonths,1)}개월`}</strong><small>현금·예적금만 반영 · 목표까지 ${money(d.emergencyGap)} ${d.emergencyGap>0?"부족":"충족"}</small></div><div><span>노후 필요 자금 참고액</span><strong>${money(d.retirementCapital)}</strong><small>${d.pensionKnown?`입력한 예상 연금 반영 · 현재 적립자산은 차감하지 않음`:`예상 연금 미입력 · 연금 0원 가정`}</small></div></div>
    <div class="diagnosis-grid lower"><section class="diagnosis-panel"><h4>보장 정보</h4><dl><div><dt>사망보장금</dt><dd>${f.lifeCoverage===""?"미입력":money(f.lifeCoverage)}</dd></div><div><dt>실손의료보험</dt><dd>${{yes:"가입",no:"미가입",unknown:"확인하지 않음"}[f.medicalCoverage]}</dd></div></dl><small>가족의 필요보장액, 보험 약관과 면책 사항은 입력되지 않아 적정성을 판정하지 않습니다.</small></section><section class="diagnosis-panel"><h4>기간별 목표</h4><dl>${horizons.map((h)=>{const group=result.outcomes.filter((g)=>{const months=monthIndex(g.date)-start;return months>=h.min&&months<=h.max;});return `<div><dt>${h.name}</dt><dd>${group.length}개 · ${money(group.reduce((sum,g)=>sum+g.amount,0))}</dd></div>`;}).join("")}</dl><small>목표월 필요액 합계 · 연 물가 가정 ${fmt(number(f.inflationRate ?? 0),1)}%. 같은 목표를 두 번 합산하지 않았습니다.</small></section></div>
    ${result.investmentShortfallMonths?`<p class="diagnosis-note">현금이 부족해 계획한 월 투자 이체를 모두 실행하지 못한 달이 ${result.investmentShortfallMonths}개월 있습니다. 자산 전망에는 실제 이체한 금액만 반영했습니다.</p>`:""}
    <p class="diagnosis-note">노후 참고액은 (희망 생활비 − 입력한 예상 연금액) × 12개월 × 계획 연수입니다. 물가·세금·수익률·은퇴 전 추가 적립은 반영하지 않았습니다. 보험은 입력 사실만 표시합니다.</p>`;
}
function renderHero(plan,result) {
  $("hero-period").textContent=monthLabel(result.start)+"부터";
  const nearest=result.outcomes[0];
  $("hero-primary-label").textContent=nearest?`${monthLabel(nearest.date)} · ${nearest.name||"이름 없는 목표"}`:"계획상 저축·투자 후 현금 잉여";
  $("hero-surplus").textContent=nearest?`${money(Math.abs(nearest.gap))} ${nearest.met?"여유":"부족"}`:money(result.currentSurplus);
  $("hero-surplus").classList.toggle("is-short",Boolean(nearest&&!nearest.met));
  $("hero-secondary").textContent=nearest?`목표 ${money(nearest.amount)} · 해당 월 사용 가능 ${money(nearest.available)}`:"소득에서 생활지출·상환·정기 이체를 뺀 현금 잉여";
  const upcoming=plan.goals.slice().sort((a,b)=>monthIndex(a.date)-monthIndex(b.date)).slice(0,2);
  $("hero-goals").innerHTML=`<span>오늘</span>${upcoming.map((g)=>`<span>${escapeHtml(monthLabel(g.date))}<br>${escapeHtml(g.name||"이름 없는 목표")}</span>`).join("")}${upcoming.length?"":"<span>첫 목표를 입력해 보세요</span>"}`;
  const points=result.points, values=points.map((p)=>p.liquid);
  const low=Math.min(...values), high=Math.max(...values), spread=Math.max(1,high-low);
  const x=(i)=>520*i/(points.length-1||1), y=(value)=>118-106*(value-(low-spread*.12))/(spread*1.24);
  const path=points.map((p,i)=>`${i?"L":"M"}${x(i).toFixed(1)} ${y(p.liquid).toFixed(1)}`).join(" ");
  const goalDates=new Set(plan.goals.map((goal)=>goal.date));
  const marks=points.map((p,i)=>goalDates.has(p.month)?`<circle cx="${x(i).toFixed(1)}" cy="${y(p.liquid).toFixed(1)}" r="4"/>`:"").join("");
  $("hero-line").innerHTML=`<path d="M0 118 L520 118" class="axis"/><path d="${path}" class="trajectory"/>${marks}`;
}
function renderBenchmarks(plan,result) {
  const f=plan.fields;
  const wedding=plan.goals.some((g)=>g.category==="marriage");
  const young=plan.members.length>0&&plan.members.every((m)=>m.age!==""&&number(m.age)<=39);
  const cards=[
    {title:"월 소비지출",value:"293.2만 원",my:`내 입력 ${money(result.baseExpense)}/월`,scope:"2026년 2분기 · 전국 1인 이상 일반가구 평균. 내 입력에는 지출 범위 차이가 있을 수 있습니다.",url:"https://mods.go.kr/boardDownload.es?bid=214&list_no=446633&seq=1"},
    {title:"월 가구소득",value:"529.5만 원",my:`내 월 실수령 ${money(result.baseIncome)}`,scope:"2026년 2분기 · 전국 1인 이상 일반가구 평균 소득. 세전·세후 정의가 달라 직접 비교할 수 없습니다.",url:"https://mods.go.kr/boardDownload.es?bid=214&list_no=446633&seq=1"},
    {title:young?"39세 이하 가구주 순자산":"전체 가구 순자산",value:young?"2억 1,950만 원":"4억 7,144만 원",my:`내 입력 순자산 ${money(result.currentNetWorth)}`,scope:young?"2025년 3월 말 · 가구주 39세 이하 평균. 구성원 나이만으로 가구주 연령은 확인되지 않습니다.":"2025년 3월 말 · 전체 가구 평균. 연령과 주택 보유 구성에 따라 차이가 큽니다.",url:young?"https://mods.go.kr/boardDownload.es?bid=246&list_no=443849&seq=5":"https://mods.go.kr/board.es?act=view&bid=215&list_no=439535&mid=a10301010000"},
  ];
  if(f.annualGross!=="") cards.push({title:"연 가구소득",value:"7,427만 원",my:`내 연 세전소득 ${money(f.annualGross)}`,scope:"2024년 · 전체 가구 평균 소득. 내 입력의 세전 근로소득과 조사 소득 범위가 다를 수 있습니다.",url:"https://mods.go.kr/board.es?act=view&bid=215&list_no=439535&mid=a10301010000"});
  if(wedding) cards.push({title:"결혼서비스 계약",value:"3,154만 원",my:"결혼 목표는 전체 비용일 수 있음",scope:"2026년 8월 · 서울 강남 외 평균. 대관·식대·기본장식·스드메만 포함, 선택품목은 제외합니다.",url:"https://www.price.go.kr/tprice/portal/wedding/areaStatistic.do"});
  $("benchmarks").innerHTML=cards.map((c)=>`<article class="benchmark-card"><span>${escapeHtml(c.title)} · 공식 평균</span><strong>${escapeHtml(c.value)}</strong><small>${escapeHtml(c.my)}</small><p>${escapeHtml(c.scope)}</p><a href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer">원문 확인 ↗</a></article>`).join("");
}
function renderGoals(result) {
  if(!result.outcomes.length){$("goal-results").innerHTML='<p class="goal-empty">목표를 추가하면 시점별 결과가 이곳에 표시됩니다.</p>';return;}
  $("goal-results").innerHTML=result.outcomes.map((goal)=>`<div class="goal-row"><div><strong>${escapeHtml(goal.name||"이름 없는 목표")}</strong><small>${monthLabel(goal.date)} · ${goal.type==="reserve"?"유지할 자금":"사용할 돈"} · 현재가치 ${money(goal.currentAmount)} → 목표월 필요액 ${money(goal.amount)}</small></div><div class="goal-value ${goal.met?"":"short"}"><strong>${goal.met?"충족":"부족 "+money(-goal.gap)}</strong><small>목표일 사용 가능 ${money(goal.available)}</small></div></div>`).join("");
}
function renderChart(result,plan) {
  const samples=result.points, w=700,h=250,left=49,right=15,top=15,bottom=31, plotW=w-left-right,plotH=h-top-bottom;
  const values=samples.map((p)=>p.liquid);
  const min=Math.min(0,...values),max=Math.max(1,...values),pad=(max-min)*.1||1,lo=min-pad,hi=max+pad;
  const x=(i)=>left+i/(samples.length-1||1)*plotW;
  const y=(v)=>top+(hi-v)/(hi-lo)*plotH;
  const path=samples.map((p,i)=>(i?"L":"M")+x(i).toFixed(1)+" "+y(p.liquid).toFixed(1)).join(" ");
  const area=path+` L ${x(samples.length-1)} ${h-bottom} L ${left} ${h-bottom} Z`;
  const grid=Array.from({length:5},(_,i)=>{const v=lo+(hi-lo)*i/4,yy=y(v);return `<line x1="${left}" y1="${yy}" x2="${w-right}" y2="${yy}" stroke="#e9efe9"/><text x="${left-8}" y="${yy+3}" text-anchor="end" font-size="10" fill="#9aa9a0">${escapeHtml(fmt(v))}</text>`;}).join("");
  const ticks=[];for(let i=0;i<samples.length;i++){if(i===0||i===samples.length-1||(samples[i].month.endsWith("-01")&&i>=6&&samples.length-1-i>=6))ticks.push(i);}
  const labels=ticks.map((i)=>`<text x="${x(i)}" y="${h-8}" text-anchor="middle" font-size="10" fill="#9aa9a0">${samples[i].month.slice(0,4)}${i===0?"."+samples[i].month.slice(5):""}</text>`).join("");
  const marked=new Set([...plan.goals.map((g)=>g.date),...plan.events.map((e)=>e.start)]);
  const marks=samples.map((p,i)=>marked.has(p.month)?`<circle cx="${x(i)}" cy="${y(p.liquid)}" r="5" fill="#e6a96b" stroke="white" stroke-width="2"><title>${escapeHtml(p.month)}: ${escapeHtml(money(p.liquid))}</title></circle>`:"").join("");
  $("chart").innerHTML=`<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#557be9" stop-opacity=".16"/><stop offset="1" stop-color="#557be9" stop-opacity="0"/></linearGradient></defs>${grid}<path d="${area}" fill="url(#chart-fill)"/><path d="${path}" fill="none" stroke="#315bd4" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>${marks}${labels}</svg>`;
  $("chart").setAttribute("aria-label",`${monthLabel(result.start)}부터 ${monthLabel(result.end)}까지 가용 자금: 시작 ${money(samples[0].liquid)}, 종료 ${money(samples.at(-1).liquid)}`);
}
function renderPolicies(){
  const categories=["내 목표","전체","공통","주거","출산·육아","교육","취업","건강","노후"];
  const related=new Set(["공통"]);
  for(const goal of goals){
    const mapped={housing:"주거",marriage:"주거",childcare:"출산·육아",education:"교육",retirement:"노후"}[goal.category];
    if(mapped)related.add(mapped);
  }
  $("policy-filters").innerHTML=categories.map((c)=>`<button type="button" data-filter="${escapeHtml(c)}" class="${policyFilter===c?"active":""}">${escapeHtml(c)}</button>`).join("");
  $("policy-grid").innerHTML=policySources.filter((s)=>policyFilter==="전체"||(policyFilter==="내 목표"?related.has(s.category):s.category===policyFilter)).map((s)=>`<article class="policy-card"><span class="policy-type">${escapeHtml(s.category)}</span><h3>${escapeHtml(s.title)}</h3><p>${escapeHtml(s.description)}</p><small class="policy-meta">${escapeHtml(s.agency)} · ${s.checkedAt?"원문 대조 완료":"공식 목록 링크"}</small><a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">공식 자료 열기 ↗</a></article>`).join("");
}
function download(filename,type,content) {
  const url=URL.createObjectURL(new Blob([content],{type}));
  const a=document.createElement("a");a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function chatAnswer(query){
  const q=query.replace(/\s+/g,"");
  if(/정책|지원금|지원자격|혜택|법령|법률|제도|공식자료/.test(q)) return "‘제도와 근거’ 화면에 공식 기관의 원문 링크를 모았습니다. 이 사이트는 지원 자격과 지급액을 자동 확정하지 않습니다. 지역·소득·신청 시점 등 세부 조건을 원문에서 확인해 주세요.";
  if(/사건|휴직|이사|생활변화/.test(q)) return "‘목표와 변화’ 단계에서 소득·지출 증감과 지속 기간을 입력할 수 있습니다. 이사는 이전 보증금 반환, 새 보증금 자기자금, 새 전세대출 이자를 반영합니다. 기존 부채가 현재 전세대출인 경우에는 반환 시 상환 여부를 별도로 확인해 주세요.";
  if(!planComplete||!latest) return "아직 완성한 분석 결과가 없습니다. ‘계획 만들기’에서 가구·자산·월 지출·목표를 입력하고 마지막 단계의 ‘분석 결과 만들기’를 눌러 주세요. 정책 자료나 이사 입력 방법은 지금도 안내할 수 있습니다.";
  const {plan,result}=latest;
  if(/요약|전체결과|현재결과/.test(q)) {
    const met=result.outcomes.filter((goal)=>goal.met).length;
    const missed=result.outcomes.find((goal)=>!goal.met);
    return `현재 순자산은 ${money(result.currentNetWorth)}, 정기 계획상 저축·투자 후 현금 잉여는 ${money(result.currentSurplus)}입니다. 목표 ${result.outcomes.length}개 중 ${met}개가 현재 가정에서 충족됩니다.${missed?` 가장 가까운 부족 목표는 ‘${missed.name}’이며 ${money(-missed.gap)} 부족합니다.`:""} 입력한 소득·지출과 목표 시점을 기준으로 계산했습니다.`;
  }
  if(/비상자금|비상금|현금유지/.test(q)) return `입력한 비상자금 목표는 ${money(result.diagnostics.emergencyTarget)}이고 현재 현금·예적금은 ${money(number(plan.fields.cash))}입니다. ${result.diagnostics.emergencyGap>0?`${money(result.diagnostics.emergencyGap)} 부족합니다.`:"현재 현금이 목표액 이상입니다."} 목표액은 월 지출·상환 ${money(result.diagnostics.monthlyOutflow)}에 ${plan.fields.emergencyMonths}개월을 곱한 값입니다.`;
  if(/노후|은퇴|연금/.test(q)) return result.diagnostics.pensionKnown
    ? `입력한 희망 생활비와 예상 연금의 차이는 월 ${money(result.diagnostics.retirementMonthlyGap)}입니다. ${plan.fields.retirementYears}년간의 단순 명목 필요액은 ${money(result.diagnostics.retirementCapital)}입니다. 물가와 세금은 반영하지 않았습니다.`
    : `예상 연금 수령액이 없어 노후 부족액은 판정하지 않았습니다. 연금을 0원으로 놓은 참고액은 ${money(result.diagnostics.retirementCapital)}입니다. 입력 화면에서 예상 연금을 확인해 넣어 주세요.`;
  if(/보험|보장|실손/.test(q)) return `입력한 사망보장금은 ${plan.fields.lifeCoverage===""?"미입력":money(number(plan.fields.lifeCoverage))}이고 실손의료보험은 ${{yes:"가입",no:"미가입",unknown:"확인하지 않음"}[plan.fields.medicalCoverage]} 상태입니다. 보장 적정성은 가입 증권과 가족의 필요보장액을 확인해야 판단할 수 있습니다.`;
  if(/부채|빚|대출|이자|상환/.test(q)) return `입력한 현재 부채는 ${money(number(plan.fields.debt))}, 기존 부채의 월 원금 상환·이자 합계는 ${money(result.diagnostics.monthlyDebtService)}입니다. 이사 후 새 전세대출 이자는 해당 월부터 자금 흐름에 반영됩니다. 실제 대출 승인과 금리 변동은 계산하지 않습니다.`;
  if(/평균|통계|비교|보통/.test(q)) return "결과 아래 ‘공식 통계 참고값’에서 월 소비지출 293.2만 원, 월 가구소득 529.5만 원 등 국가데이터처 평균과 원문을 볼 수 있습니다. 내 월 소득은 실수령액이고 공식 가구소득과 정의가 달라 차액을 적정성 판단에 쓰지 않습니다.";
  if(/순자산|자산|재산/.test(q)) return `현재 입력 순자산은 ${money(result.currentNetWorth)}입니다. 현금·투자·보증금·연금·기타 자산에서 기존 부채를 뺀 값입니다. 목표에 쓸 수 있는 돈은 현금과 투자자산만 따로 계산합니다.`;
  if(/지출|생활비|저축|잉여/.test(q)) return `입력한 월 생활지출은 ${money(result.baseExpense)}, 부채 상환·이자와 생활지출을 뺀 잉여는 ${money(result.preSavingsSurplus)}입니다. 여기서 정기 저축 ${money(result.monthlySavings)}과 투자 이체 ${money(result.monthlyInvestment)}를 빼면 자유롭게 쓸 현금 잉여는 ${money(result.currentSurplus)}입니다. 저축은 현금·예적금에, 투자 이체는 투자자산에 남으므로 총자산의 지출로 중복 계산하지 않습니다.`;
  if(/목표|부족|달성/.test(q)) {
    const missed=result.outcomes.filter((g)=>!g.met);
    return missed.length ? `입력한 목표 ${result.outcomes.length}개 중 ${missed.length}개가 현재 가정에서 부족합니다. ${missed.slice(0,3).map((g)=>`${g.name}: ${money(-g.gap)} 부족`).join(" / ")}. 입력을 바꾼 뒤 ‘분석 결과 만들기’를 다시 눌러 확인해 주세요.` : `입력한 목표 ${result.outcomes.length}개가 현재 가정에서는 모두 충족됩니다. 미래 수익과 소득은 보장되지 않으므로 가정을 함께 확인해 주세요.`;
  }
  if(/수익|계산|가정|방법/.test(q)) return "매월 소득에서 지출과 부채 상환·대출 이자를 빼고, 목표일에는 필요한 돈을 차감합니다. 투자자산에는 입력한 고정 수익률을 월 복리로 적용합니다. 세금과 물가, 수익률 변동은 아직 반영하지 않습니다.";
  return "현재 계산 규칙만으로는 이 질문에 정확히 답하기 어렵습니다. AI 설명을 켜서 질문하거나 공식 자료를 확인해 주세요. 중요한 금융 판단은 전문가와 검토해 주세요.";
}
function appendMessage(text,role){const el=document.createElement("div");el.className="message "+role;el.textContent=text;$("chat-messages").appendChild(el);$("chat-messages").scrollTop=$("chat-messages").scrollHeight;return el;}
function policyQuestion(text){return /정책|지원금|지원자격|혜택|제도|세금|공제|보조금|수당|감면|법령|법률|절세|교육급여|부모급여|육아휴직|전세자금|청년미래적금|청약통장|전세대출|주택드림|버팀목|신혼부부|첫만남|바우처|디딤돌|신생아특례|국민연금|노령연금|주택연금|아동수당|학자금대출|퇴직연금|IRP|ISA|문화비|소득공제|취득세|세액공제|기본공제|증여재산공제|교육비공제|의료비공제|특별공급|특공/i.test(text.replace(/\s+/g,""));}
function appendPolicySources(element,sources){
  if(!sources.length)return;
  const list=document.createElement("div");list.className="message-sources";
  sources.forEach(source=>{
    if(!/^https:\/\//.test(source.url))return;
    const link=document.createElement("a");link.href=source.url;link.target="_blank";link.rel="noopener noreferrer";
    link.textContent=`${source.title}${source.locators?.[0]?` · ${source.locators[0]}`:""}`;list.appendChild(link);
  });
  element.appendChild(list);
  $("chat-messages").scrollTop=$("chat-messages").scrollHeight;
}
function chatSummary(){
  if(!planComplete||!latest)return {};
  const {result}=latest;
  return {monthlyIncome:result.baseIncome,monthlyExpense:result.baseExpense,currentSurplus:result.currentSurplus,currentNetWorth:result.currentNetWorth,
    goals:result.outcomes.slice(0,5).map(goal=>({date:goal.date,amount:goal.amount,gap:goal.gap}))};
}
async function ask(text){
  appendMessage(text,"user");
  if(/^(정책|정책자료|제도|공식자료)$/.test(text.replace(/\s+/g,""))){
    const message=appendMessage("검토한 정책의 원문과 점검일은 ‘제도와 근거’ 화면에서 분야별로 확인할 수 있습니다. 신청 시점의 자격과 금액은 각 기관의 원문에서 다시 확인해 주세요.","assistant");
    const links=document.createElement("div");links.className="message-sources";
    const link=document.createElement("a");link.href="./sources.html";link.textContent="제도와 근거 화면 열기 ↗";
    links.appendChild(link);message.appendChild(links);
    $("chat-messages").scrollTop=$("chat-messages").scrollHeight;
    return;
  }
  if(!policyQuestion(text)&&!$("chat-ai-optin").checked){appendMessage(chatAnswer(text),"assistant");return;}
  const controls=[...document.querySelectorAll(".chat-prompts button"),$("chat-form").querySelector("button")];
  controls.forEach(control=>{control.disabled=true;});
  const pending=appendMessage("답변을 작성하고 있습니다…","assistant");
  $("chat-messages").setAttribute("aria-busy","true");
  try{
    const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(policyQuestion(text)?{question:text,useAI:false}:{question:text,summary:chatSummary()})});
    const payload=await response.json();
    if(!response.ok||typeof payload.answer!=="string")throw Error(payload.error||"AI 연결에 문제가 생겼습니다.");
    pending.textContent=payload.answer;
    appendPolicySources(pending,Array.isArray(payload.sources)?payload.sources:[]);
  }catch(error){pending.textContent=policyQuestion(text)?"정책 자료를 불러오지 못했습니다. ‘제도와 근거’에서 공식 원문을 확인해 주세요.":`${error.message} ${chatAnswer(text)}`;}
  finally{controls.forEach(control=>{control.disabled=false;});$("chat-messages").removeAttribute("aria-busy");$("chat-messages").scrollTop=$("chat-messages").scrollHeight;}
}

const stepNames=["household","assets","cashflow","goals"];
const stepLabels=["가구","자산과 부채","매달의 흐름","목표와 변화"];
function stepRequirement(index,plan) {
  if(index===0){
    if(!validMonth(plan.fields.startMonth))return "계산 시작월을 입력해 주세요.";
    if(!plan.fields.householdType||!plan.fields.housingStatus)return "가구와 주거 형태를 선택해 주세요.";
    if(!plan.members.length||plan.members.some((member)=>!String(member.name||"").trim()||member.income===""||!Number.isFinite(number(member.income))||number(member.income)<0))return "구성원 이름과 월 실수령 소득을 입력해 주세요.";
  }
  if(index===1){
    if(!assetEntryIds.some((id)=>plan.fields[id]!==""))return "자산이나 부채 한 항목을 입력해 주세요. 없는 경우 0을 입력할 수 있습니다.";
    if(assetEntryIds.some((id)=>number(plan.fields[id])<0))return "자산과 부채는 0 이상으로 입력해 주세요.";
  }
  if(index===2){
    if(expenseIds.reduce((sum,id)=>sum+number(plan.fields[id]),0)<=0)return "한 달의 생활지출을 한 항목 이상 입력해 주세요.";
    if(expenseIds.some((id)=>number(plan.fields[id])<0))return "월 지출은 0 이상으로 입력해 주세요.";
  }
  return "";
}
function moveToStep(target) {
  const plan=getPlan();
  if(target>activeStep){
    for(let index=0;index<target;index++){
      const missing=stepRequirement(index,plan);
      if(missing){formError=missing;update();showStep(index,true);$("plan-validation").scrollIntoView({block:"center"});return;}
    }
  }
  formError="";update();showStep(target,true);
}
function showStep(index,focus=false) {
  activeStep=Math.max(0,Math.min(stepNames.length-1,index));
  stepNames.forEach((name,i)=>{
    const panel=$("step-"+name),button=document.querySelector(`[data-step-target="${name}"]`);
    panel.hidden=i!==activeStep;
    panel.classList.toggle("is-active",i===activeStep);
    if(i===activeStep)button.setAttribute("aria-current","step");else button.removeAttribute("aria-current");
  });
  $("step-progress").textContent=`${activeStep+1} / 4 · ${stepLabels[activeStep]}`;
  $("step-prev").disabled=activeStep===0;
  $("step-next").hidden=activeStep===stepNames.length-1;
  $("step-result").hidden=activeStep!==stepNames.length-1;
  if(page==="plan"){
    if(focus){$("planner").scrollIntoView({block:"start"});const heading=$("step-"+stepNames[activeStep]).querySelector("h3");heading.tabIndex=-1;heading.focus({preventScroll:true});}
  }
}
function showResultTab(name) {
  const selected=["timeline","diagnosis","goals","research","benchmarks"].includes(name)?name:"timeline";
  document.querySelectorAll("[data-result-tab]").forEach((button)=>{const active=button.dataset.resultTab===selected;button.setAttribute("aria-selected",String(active));button.tabIndex=active?0:-1;});
  document.querySelectorAll("[data-result-view]").forEach((panel)=>{
    panel.hidden=panel.dataset.resultView!==selected;
    panel.classList.toggle("is-active",panel.dataset.resultView===selected);
  });
}
function initializePage() {
  const stored=readStoredPlan();
  const demo=page==="plan"&&new URLSearchParams(location.search).get("demo")==="1";
  if(demo){planSource="sample";planComplete=false;loadPlan(examplePlan);history.replaceState(null,"",location.pathname+location.hash);}
  else if(stored){planSource=stored.source==="excel"?"sample":["sample","b","user","draft"].includes(stored.source)?stored.source:"user";planComplete=stored.complete===true;loadPlan(stored.plan);}
  else {if(page==="sources")policyFilter="전체";loadPlan(defaultPlan);}
  const ready=planComplete&&Boolean(latest);
  $("home-intro").hidden=ready;
  $("hero-saved").hidden=!ready;
  $("home-primary-action").innerHTML=ready?'내 계획 수정하기 <span aria-hidden="true">→</span>':'내 계획 시작하기 <span aria-hidden="true">→</span>';
  $("hero-preview-label").textContent=planSource==="sample"?"완료한 샘플 계획":planSource==="b"?"완료한 이전 샘플 계획":"완료한 내 계획";
  $("result-mode").textContent=planSource==="sample"?"샘플 계획":planSource==="b"?"이전 샘플 계획": "입력값 기준 계산";
  $("case-source-note").hidden=planSource!=="sample";
  document.querySelectorAll(".main-nav a").forEach((link)=>{if(link.getAttribute("href")==="./"+page+".html")link.setAttribute("aria-current","page");});
  if(page==="results"&&!ready){$("results-empty").hidden=false;$("results-content").hidden=true;}
  const initialStep=stepNames.indexOf(location.hash.replace("#step-",""));
  showStep(initialStep>=0?initialStep:0);
  const initialTab=location.hash==="#benchmarks-section"?"benchmarks":location.hash==="#research-view"?"research":location.hash==="#goal-results"?"goals":location.hash==="#diagnosis-view"?"diagnosis":"timeline";
  showResultTab(initialTab);
}

document.addEventListener("input",(event)=>{
  const card=event.target.closest(".dynamic-card");
  if(card){const collection={member:members,goal:goals,event:events}[card.dataset.kind];const object=collection[Number(card.dataset.index)];const prop=event.target.dataset.prop;if(object&&prop)object[prop]=event.target.type==="number"&&event.target.value!==""?number(event.target.value):event.target.value;}
  if(card||fixedIds.includes(event.target.id)){planSource="user";planComplete=false;formError="";update();}
});
document.addEventListener("change",(event)=>{const card=event.target.closest(".dynamic-card");if(card){const collection={member:members,goal:goals,event:events}[card.dataset.kind];const object=collection[Number(card.dataset.index)];const prop=event.target.dataset.prop;if(object&&prop)object[prop]=event.target.type==="number"&&event.target.value!==""?number(event.target.value):event.target.value;planSource="user";planComplete=false;formError="";update();}});
document.addEventListener("click",(event)=>{
  const remove=event.target.closest("[data-remove]");
  if(remove){const collection={member:members,goal:goals,event:events}[remove.dataset.remove];collection.splice(Number(remove.dataset.index),1);planSource="user";planComplete=false;formError="";renderDynamic();update();return;}
  const step=event.target.closest("[data-step-target]");
  if(step){moveToStep(stepNames.indexOf(step.dataset.stepTarget));return;}
  const resultTab=event.target.closest("[data-result-tab]");
  if(resultTab){showResultTab(resultTab.dataset.resultTab);return;}
  const filter=event.target.closest("[data-filter]");
  if(filter){policyFilter=filter.dataset.filter;renderPolicies();return;}
  const prompt=event.target.closest("[data-question]");
  if(prompt)ask(prompt.dataset.question);
});
document.querySelector(".result-tabs").addEventListener("keydown",(event)=>{
  if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
  event.preventDefault();
  const tabs=[...document.querySelectorAll("[data-result-tab]")];
  const current=tabs.findIndex((tab)=>tab.getAttribute("aria-selected")==="true");
  const next=event.key==="Home"?0:event.key==="End"?tabs.length-1:(current+(event.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length;
  showResultTab(tabs[next].dataset.resultTab);
  tabs[next].focus();
});
$("add-member").addEventListener("click",()=>{members.push({name:"",age:"",occupation:"",income:""});planSource="user";planComplete=false;renderDynamic();update();});
$("add-goal").addEventListener("click",()=>{goals.push({name:"",category:"other",priority:2,date:"",amount:"",type:"spend"});planSource="user";planComplete=false;renderDynamic();update();});
$("add-flow-event").addEventListener("click",()=>{events.push({type:"flow",name:"",start:"",months:12,incomeDelta:0,expenseDelta:0});planSource="user";planComplete=false;renderDynamic();update();});
$("add-move-event").addEventListener("click",()=>{events.push({type:"move",name:"",start:"",newDeposit:0,newLoan:0,loanRate:0,expenseDelta:0});planSource="user";planComplete=false;renderDynamic();update();});
$("reset-button").addEventListener("click",()=>{planSource="draft";planComplete=false;formError="";loadPlan(defaultPlan);showStep(0);});
$("example-button").addEventListener("click",()=>{planSource="sample";planComplete=false;formError="";loadPlan(examplePlan);showStep(0);});
$("download-data").addEventListener("click",()=>{if(latest)download("young-planner-scenario.json","application/json;charset=utf-8",JSON.stringify({...latest,source:planSource,exportedAt:new Date().toISOString()},null,2));});
$("download-report").addEventListener("click",()=>{
  if(!latest || typeof window.downloadPlannerPdf!=="function")return;
  const button=$("download-report");
  const status=$("report-download-status");
  const restore=()=>{button.disabled=false;button.innerHTML='PDF 보고서 다운로드 <span aria-hidden="true">↓</span>';};
  button.disabled=true;button.textContent="PDF 만드는 중...";status.textContent="PDF를 만들고 있습니다.";
  try { window.downloadPlannerPdf(latest.plan,latest.result,()=>{restore();status.textContent="PDF 다운로드를 요청했습니다. 브라우저 다운로드 목록에서 확인해 주세요.";},planSource); }
  catch(error) { console.error("PDF 생성 실패",error);restore();status.textContent="PDF를 만들지 못했습니다. 다시 시도해 주세요.";window.alert("PDF를 만들지 못했습니다. 다시 시도해 주세요."); }
  setTimeout(()=>{if(button.disabled){restore();status.textContent="PDF 생성이 지연됩니다. 다시 시도해 주세요.";}},60000);
});
function syncChatViewport(){
  const panel=$("chat-panel"),viewport=window.visualViewport;
  const touchDevice=window.matchMedia("(pointer: coarse)").matches||navigator.maxTouchPoints>0;
  const keyboardOpen=viewport&&touchDevice&&window.innerHeight-viewport.height>150;
  if(panel.hidden||!keyboardOpen){
    panel.style.removeProperty("bottom");
    panel.style.removeProperty("height");
    panel.style.removeProperty("max-height");
    return;
  }
  const bottom=Math.max(8,window.innerHeight-viewport.offsetTop-viewport.height+8);
  const height=Math.min(650,Math.max(80,viewport.height-16));
  panel.style.bottom=`${bottom}px`;
  panel.style.height=`${height}px`;
  panel.style.maxHeight=`${height}px`;
}
function closeChat(){
  $("chat-panel").hidden=true;
  syncChatViewport();
  $("chat-launcher").setAttribute("aria-expanded","false");
  $("chat-launcher").setAttribute("aria-label","플래너 도우미 열기");
  $("chat-launcher").focus();
}
$("chat-launcher").addEventListener("click",()=>{
  if(!$("chat-panel").hidden){closeChat();return;}
  $("chat-panel").hidden=false;
  $("chat-launcher").setAttribute("aria-expanded","true");
  $("chat-launcher").setAttribute("aria-label","플래너 도우미 닫기");
  syncChatViewport();
  if(window.matchMedia("(hover: hover) and (pointer: fine)").matches)$("chat-question").focus();
});
$("chat-close").addEventListener("click",closeChat);
$("chat-panel").addEventListener("keydown",event=>{if(event.key==="Escape"){event.preventDefault();closeChat();}});
window.visualViewport?.addEventListener("resize",syncChatViewport);
window.visualViewport?.addEventListener("scroll",syncChatViewport);
window.addEventListener("resize",syncChatViewport);
$("chat-form").addEventListener("submit",(event)=>{event.preventDefault();const input=$("chat-question"),value=input.value.trim();if(value){ask(value);input.value="";}});
$("step-prev").addEventListener("click",()=>moveToStep(activeStep-1));
$("step-next").addEventListener("click",()=>moveToStep(activeStep+1));
$("step-result").addEventListener("click",(event)=>{
  const errors=validate(getPlan());
  if(!errors.length){planComplete=true;formError="";persistPlan(getPlan());return;}
  event.preventDefault();planComplete=false;formError=errors.join(" ");update();
  const first=errors[0];
  showStep(/목표|생활 변화|이사|지속|전세대출/.test(first)?3:/수익률|지출|비상자금|은퇴/.test(first)?2:/자산|부채|금리|보장/.test(first)?1:0,true);
  $("plan-validation").scrollIntoView({block:"center"});
});
initializePage();
window.getPlannerSnapshot=()=>latest?deepClone(latest):null;
window.runPlannerScenario=(scenario,monthlyReturns)=>simulate(scenario,monthlyReturns);
