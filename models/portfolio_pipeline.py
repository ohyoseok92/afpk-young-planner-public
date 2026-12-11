"""Build a dated research snapshot from public monthly ETF prices.

This is an educational comparison, not an automatic product recommendation.
Run: .venv/Scripts/python.exe models/portfolio_pipeline.py
"""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import requests
from hmmlearn.hmm import GaussianHMM
from pypfopt import BlackLittermanModel, EfficientFrontier, HRPOpt, risk_models
from scipy.optimize import minimize
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "dist" / "market-model.json"
ASSETS = [
    {"ticker": "069500.KS", "name": "KODEX 200", "class": "국내 주식", "equity": True},
    {"ticker": "379800.KS", "name": "KODEX 미국S&P500", "class": "해외 주식(원화)", "equity": True},
    {"ticker": "114260.KS", "name": "KODEX 국고채3년", "class": "국내 채권", "equity": False},
    {"ticker": "411060.KS", "name": "ACE KRX금현물", "class": "금", "equity": False},
]
TICKERS = [asset["ticker"] for asset in ASSETS]
BENCHMARKS = {
    "동일가중": np.array([.25, .25, .25, .25]),
    "주식 60·채권 40": np.array([.30, .30, .40, .00]),
    "분산 기준": np.array([.15, .15, .50, .20]),
}
PRICE_SOURCE = "https://query1.finance.yahoo.com/v8/finance/chart/"


def fetch_prices() -> pd.DataFrame:
    session = requests.Session()
    session.headers.update({"User-Agent": "YoungPlanner research/1.0", "Accept": "application/json"})
    completed = pd.Period(pd.Timestamp.now(tz="Asia/Seoul").strftime("%Y-%m"), freq="M")
    series = {}
    for ticker in TICKERS:
        response = session.get(
            PRICE_SOURCE + ticker,
            params={"range": "10y", "interval": "1mo", "events": "div,splits"},
            timeout=25,
        )
        response.raise_for_status()
        payload = response.json()["chart"]
        if payload.get("error") or not payload.get("result"):
            raise RuntimeError(f"No price data for {ticker}: {payload.get('error')}")
        result = payload["result"][0]
        if result["meta"].get("currency") != "KRW":
            raise ValueError(f"Unexpected currency for {ticker}")
        values = result["indicators"]["adjclose"][0]["adjclose"]
        dates = pd.to_datetime(result["timestamp"], unit="s", utc=True).tz_convert("Asia/Seoul").tz_localize(None).to_period("M")
        monthly = pd.Series(values, index=dates, dtype="float64")
        monthly = monthly[monthly.index < completed]
        monthly = monthly[~monthly.index.duplicated(keep="last")].sort_index()
        if monthly.count() < 48:
            raise ValueError(f"Insufficient completed months for {ticker}: {monthly.count()}")
        series[ticker] = monthly
    # Yahoo adjusted closes sometimes vary by a few thousandths of a won between requests.
    # Whole-won precision matches the quoted market unit and keeps the published snapshot reproducible.
    prices = pd.DataFrame(series).dropna().sort_index().round(0)
    if len(prices) < 48 or (prices <= 0).any().any():
        raise ValueError("Insufficient or nonpositive aligned prices")
    return prices


def clean_weights(values) -> np.ndarray:
    weights = np.asarray(list(values), dtype=float)
    weights = np.maximum(0, weights)
    if not np.isfinite(weights).all() or weights.sum() <= 0:
        raise ValueError("Invalid portfolio weights")
    return weights / weights.sum()


def estimate(returns: pd.DataFrame):
    annual_cov = risk_models.CovarianceShrinkage(returns, returns_data=True, frequency=12).ledoit_wolf()
    annual_mu = ((1 + returns).prod() ** (12 / len(returns))) - 1
    return annual_mu, annual_cov


def risk_parity(cov: pd.DataFrame) -> np.ndarray:
    matrix = cov.to_numpy()
    n = len(matrix)
    def objective(weights):
        marginal = matrix @ weights
        contributions = weights * marginal
        target = contributions.sum() / n
        return float(((contributions - target) ** 2).sum())
    fit = minimize(objective, np.ones(n) / n, method="SLSQP",
                   bounds=[(.01, .70)] * n,
                   constraints={"type": "eq", "fun": lambda w: w.sum() - 1},
                   options={"ftol": 1e-14, "maxiter": 500})
    if not fit.success:
        raise RuntimeError(f"Risk parity failed: {fit.message}")
    return clean_weights(fit.x)


def portfolio_weights(returns: pd.DataFrame) -> dict[str, np.ndarray]:
    mu, cov = estimate(returns)
    mvo = EfficientFrontier(mu, cov, weight_bounds=(0, .70))
    mvo.max_quadratic_utility(risk_aversion=3)
    hrp = HRPOpt(returns).optimize()
    # Explicit neutral prior plus an observable 12-month momentum view; no client view is inferred.
    neutral = BENCHMARKS["분산 기준"]
    prior = pd.Series(3 * cov.to_numpy() @ neutral, index=TICKERS)
    trailing = ((1 + returns.tail(12)).prod() - 1).clip(-.40, .40)
    view = {"379800.KS": float(trailing["379800.KS"])}
    bl = BlackLittermanModel(cov, pi=prior, absolute_views=view, tau=.05)
    bl_ef = EfficientFrontier(bl.bl_returns(), bl.bl_cov(), weight_bounds=(0, .70))
    bl_ef.max_quadratic_utility(risk_aversion=3)
    return {
        "MVO·Ledoit-Wolf": clean_weights([mvo.weights[i] for i in range(len(TICKERS))]),
        "위험균형": risk_parity(cov),
        "HRP": clean_weights([hrp[ticker] for ticker in TICKERS]),
        "Black-Litterman": clean_weights([bl_ef.weights[i] for i in range(len(TICKERS))]),
    }


def regime(returns: pd.DataFrame):
    sample = returns.mean(axis=1).to_numpy().reshape(-1, 1) * 100
    model = GaussianHMM(n_components=2, covariance_type="diag", n_iter=150,
                        min_covar=.01, random_state=42)
    model.fit(sample)
    states = model.predict(sample)
    volatility = [float(sample[states == i].std()) if (states == i).sum() >= 5 else float("inf") for i in range(2)]
    high = int(np.argmax(volatility))
    return {"current": "변동성 높음" if states[-1] == high else "변동성 낮음",
            "observations": len(sample), "highVolStateShare": round(float((states == high).mean()), 3)}


def risk_classifier() -> dict:
    # These labels come from an explicit scoring policy, not observed client outcomes.
    grid = np.array(np.meshgrid(*([np.arange(5)] * 4))).T.reshape(-1, 4)
    score = grid.sum(axis=1)
    labels = np.where(score <= 6, 0, np.where(score <= 12, 1, 2))
    x_train, x_test, y_train, y_test = train_test_split(grid, labels, test_size=.25,
                                                       random_state=42, stratify=labels)
    model = LogisticRegression(max_iter=2000).fit(x_train, y_train)
    return {"kind": "규칙 라벨 학습 실험", "features": ["목표기간", "손실감내", "비상자금", "소득안정"],
            "classes": ["안정", "중립", "적극"], "holdoutAccuracy": round(float(model.score(x_test, y_test)), 3),
            "trainingRows": len(x_train),
            "coefficients": model.coef_.round(8).tolist(), "intercepts": model.intercept_.round(8).tolist(),
            "limitation": "설문 조합에 규칙으로 붙인 라벨을 학습한 결과이며 실제 고객 위험성향을 검증한 모델이 아닙니다."}


def metrics(monthly: np.ndarray) -> dict:
    monthly = np.asarray(monthly, dtype=float)
    wealth = np.cumprod(1 + monthly)
    peak = np.maximum.accumulate(np.r_[1., wealth])[1:]
    down = monthly[monthly < 0]
    ann = float(wealth[-1] ** (12 / len(monthly)) - 1)
    vol = float(monthly.std(ddof=1) * np.sqrt(12))
    downside = float(np.sqrt((np.minimum(monthly, 0) ** 2).mean() * 12))
    return {"cagr": round(ann, 4), "volatility": round(vol, 4),
            "mdd": round(float((wealth / peak - 1).min()), 4),
            "sharpe": round(ann / vol, 3) if vol else None,
            "sortino": round(ann / downside, 3) if downside else None,
            "endingMultiple": round(float(wealth[-1]), 4)}


def walk_forward(returns: pd.DataFrame) -> dict:
    train_months = 36
    if len(returns) < train_months + 12:
        raise ValueError("At least 48 monthly return rows needed for walk-forward")
    methods = list(BENCHMARKS) + ["MVO·Ledoit-Wolf", "위험균형", "HRP", "Black-Litterman", "HRP+HMM", "HRP 연간", "HRP 5% 밴드"]
    gross_returns = {name: [] for name in methods}
    monthly_turnover = {name: [] for name in methods}
    turnovers = {name: 0. for name in methods}
    held = {}
    active = {}
    for t in range(train_months, len(returns)):
        training = returns.iloc[:t]
        rebalance = (t - train_months) % 3 == 0
        if rebalance:
            active = portfolio_weights(training)
            high_vol = regime(training)["current"] == "변동성 높음"
            adjusted = active["HRP"].copy()
            if high_vol:
                shifted = adjusted[:2].sum() * .20
                adjusted[:2] *= .80
                adjusted[2] += shifted
            active["HRP+HMM"] = adjusted
            active["HRP 연간"] = active["HRP"]
            active["HRP 5% 밴드"] = active["HRP"]
        for name in methods:
            target = BENCHMARKS[name] if name in BENCHMARKS else active[name]
            weights = held.get(name, target).copy()
            should_rebalance = (rebalance and name not in ("HRP 연간", "HRP 5% 밴드")) or \
                (name == "HRP 연간" and (t - train_months) % 12 == 0) or \
                (name == "HRP 5% 밴드" and (name not in held or np.max(np.abs(target - weights)) >= .05))
            turnover = float(np.abs(target - weights).sum()) if should_rebalance else 0.
            if should_rebalance:
                weights = target.copy()
            turnovers[name] += turnover
            asset_returns = returns.iloc[t].to_numpy()
            gross = float(asset_returns @ weights)
            gross_returns[name].append(gross)
            monthly_turnover[name].append(turnover)
            held[name] = clean_weights(weights * (1 + asset_returns))
    def net_series(name: str, cost: float, annual_drag: float) -> np.ndarray:
        gross = np.asarray(gross_returns[name])
        turnover = np.asarray(monthly_turnover[name])
        return (1 + gross - turnover * cost) * (1 - annual_drag) ** (1 / 12) - 1
    results = {name: {**metrics(net_series(name, .001, 0)), "turnover": round(turnovers[name], 3)}
               for name in methods}
    scenarios = [("거래비용 없음", 0, 0), ("기준: 거래비용 0.1%", .001, 0),
                 ("거래비용 0.3%", .003, 0), ("연간 비용·세금 차감 가정 0.5%", .001, .005),
                 ("연간 비용·세금 차감 가정 1.0%", .001, .01)]
    sensitivity = [{"label": label, "transactionCostRate": cost, "annualDragRate": drag,
                    "hrpCagr": metrics(net_series("HRP", cost, drag))["cagr"],
                    "benchmarkCagr": metrics(net_series("주식 60·채권 40", cost, drag))["cagr"]}
                   for label, cost, drag in scenarios]
    return {"results": results, "sensitivity": sensitivity}


def build_snapshot() -> dict:
    prices = fetch_prices()
    returns = prices.pct_change().dropna()
    if not np.isfinite(returns.to_numpy()).all():
        raise ValueError("Non-finite return found")
    mu, cov = estimate(returns)
    weights = portfolio_weights(returns)
    normalized = returns.round(8).to_csv().encode()
    stress = {}
    for year in [2008, 2020, 2022]:
        period = returns[returns.index.year == year]
        stress[str(year)] = ("비교 불가: 공통 ETF 가격 이력 없음" if len(period) < 9 else
                             {"period": f"{period.index[0]}~{period.index[-1]}",
                              **{name: round(float(np.prod(1 + period.to_numpy() @ w) - 1), 4)
                                 for name, w in {**BENCHMARKS, **weights}.items()}})
    return {
        "schemaVersion": 1, "generatedAt": datetime.now(timezone.utc).isoformat(),
        "source": "Yahoo Finance 공개 차트 API의 월별 조정 종가; 원화 표시, 분배금·수정가격의 정확성은 원자료에 의존",
        "sourceUrl": PRICE_SOURCE, "currency": "KRW", "assets": ASSETS,
        "sample": {"first": str(returns.index[0]), "last": str(returns.index[-1]),
                   "months": len(returns), "sha256": hashlib.sha256(normalized).hexdigest()},
        "assumptions": {"transactionCostRate": .001, "taxRate": 0,
                        "rebalanceMonths": 3, "trainingMonths": 36, "bandThreshold": .05,
                        "riskFreeRate": 0, "dividendAndTaxCaveat": "가격 자료의 조정 방식과 계좌별 과세는 별도 확인 필요"},
        "expectedAnnualReturns": {ticker: round(float(mu[ticker]), 5) for ticker in TICKERS},
        "annualCovariance": cov.round(8).to_numpy().tolist(),
        "weights": {name: {ticker: round(float(value), 6) for ticker, value in zip(TICKERS, w)}
                    for name, w in {**BENCHMARKS, **weights}.items()},
        "regime": regime(returns), "riskClassifier": risk_classifier(),
        "walkForward": {"firstTest": str(returns.index[36]), "lastTest": str(returns.index[-1]),
                        **walk_forward(returns)},
        "stress": stress,
        "limitations": ["과거 성과는 미래 성과를 보장하지 않음", "짧은 공통 이력 때문에 2008·2020 전체 조합 검증 불가",
                        "시세 자료의 수정·분배금 처리와 한국 계좌별 과세는 별도 검증 필요",
                        "Black-Litterman 전망은 고객 의견이 아닌 최근 12개월 가격 추세를 이용한 실험값"],
    }


if __name__ == "__main__":
    snapshot = build_snapshot()
    OUTPUT.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUTPUT}: {snapshot['sample']}, {len(snapshot['weights'])} portfolios")
