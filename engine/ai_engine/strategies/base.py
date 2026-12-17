"""Base das estratégias (AGENTE 03). Cada estratégia olha a última barra FECHADA
e devolve um Signal (ou None). Stops e alvos saem de ATR para se adaptarem à
volatilidade do ativo. Nada aqui executa ordem — só propõe."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from ..risk.engine import Side
from ..data.candle import Series


@dataclass
class Signal:
    symbol: str
    timeframe: str
    strategy: str
    side: Side
    entry: float
    stop: float
    take_profit: float
    confidence: float          # 0..1 (heurística da própria estratégia)
    reason: str = ""

    @property
    def rr(self) -> float:
        risco = abs(self.entry - self.stop)
        return abs(self.take_profit - self.entry) / risco if risco > 0 else 0.0


class Strategy:
    name = "base"

    def generate(self, s: Series) -> Optional[Signal]:  # pragma: no cover - interface
        raise NotImplementedError
