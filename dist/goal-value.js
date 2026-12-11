"use strict";

// Amounts are in 만원. The annual rate is a percent (2 means 2%).
// Keep the unrounded value for comparisons; round only when displaying money.
globalThis.goalFutureValue = function goalFutureValue(amount, startMonth, goalMonth, annualInflationPercent = 0) {
  const monthIndex = (value) => {
    if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
      throw new RangeError("월은 YYYY-MM 형식이어야 합니다.");
    }
    return Number(value.slice(0, 4)) * 12 + Number(value.slice(5)) - 1;
  };
  const principal = Number(amount);
  const rate = Number(annualInflationPercent);
  if (amount === "" || !Number.isFinite(principal) || principal < 0) {
    throw new RangeError("목표액은 0 이상의 유한한 숫자여야 합니다.");
  }
  if (annualInflationPercent === "" || !Number.isFinite(rate) || rate <= -100) {
    throw new RangeError("연 물가상승률은 -100%보다 큰 유한한 숫자여야 합니다.");
  }
  const months = monthIndex(goalMonth) - monthIndex(startMonth);
  if (months < 0) throw new RangeError("목표월은 계산 시작월보다 빠를 수 없습니다.");
  const value = principal * Math.pow(1 + rate / 100, months / 12);
  if (!Number.isFinite(value)) throw new RangeError("환산된 목표액이 계산 범위를 벗어났습니다.");
  return value;
};
