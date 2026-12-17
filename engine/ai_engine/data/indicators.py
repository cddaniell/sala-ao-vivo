"""Indicadores técnicos — puro Python, sem look-ahead.

Cada função devolve uma lista alinhada à entrada: posição i usa apenas dados <= i.
Posições sem dados suficientes vêm como None (nunca estimadas com futuro).
"""
from __future__ import annotations

from typing import Optional

Num = Optional[float]


def sma(values: list[float], period: int) -> list[Num]:
    out: list[Num] = [None] * len(values)
    if period <= 0:
        return out
    soma = 0.0
    for i, v in enumerate(values):
        soma += v
        if i >= period:
            soma -= values[i - period]
        if i >= period - 1:
            out[i] = soma / period
    return out


def ema(values: list[float], period: int) -> list[Num]:
    out: list[Num] = [None] * len(values)
    if period <= 0 or len(values) < period:
        return out
    k = 2.0 / (period + 1)
    # semente = SMA das primeiras `period` barras
    seed = sum(values[:period]) / period
    out[period - 1] = seed
    prev = seed
    for i in range(period, len(values)):
        prev = values[i] * k + prev * (1 - k)
        out[i] = prev
    return out


def stdev(values: list[float], period: int) -> list[Num]:
    out: list[Num] = [None] * len(values)
    m = sma(values, period)
    for i in range(len(values)):
        if m[i] is None:
            continue
        janela = values[i - period + 1: i + 1]
        media = m[i]
        var = sum((x - media) ** 2 for x in janela) / period
        out[i] = var ** 0.5
    return out


def rsi(values: list[float], period: int = 14) -> list[Num]:
    out: list[Num] = [None] * len(values)
    if len(values) <= period:
        return out
    ganhos = 0.0
    perdas = 0.0
    for i in range(1, period + 1):
        d = values[i] - values[i - 1]
        ganhos += max(d, 0.0)
        perdas += max(-d, 0.0)
    avg_g = ganhos / period
    avg_p = perdas / period
    out[period] = 100.0 if avg_p == 0 else 100.0 - 100.0 / (1 + avg_g / avg_p)
    for i in range(period + 1, len(values)):
        d = values[i] - values[i - 1]
        avg_g = (avg_g * (period - 1) + max(d, 0.0)) / period
        avg_p = (avg_p * (period - 1) + max(-d, 0.0)) / period
        out[i] = 100.0 if avg_p == 0 else 100.0 - 100.0 / (1 + avg_g / avg_p)
    return out


def atr(highs: list[float], lows: list[float], closes: list[float], period: int = 14) -> list[Num]:
    n = len(closes)
    out: list[Num] = [None] * n
    if n <= period:
        return out
    tr = [0.0] * n
    tr[0] = highs[0] - lows[0]
    for i in range(1, n):
        tr[i] = max(
            highs[i] - lows[i],
            abs(highs[i] - closes[i - 1]),
            abs(lows[i] - closes[i - 1]),
        )
    seed = sum(tr[1: period + 1]) / period
    out[period] = seed
    prev = seed
    for i in range(period + 1, n):
        prev = (prev * (period - 1) + tr[i]) / period  # Wilder
        out[i] = prev
    return out


def donchian_high(highs: list[float], period: int) -> list[Num]:
    """Máxima dos `period` candles ANTERIORES (não inclui a barra atual: para rompimento)."""
    out: list[Num] = [None] * len(highs)
    for i in range(len(highs)):
        if i >= period:
            out[i] = max(highs[i - period: i])
    return out


def donchian_low(lows: list[float], period: int) -> list[Num]:
    out: list[Num] = [None] * len(lows)
    for i in range(len(lows)):
        if i >= period:
            out[i] = min(lows[i - period: i])
    return out


def bollinger(values: list[float], period: int = 20, k: float = 2.0):
    mid = sma(values, period)
    sd = stdev(values, period)
    upper: list[Num] = [None] * len(values)
    lower: list[Num] = [None] * len(values)
    for i in range(len(values)):
        if mid[i] is not None and sd[i] is not None:
            upper[i] = mid[i] + k * sd[i]
            lower[i] = mid[i] - k * sd[i]
    return mid, upper, lower
