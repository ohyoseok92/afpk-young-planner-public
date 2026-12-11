"""Create a separate, clearly labelled historical proxy stress snapshot.

This is a fixed-current-weight shock replay, not a backtest of ETF holdings.
Run: .venv/Scripts/python.exe models/validation_pipeline.py
"""

from __future__ import annotations

import hashlib
import io
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import requests

ROOT = Path(__file__).resolve().parents[1]
MARKET = ROOT / "dist" / "market-model.json"
OUTPUT = ROOT / "dist" / "model-validation.json"
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv?id="
WORLD_BANK = "https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Historical-Data-Monthly.xlsx"
SERIES = {
    "koreaEquity": "SPASTT01KRM661N",
    "usEquity": "NASDAQCOM",
    "koreaBondYield": "IRLTLT01KRM156N",
    "usdKrw": "EXKOUS",
}


def fred_series(session: requests.Session, series_id: str, daily=False) -> pd.Series:
    response = session.get(FRED + series_id, timeout=30)
    response.raise_for_status()
    data = pd.read_csv(io.StringIO(response.text), parse_dates=["observation_date"])
    if series_id not in data or data.empty:
        raise ValueError(f"Missing FRED series {series_id}")
    series = pd.Series(pd.to_numeric(data[series_id], errors="coerce").to_numpy(),
                       index=data["observation_date"], name=series_id).dropna()
    if daily:
        series = series.resample("MS").mean()
    else:
        series.index = series.index.to_period("M").to_timestamp()
    return series


def world_bank_gold(session: requests.Session) -> tuple[pd.Series, str]:
    response = session.get(WORLD_BANK, timeout=30)
    response.raise_for_status()
    book = pd.read_excel(io.BytesIO(response.content), sheet_name="Monthly Prices", header=None)
    columns = [index for index, title in enumerate(book.iloc[4]) if title == "Gold"]
    if len(columns) != 1:
        raise ValueError("World Bank Gold column not found uniquely")
    month = book.iloc[6:, 0].astype(str)
    dates = pd.to_datetime(month.str.replace("M", "-", regex=False) + "-01", errors="coerce")
    gold = pd.Series(pd.to_numeric(book.iloc[6:, columns[0]], errors="coerce").to_numpy(), index=dates).dropna()
    gold = gold[~gold.index.isna()].sort_index()
    return gold, hashlib.sha256(response.content).hexdigest()


def proxy_returns() -> tuple[pd.DataFrame, dict]:
    session = requests.Session()
    session.headers.update({"User-Agent": "YoungPlanner research/1.0", "Accept": "text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"})
    korean = fred_series(session, SERIES["koreaEquity"])
    nasdaq = fred_series(session, SERIES["usEquity"], daily=True)
    bond_yield = fred_series(session, SERIES["koreaBondYield"])
    fx = fred_series(session, SERIES["usdKrw"])
    gold, gold_sha = world_bank_gold(session)
    levels = pd.DataFrame({"koreaEquity": korean, "usEquityKrw": nasdaq * fx,
                           "goldKrw": gold * fx, "bondYieldPct": bond_yield}).loc["2007-12":"2022-12"]
    values = pd.DataFrame(index=levels.index)
    values["koreaEquity"] = levels["koreaEquity"].pct_change(fill_method=None)
    values["usEquityKrw"] = levels["usEquityKrw"].pct_change(fill_method=None)
    # Approximate 3-year bond return using 10-year Korean government yield changes.
    # The 2.7 duration is an explicit scenario assumption, not a traded bond index.
    values["bondApprox"] = levels["bondYieldPct"].shift(1) / 100 / 12 - 2.7 * levels["bondYieldPct"].diff() / 100
    values["goldKrw"] = levels["goldKrw"].pct_change(fill_method=None)
    values = values.dropna().sort_index()
    for start, end in [("2008-01", "2008-12"), ("2020-02", "2020-04"), ("2022-01", "2022-12")]:
        if len(values.loc[start:end]) != (pd.Period(end, freq="M") - pd.Period(start, freq="M")).n + 1:
            raise ValueError(f"Incomplete proxy window {start}..{end}")
    metadata = {"worldBankSha256": gold_sha, "returnSha256": hashlib.sha256(values.round(8).to_csv().encode()).hexdigest(),
                "first": values.index[0].strftime("%Y-%m"), "last": values.index[-1].strftime("%Y-%m"),
                "months": len(values)}
    return values, metadata


def period_stats(monthly: np.ndarray) -> dict:
    wealth = np.cumprod(1 + monthly)
    peaks = np.maximum.accumulate(np.r_[1., wealth])[1:]
    return {"return": round(float(wealth[-1] - 1), 4),
            "maxDrawdown": round(float((wealth / peaks - 1).min()), 4),
            "worstMonth": round(float(monthly.min()), 4)}


def buy_and_hold_path(frame: pd.DataFrame, initial_weights: np.ndarray) -> np.ndarray:
    holdings = initial_weights.copy()
    realized = []
    for returns in frame.to_numpy():
        next_holdings = holdings * (1 + returns)
        gross = float(next_holdings.sum())
        if gross <= 0:
            raise ValueError("Nonpositive proxy portfolio value")
        realized.append(gross - 1)
        holdings = next_holdings / gross
    return np.asarray(realized)


def build_snapshot() -> dict:
    market = json.loads(MARKET.read_text(encoding="utf-8"))
    values, metadata = proxy_returns()
    tickers = [asset["ticker"] for asset in market["assets"]]
    weights = {
        "현재 HRP 고정비중": np.array([market["weights"]["HRP"][ticker] for ticker in tickers]),
        "주식 60·채권 40 고정비중": np.array([market["weights"]["주식 60·채권 40"][ticker] for ticker in tickers]),
    }
    if not all(abs(w.sum() - 1) < 1e-5 for w in weights.values()):
        raise ValueError("Invalid snapshot weight totals")
    windows = [("2008 금융위기", "2008-01", "2008-12"),
               ("2020 코로나 초기 충격", "2020-02", "2020-04"),
               ("2022 금리 상승기", "2022-01", "2022-12")]
    stress = []
    for label, start, end in windows:
        frame = values.loc[start:end]
        stress.append({"label": label, "first": start, "last": end, "months": len(frame),
                       "portfolios": {name: period_stats(buy_and_hold_path(frame, weight))
                                      for name, weight in weights.items()}})
    return {
        "schemaVersion": 1, "generatedAt": datetime.now(timezone.utc).isoformat(),
        "kind": "현재 고정비중에 과거 자산군 대체자료의 충격을 적용한 참고 실험",
        "marketSnapshotSha256": market["sample"]["sha256"], "sample": metadata,
        "proxyMap": [
            {"asset": "KODEX 200", "proxy": "OECD 한국 월별 주가 지수", "series": SERIES["koreaEquity"], "url": "https://fred.stlouisfed.org/series/SPASTT01KRM661N"},
            {"asset": "KODEX 미국S&P500", "proxy": "Nasdaq Composite 월평균 × 월평균 원·달러 환율", "series": "NASDAQCOM × EXKOUS", "url": "https://fred.stlouisfed.org/series/NASDAQCOM"},
            {"asset": "KODEX 국고채3년", "proxy": "한국 10년 국채 금리로 추정한 듀레이션 2.7년 채권", "series": SERIES["koreaBondYield"], "url": "https://fred.stlouisfed.org/series/IRLTLT01KRM156N"},
            {"asset": "ACE KRX금현물", "proxy": "세계은행 금 월평균 USD 가격 × 월평균 원·달러 환율", "series": "World Bank Gold × EXKOUS", "url": "https://www.worldbank.org/en/research/commodity-markets"},
        ],
        "additionalSources": [{"name": "미 연방준비제도 원·달러 월평균", "url": "https://fred.stlouisfed.org/series/EXKOUS"}],
        "assumptions": {"bondDurationYears": 2.7, "weightsRebalanced": False, "dividends": "주가 지수에 배당 미포함",
                        "fx": "월평균 원·달러 환율로 환산", "costsAndTaxes": "미반영"},
        "stress": stress,
        "limitations": ["현재 ETF의 과거 성과 또는 당시 투자 가능했던 포트폴리오의 백테스트가 아님",
                        "한국 주가·미국 Nasdaq·금은 월평균 가격이라 월말 종가보다 충격이 완만할 수 있음",
                        "국내 3년 국채 ETF를 10년 금리 변화와 가정 듀레이션으로 근사함",
                        "배당·거래비용·세금과 실제 ETF 추적오차를 반영하지 않음"],
    }


if __name__ == "__main__":
    OUTPUT.write_text(json.dumps(build_snapshot(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUTPUT}")
