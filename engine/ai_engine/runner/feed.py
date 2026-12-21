"""Fonte de candles para o robô.

DataFeed é a interface; o robô não sabe de onde vêm os candles. Assim o mesmo
robô roda com candles da Binance (ao vivo no host) ou com candles injetados
(testes, backtest), sem mudar o núcleo.
"""
from __future__ import annotations

from typing import Protocol

from ..data.candle import Series


class DataFeed(Protocol):
    def series(self, symbol: str, timeframe: str, limit: int = 300) -> Series:
        ...


class BinanceFeed:
    """Adapta BinanceSpot.klines -> Series. Roda no host (Binance alcançável lá)."""

    def __init__(self, client):
        self.client = client

    def series(self, symbol: str, timeframe: str, limit: int = 300) -> Series:
        rows = self.client.klines(symbol, timeframe, limit=limit)
        return Series.from_rows(symbol, timeframe, rows)
