import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../dist/app.js", import.meta.url), "utf8");
const goalValue = readFileSync(new URL("../dist/goal-value.js", import.meta.url), "utf8");
const advanced = readFileSync(new URL("../dist/advanced.js", import.meta.url), "utf8");
const core = source.slice(0, source.indexOf("function update()"));
const chat = source.slice(source.indexOf("function chatAnswer(query)"), source.indexOf("function appendMessage("));
const storage = {value:null,getItem(){return this.value;}};
const planner = runInNewContext(`${goalValue}\n${core}\n${chat}\nglobalThis.planner = {
  defaultPlan, examplePlan, simulate, validate, readStoredPlan, chatAnswer, setLatest(value) { latest = value; planComplete = Boolean(value); }
}; planner`, { document: { body: { dataset: { page: "plan" } } }, sessionStorage:storage });
const monthlyInvestableAmount = runInNewContext(
  `${advanced.slice(0, advanced.indexOf("// Research results"))}\nmonthlyInvestableAmount`
);

function scenario({ members, fields, goals, events = [] }) {
  const plan = JSON.parse(JSON.stringify(planner.defaultPlan));
  plan.members = members;
  plan.goals = goals;
  plan.events = events;
  Object.assign(plan.fields, { startMonth: "2026-11", householdType: "single", housingStatus: "rent", ...fields });
  assert.deepEqual([...planner.validate(plan)], []);
  return { plan, result: planner.simulate(plan) };
}
const goal = (name, date, amount, type = "spend") => ({ name, date, amount, type, category: "other", priority: 1 });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.0001, `${actual} !== ${expected}`);

// Independent reserves cannot fund each other or be spent by a later goal.
const twoReserves = scenario({
  members:[{name:"가구",income:100}], fields:{cash:150,foodExpense:100},
  goals:[goal("비상자금","2026-11",100,"reserve"),goal("양육 준비","2026-11",100,"reserve")],
});
assert.deepEqual(Array.from(twoReserves.result.outcomes,(item)=>item.met),[true,false]);
near(twoReserves.result.reserveFloor,200);
const reserveThenSpend = scenario({
  members:[{name:"가구",income:100}], fields:{cash:150,foodExpense:100},
  goals:[goal("비상자금","2026-11",100,"reserve"),goal("결혼 비용","2026-11",100)],
});
assert.deepEqual(Array.from(reserveThenSpend.result.outcomes,(item)=>item.met),[true,false]);
near(reserveThenSpend.result.points[0].liquid,100);

const negativeExpense = JSON.parse(JSON.stringify(planner.defaultPlan));
negativeExpense.members=[{name:"가구",income:100}];
negativeExpense.fields={...negativeExpense.fields,startMonth:"2026-11",householdType:"single",housingStatus:"rent",cash:100,foodExpense:100};
negativeExpense.goals=[goal("목표","2027-11",100)];
negativeExpense.events=[{type:"flow",name:"지출 감소",start:"2026-12",months:2,incomeDelta:0,expenseDelta:-200}];
assert.ok(planner.validate(negativeExpense).some((message)=>message.includes("지출")));

const excessiveNumber=JSON.parse(JSON.stringify(negativeExpense));
excessiveNumber.events=[];excessiveNumber.fields.cash=1e308;
assert.ok(planner.validate(excessiveNumber).length>0);
for(const [change,expected] of [
  [plan=>{plan.members[0].age=121;},"나이"],
  [plan=>{plan.fields.inflationRate="";},"물가상승률"],
  [plan=>{plan.goals[0].amount=1000001;},"목표금액"],
  [plan=>{plan.events=[{type:"move",name:"이사",start:"2027-01",newDeposit:1000,newLoan:500,loanRate:"",expenseDelta:0}];},"이사"],
]){
  const bad=JSON.parse(JSON.stringify(negativeExpense));bad.events=[];change(bad);
  assert.ok(planner.validate(bad).some(message=>message.includes(expected)),expected);
}

// Deterministic combinations catch non-finite balances and accounting drift.
let randomState=139211;
const draw=(max)=>{randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;return randomState%max;};
for(let run=0;run<120;run++){
  const expense=100+draw(401),deposit=draw(8000),loan=draw(deposit+1);
  const {result}=scenario({
    members:[{name:"검산",income:100+draw(701),age:20+draw(61)}],
    fields:{cash:draw(5001),investments:draw(5001),debt:draw(3001),debtRate:draw(11),debtPayment:draw(101),foodExpense:expense,monthlySavings:draw(101),monthlyInvestment:draw(101),annualReturn:draw(31)-10,inflationRate:draw(6)},
    goals:[goal("지출 목표","2028-02",100+draw(5001)),goal("유지 목표","2028-02",100+draw(2001),"reserve")],
    events:[{type:"flow",name:"소득 변화",start:"2027-01",months:12,incomeDelta:draw(101),expenseDelta:draw(51)},
      {type:"move",name:"이사",start:"2027-05",newDeposit:deposit,newLoan:loan,loanRate:draw(11),expenseDelta:draw(51)}],
  });
  for(const point of result.points){
    for(const key of ["cash","investments","liquid","netWorth","income","expense","freeCashFlow","netFlow"])assert.ok(Number.isFinite(point[key]),`run ${run} ${key}`);
    near(point.liquid,point.cash+point.investments);
    near(point.netWorth,point.liquid+point.deposit-point.debt-point.leaseLoan);
  }
  for(const outcome of result.outcomes){
    near(outcome.gap,outcome.available-outcome.amount);
    assert.ok(outcome.funded>=0&&outcome.funded<=outcome.amount);
  }
}

// Investing requires an explicit return assumption; an empty field must not masquerade as 0%.
assert.equal(planner.defaultPlan.fields.annualReturn, "");
const missingReturn = JSON.parse(JSON.stringify(planner.examplePlan));
missingReturn.fields.annualReturn = "";
assert.ok(planner.validate(missingReturn).some((message) => message.includes("투자수익률")));
assert.equal(planner.examplePlan.fields.annualReturn, 5);
storage.value=JSON.stringify({version:1,source:"user",complete:true,plan:{...planner.examplePlan,fields:{...planner.examplePlan.fields,annualReturn:"0"}}});
assert.equal(planner.readStoredPlan().plan.fields.annualReturn, "");
assert.equal(planner.readStoredPlan().complete, false);
storage.value=JSON.stringify({version:2,source:"user",complete:true,plan:{...planner.examplePlan,fields:{...planner.examplePlan.fields,annualReturn:"0"}}});
assert.equal(planner.readStoredPlan().plan.fields.annualReturn, "0");
const missingDebtTerms = JSON.parse(JSON.stringify(planner.examplePlan));
missingDebtTerms.fields.debtRate = "";
assert.ok(planner.validate(missingDebtTerms).some((message) => message.includes("부채 연이율")));
const sampleAtZero = JSON.parse(JSON.stringify(planner.examplePlan));
sampleAtZero.fields.annualReturn = 0;
assert.ok(planner.simulate(planner.examplePlan).points.at(-1).investments > planner.simulate(sampleAtZero).points.at(-1).investments);

const single = scenario({
  members: [{ name: "1인 가구", income: 300, age: 27, occupation: "직장인" }],
  fields: { cash: 100, foodExpense: 200 },
  goals: [goal("단기 목표", "2026-11", 150)],
});
near(single.result.currentSurplus, 100);
near(single.result.currentNetWorth, 100);
near(single.result.outcomes[0].available, 200);
near(single.result.outcomes[0].gap, 50);
near(single.result.points[0].liquid, 50);
near(single.result.points[1].liquid, 150);

const couple = scenario({
  members: [{ name: "A", income: 300 }, { name: "B", income: 250 }],
  fields: { householdType: "couple", cash: 1000, investments: 200, annualReturn: 0, currentDeposit: 3000, debt: 600, debtPayment: 50, debtRate: 12, housingExpense: 100, foodExpense: 100, otherFixed: 50 },
  goals: [goal("결혼 준비", "2027-11", 2000)],
});
near(couple.result.baseIncome, 550);
near(couple.result.baseExpense, 250);
near(couple.result.currentNetWorth, 3600);
near(couple.result.diagnostics.monthlyDebtService, 56);
near(couple.result.currentSurplus, 244);
near(couple.result.points[0].cash, 1244);
near(couple.result.points[0].debt, 550);
near(couple.result.points[0].netWorth, 3894);

const exampleResult = planner.simulate(planner.examplePlan);
assert.deepEqual([...planner.validate(planner.examplePlan)], []);
near(exampleResult.baseIncome, 560);
near(exampleResult.baseExpense, 310);
near(exampleResult.preSavingsSurplus, 226);
near(exampleResult.currentSurplus, 126);
near(exampleResult.currentNetWorth, 6200);
assert.equal(planner.examplePlan.events[0].start, "2028-04");
assert.equal(planner.examplePlan.goals[0].amount, 1800);

// Savings stay liquid, while investment transfers change the asset mix.
const transfers = scenario({
  members: [{ name: "현금흐름 검산", income: 540 }],
  fields: { cash: 1000, investments: 200, annualReturn: 0, foodExpense: 360, monthlySavings: 50, monthlyInvestment: 40 },
  goals: [goal("장기 목표", "2027-11", 100)],
});
near(transfers.result.preSavingsSurplus, 180);
near(transfers.result.currentSurplus, 90);
near(transfers.result.points[0].freeCashFlow, 90);
near(transfers.result.points[0].netFlow, 180);
near(transfers.result.points[0].cash, 1140);
near(transfers.result.points[0].investments, 240);
near(transfers.result.points[0].liquid, 1380);
near(transfers.result.points[0].netWorth, 1380);
near(monthlyInvestableAmount(transfers.plan, transfers.result), 40);
near(monthlyInvestableAmount({fields:{monthlyInvestment:150}}, transfers.result), 130);

const noTransfer = JSON.parse(JSON.stringify(transfers.plan));
noTransfer.fields.monthlySavings = 0;
noTransfer.fields.monthlyInvestment = 0;
const noTransferResult = planner.simulate(noTransfer);
near(noTransferResult.points[0].liquid, transfers.result.points[0].liquid);
near(noTransferResult.points[0].netWorth, transfers.result.points[0].netWorth);

const inflated = scenario({
  members: [{ name: "목표 환산", income: 300 }],
  fields: { cash: 1000, foodExpense: 200, inflationRate: 2.5 },
  goals: [goal("1년 뒤 지출", "2027-11", 1000)],
});
near(inflated.result.outcomes[0].currentAmount, 1000);
near(inflated.result.outcomes[0].amount, 1025);
near(inflated.result.points[12].liquid, 1275);

const family = scenario({
  members: [{ name: "보호자", income: 500 }, { name: "자녀", income: 0 }],
  fields: { householdType: "family", childrenCount: 1, cash: 200, foodExpense: 300, childcareExpense: 100 },
  goals: [goal("교육비", "2027-11", 1000)],
  events: [{ type: "flow", name: "휴직", start: "2026-12", months: 3, incomeDelta: -300, expenseDelta: 0 }],
});
near(family.result.diagnostics.emergencyTarget, 1200);
near(family.result.diagnostics.emergencyGap, 1000);
near(family.result.points[0].cash, 300);
near(family.result.points[1].cash, 100);
near(family.result.points[3].cash, -300);
near(family.result.points[4].cash, -200);

const shortfall = scenario({
  members: [{ name: "적자 위험", income: 200 }],
  fields: { cash: 0, foodExpense: 180 },
  goals: [goal("주거자금", "2026-11", 1000)],
});
near(shortfall.result.outcomes[0].available, 20);
near(shortfall.result.outcomes[0].gap, -980);
assert.equal(shortfall.result.outcomes[0].met, false);
near(shortfall.result.points[0].liquid, 0);
near(shortfall.result.outcomes[0].funded, 20);
near(shortfall.result.outcomes[0].unfunded, 980);

const unfundedInvestment = scenario({
  members:[{name:"가구",income:100}],
  fields:{cash:0,foodExpense:100,monthlyInvestment:100,annualReturn:0},
  goals:[goal("장기 목표","2027-11",100)],
});
near(unfundedInvestment.result.currentSurplus,-100);
near(unfundedInvestment.result.points[0].invested,0);
near(unfundedInvestment.result.points[0].investmentShortfall,100);
assert.ok(unfundedInvestment.result.investmentShortfallMonths>0);

planner.setLatest(null);
assert.match(planner.chatAnswer("현재 결과 요약"), /계획|결과/);
assert.doesNotMatch(planner.chatAnswer("현재 결과 요약"), /입력값에 오류/);
planner.setLatest(shortfall);
assert.match(planner.chatAnswer("현재 결과 요약"), /현금 잉여/);
assert.match(planner.chatAnswer("목표별 부족액"), /980만 원 부족/);
assert.match(planner.chatAnswer("이사하면 어떻게 계산해?"), /보증금/);
assert.match(planner.chatAnswer("정책 자료"), /원문/);
assert.doesNotMatch(planner.chatAnswer("목표별 부족액"), /즉시 갱신/);
assert.match(planner.chatAnswer("비상자금은 얼마나 부족해?"), /540만 원 부족/);
assert.match(planner.chatAnswer("노후 준비는?"), /예상 연금 수령액이 없어/);
assert.match(planner.chatAnswer("보험 보장은 적절해?"), /적정성은 가입 증권/);
planner.setLatest(couple);
assert.match(planner.chatAnswer("대출 이자와 상환액은?"), /56만 원/);
assert.doesNotMatch(planner.chatAnswer("대출 이자와 상환액은?"), /정책/);

console.log("시나리오 6종, 이체·자산 보존·예시 계획, 챗봇 응답 검산 완료");
