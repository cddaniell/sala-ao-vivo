"""Estratégias de referência: tendência (EMA), rompimento (Donchian) e reversão
à média (Bollinger). Long e short. Stops/alvos por ATR.

São pontos de partida honestos — só valem para operar DEPOIS de passarem no
backtest realista e no rigor. Aqui elas apenas geram sinais.
"""
from __future__ import annotations

from typing import Optional

from .base import Strategy, Signal
from ..risk.engine import Side
from ..data.candle import Series
from ..data import indicators as ind


class TrendEMA(Strategy):
    """Segue tendência: cruzamento de EMAs confirmado pela EMA longa.
    Compra quando a EMA rápida cruza acima da lenta e o preço está acima da lenta.
    Vende no cruzamento oposto."""
    name = "trend_ema"

    def __init__(self, fast: int = 12, slow: int = 26, atr_period: int = 14,
                 stop_atr: float = 1.5, rr: float = 2.0):
        self.fast, self.slow, self.atr_period = fast, slow, atr_period
        self.stop_atr, self.rr = stop_atr, rr

    def generate(self, s: Series) -> Optional[Signal]:
        c = s.closes
        if len(c) < self.slow + 2:
            return None
        ef, el = ind.ema(c, self.fast), ind.ema(c, self.slow)
        a = ind.atr(s.highs, s.lows, c, self.atr_period)
        i = len(c) - 1
        if None in (ef[i], el[i], ef[i - 1], el[i - 1], a[i]) or a[i] <= 0:
            return None
        price, dist = c[i], self.stop_atr * a[i]
        cruzou_cima = ef[i - 1] <= el[i - 1] and ef[i] > el[i]
        cruzou_baixo = ef[i - 1] >= el[i - 1] and ef[i] < el[i]
        if cruzou_cima and price > el[i]:
            return Signal(s.symbol, s.timeframe, self.name, Side.BUY, price,
                          price - dist, price + dist * self.rr,
                          confidence=self._conf(ef[i], el[i], a[i]),
                          reason=f"EMA{self.fast} cruzou acima da EMA{self.slow}")
        if cruzou_baixo and price < el[i]:
            return Signal(s.symbol, s.timeframe, self.name, Side.SELL, price,
                          price + dist, price - dist * self.rr,
                          confidence=self._conf(el[i], ef[i], a[i]),
                          reason=f"EMA{self.fast} cruzou abaixo da EMA{self.slow}")
        return None

    @staticmethod
    def _conf(a: float, b: float, atr: float) -> float:
        # quanto mais separadas as EMAs (em ATR), mais forte a tendência
        return max(0.1, min(0.9, abs(a - b) / atr)) if atr > 0 else 0.3


class BreakoutDonchian(Strategy):
    """Rompimento: compra quando fecha acima da máxima dos N anteriores; vende no oposto."""
    name = "breakout_donchian"

    def __init__(self, period: int = 20, atr_period: int = 14,
                 stop_atr: float = 2.0, rr: float = 2.0):
        self.period, self.atr_period = period, atr_period
        self.stop_atr, self.rr = stop_atr, rr

    def generate(self, s: Series) -> Optional[Signal]:
        c, h, l = s.closes, s.highs, s.lows
        if len(c) < self.period + 2:
            return None
        dh = ind.donchian_high(h, self.period)
        dl = ind.donchian_low(l, self.period)
        a = ind.atr(h, l, c, self.atr_period)
        i = len(c) - 1
        if None in (dh[i], dl[i], a[i]) or a[i] <= 0:
            return None
        price, dist = c[i], self.stop_atr * a[i]
        if price > dh[i]:
            return Signal(s.symbol, s.timeframe, self.name, Side.BUY, price,
                          price - dist, price + dist * self.rr,
                          confidence=min(0.9, 0.4 + (price - dh[i]) / a[i]),
                          reason=f"fechou acima da máxima de {self.period} barras")
        if price < dl[i]:
            return Signal(s.symbol, s.timeframe, self.name, Side.SELL, price,
                          price + dist, price - dist * self.rr,
                          confidence=min(0.9, 0.4 + (dl[i] - price) / a[i]),
                          reason=f"fechou abaixo da mínima de {self.period} barras")
        return None


class MeanReversionBollinger(Strategy):
    """Reversão à média: compra ao fechar abaixo da banda inferior e virar pra cima;
    vende no espelho. Alvo = média central."""
    name = "meanrev_bollinger"

    def __init__(self, period: int = 20, k: float = 2.0, atr_period: int = 14,
                 stop_atr: float = 1.0):
        self.period, self.k, self.atr_period, self.stop_atr = period, k, atr_period, stop_atr

    def generate(self, s: Series) -> Optional[Signal]:
        c = s.closes
        if len(c) < self.period + 2:
            return None
        mid, up, low = ind.bollinger(c, self.period, self.k)
        a = ind.atr(s.highs, s.lows, c, self.atr_period)
        i = len(c) - 1
        if None in (mid[i], up[i], low[i], a[i]) or a[i] <= 0:
            return None
        price, dist = c[i], self.stop_atr * a[i]
        # comprar: tocou/rompeu a banda inferior e já está virando pra cima
        if c[i - 1] < low[i - 1] and c[i] > c[i - 1] and price < mid[i]:
            stop = price - dist
            if stop < price:
                return Signal(s.symbol, s.timeframe, self.name, Side.BUY, price,
                              stop, mid[i], confidence=0.5,
                              reason="reversão na banda inferior de Bollinger")
        if c[i - 1] > up[i - 1] and c[i] < c[i - 1] and price > mid[i]:
            stop = price + dist
            if stop > price:
                return Signal(s.symbol, s.timeframe, self.name, Side.SELL, price,
                              stop, mid[i], confidence=0.5,
                              reason="reversão na banda superior de Bollinger")
        return None


def estrategias_padrao() -> list[Strategy]:
    return [TrendEMA(), BreakoutDonchian(), MeanReversionBollinger()]
