"""Modelo de dados de mercado (candles) — formato compatível com MetaTrader 5.

Sem dependências externas. O importante: nada aqui usa informação futura — os
indicadores em `indicators.py` calculam o valor na barra i apenas com barras <= i.
"""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class Candle:
    time: float          # epoch seconds do início da barra
    open: float
    high: float
    low: float
    close: float
    volume: float = 0.0
    spread_points: float = 0.0


@dataclass
class Series:
    """Série de candles de um ativo e timeframe."""
    symbol: str
    timeframe: str
    candles: list[Candle] = field(default_factory=list)

    def __len__(self) -> int:
        return len(self.candles)

    def append(self, c: Candle) -> None:
        self.candles.append(c)

    @property
    def closes(self) -> list[float]:
        return [c.close for c in self.candles]

    @property
    def highs(self) -> list[float]:
        return [c.high for c in self.candles]

    @property
    def lows(self) -> list[float]:
        return [c.low for c in self.candles]

    @property
    def last(self) -> Candle:
        return self.candles[-1]

    @classmethod
    def from_rows(cls, symbol: str, timeframe: str, rows: list[dict]) -> "Series":
        """Cria a partir de linhas (ex.: CSV exportado do MT5).

        Cada linha deve ter time, open, high, low, close e, opcionalmente, volume/spread.
        As linhas são ordenadas por tempo (mais antiga primeiro). Tempos duplicados
        mantêm a última ocorrência, para evitar barra repetida.
        """
        vistos: dict[float, Candle] = {}
        for r in rows:
            t = float(r["time"])
            vistos[t] = Candle(
                time=t, open=float(r["open"]), high=float(r["high"]),
                low=float(r["low"]), close=float(r["close"]),
                volume=float(r.get("volume", 0) or 0),
                spread_points=float(r.get("spread", r.get("spread_points", 0)) or 0),
            )
        candles = [vistos[t] for t in sorted(vistos)]
        return cls(symbol=symbol, timeframe=timeframe, candles=candles)
