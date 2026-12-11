"use strict";

(() => {
  const scope=typeof self!=="undefined"?self:window;
  const finite=(value)=>value!==null&&value!==undefined&&String(value).trim()!==""&&Number.isFinite(Number(value));
  function randomSource(seed) {
    let state=Number(seed)>>>0;
    if(!state)state=1;
    return ()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;};
  }
  function normal(random) {
    return Math.sqrt(-2*Math.log(Math.max(random(),1e-12)))*Math.cos(2*Math.PI*random());
  }
  function monteCarlo({initial,monthly,target,years,annualReturn,annualVol,trials=20000,seed=20261110}) {
    if([initial,monthly,target,years,annualReturn,annualVol,trials].some(value=>!finite(value)))throw Error("입력값은 숫자여야 합니다.");
    initial=Number(initial);monthly=Number(monthly);target=Number(target);years=Number(years);
    annualReturn=Number(annualReturn);annualVol=Number(annualVol);trials=Number(trials);
    if(initial<0||monthly<0||target<=0||years<=0||years>40||!Number.isInteger(years)||annualReturn<=-1||annualReturn>1||annualVol<0||annualVol>2||trials<1||trials>20000||!Number.isInteger(trials))throw Error("금액·기간·수익률·변동성 범위를 확인해 주세요.");
    const random=randomSource(seed),returns=annualReturn/12,vol=annualVol/Math.sqrt(12),months=years*12;
    const results=new Float64Array(trials);
    let success=0,mean=0;
    for(let draw=0;draw<trials;draw++){
      let wealth=initial;
      for(let month=0;month<months;month++){
        const monthlyReturn=Math.max(-1,returns+vol*normal(random));
        wealth=wealth*(1+monthlyReturn)+monthly;
        if(!Number.isFinite(wealth))throw Error("금액과 수익률이 계산 가능한 범위를 넘었습니다.");
      }
      results[draw]=wealth;mean+=wealth/trials;if(wealth>=target)success++;
    }
    results.sort();
    return {trials,years,successProbability:success/trials,mean,
      p5:results[Math.floor((trials-1)*.05)],median:results[Math.floor((trials-1)*.5)]};
  }
  function housing({prices=[60000,70000,80000],equity,annualRate,termYears,purchaseAge,retirementAge,currentSurplus,rent,livingAtRetirement}) {
    if([equity,annualRate,termYears,purchaseAge,retirementAge,currentSurplus,rent,livingAtRetirement].some(value=>!finite(value))||!Array.isArray(prices)||prices.length<1||prices.some(value=>!finite(value)))throw Error("주택 비교 입력값은 숫자여야 합니다.");
    equity=Number(equity);annualRate=Number(annualRate);termYears=Number(termYears);
    purchaseAge=Number(purchaseAge);retirementAge=Number(retirementAge);
    if(equity<0||annualRate<0||annualRate>0.3||termYears<1||termYears>40||!Number.isInteger(termYears)||purchaseAge<18||purchaseAge>100||!Number.isInteger(purchaseAge)||retirementAge<purchaseAge||retirementAge>100||!Number.isInteger(retirementAge)||rent<0||livingAtRetirement<0||prices.some(price=>Number(price)<=0||Number(price)>1000000||Number(price)<equity))throw Error("주택가격·자기자금·금리·상환기간·구입 나이를 확인해 주세요.");
    const months=termYears*12,elapsed=Math.min(months,Math.max(0,Math.floor((retirementAge-purchaseAge)*12)));
    return prices.map(value=>{
      const price=Number(value),loan=price-equity,rate=annualRate/12;
      const monthlyPayment=rate===0?loan/months:loan*rate/-Math.expm1(-months*Math.log1p(rate));
      const remaining=elapsed>=months?0:rate===0?loan-monthlyPayment*elapsed:
        monthlyPayment*-Math.expm1(-(months-elapsed)*Math.log1p(rate))/rate;
      const debtAtRetirement=Math.max(0,remaining);
      const paymentAtRetirement=debtAtRetirement>0.01?monthlyPayment:0;
      return {price,loan,monthlyPayment,currentBudgetAfterPurchase:Number(currentSurplus)+Number(rent)-monthlyPayment,
        debtAtRetirement,paymentAtRetirement,
        retirementMonthlyNeed:Number(livingAtRetirement)+paymentAtRetirement};
    });
  }
  scope.teamSimCore={monteCarlo,housing};
})();
