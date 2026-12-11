import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const context={self:{}};
vm.runInNewContext(readFileSync(new URL("../dist/team-simulations-core.js",import.meta.url),"utf8"),context);
const {monteCarlo,housing}=context.self.teamSimCore;

const base={initial:1500,monthly:160,target:25000,years:10,annualReturn:0,annualVol:0,trials:20,seed:7};
const noReturn=monteCarlo(base);
assert.equal(noReturn.mean,20700);
assert.equal(noReturn.successProbability,0);
assert.equal(monteCarlo({...base,target:20000}).successProbability,1);
assert.deepEqual(monteCarlo({...base,annualReturn:0.04,annualVol:0.12}),monteCarlo({...base,annualReturn:0.04,annualVol:0.12}));
assert.throws(()=>monteCarlo({...base,annualVol:-1}));
assert.throws(()=>monteCarlo({...base,initial:""}),/숫자/);
assert.throws(()=>monteCarlo({...base,annualReturn:"  "}),/숫자/);
assert.throws(()=>monteCarlo({...base,target:Infinity}),/숫자/);
const volatile=monteCarlo({...base,initial:1000,monthly:0,years:2,annualReturn:0,annualVol:2,trials:200});
assert.ok(volatile.p5>=0&&volatile.median>=0&&Number.isFinite(volatile.mean));
assert.throws(()=>monteCarlo({...base,initial:1e308,monthly:1e308,years:1,trials:1}),/계산 가능한 범위/);

const homes=housing({equity:30000,annualRate:0.04,termYears:30,purchaseAge:40,retirementAge:60,
  currentSurplus:120,rent:70,livingAtRetirement:260});
assert.deepEqual(Array.from(homes,row=>row.loan),[30000,40000,50000]);
assert.ok(homes[0].monthlyPayment<homes[1].monthlyPayment && homes[1].monthlyPayment<homes[2].monthlyPayment);
assert.ok(Math.abs(homes[2].monthlyPayment-238.708)<0.1);
const alternateRate=housing({equity:30000,annualRate:0.05,termYears:30,purchaseAge:40,retirementAge:60,
  currentSurplus:0,rent:0,livingAtRetirement:0});
assert.ok(Math.abs(alternateRate[2].monthlyPayment-268.4)<0.2);
assert.deepEqual(Array.from(housing({prices:[50000,60000,90000],equity:30000,annualRate:0.05,termYears:30,purchaseAge:40,retirementAge:60,
  currentSurplus:0,rent:0,livingAtRetirement:0}),row=>row.price),[50000,60000,90000]);
assert.ok(homes[2].debtAtRetirement>0 && homes[2].debtAtRetirement<homes[2].loan);
assert.equal(homes[2].retirementMonthlyNeed,260+homes[2].monthlyPayment);
assert.ok(homes[2].currentBudgetAfterPurchase<0);
assert.throws(()=>housing({equity:90000,annualRate:0.04,termYears:30,purchaseAge:40,retirementAge:60,
  currentSurplus:0,rent:0,livingAtRetirement:0}));
const homeInput={prices:[80000],equity:30000,annualRate:0.05,termYears:30,purchaseAge:40,retirementAge:60,
  currentSurplus:0,rent:0,livingAtRetirement:0};
assert.throws(()=>housing({...homeInput,annualRate:""}),/숫자/);
assert.throws(()=>housing({...homeInput,prices:[""]}),/숫자/);
assert.throws(()=>housing({...homeInput,prices:[0]}),/주택가격/);
assert.throws(()=>housing({...homeInput,purchaseAge:80}),/구입 나이/);
assert.throws(()=>housing({...homeInput,livingAtRetirement:-1}),/주택가격/);
const tinyRate=housing({...homeInput,annualRate:1e-12})[0];
assert.ok(Math.abs(tinyRate.monthlyPayment-50000/360)<1e-7);
assert.ok(Number.isFinite(tinyRate.debtAtRetirement));
console.log("team Monte Carlo and housing calculations OK");
