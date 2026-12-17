"""Opportunity Scanner (AGENTE 02).

Varre vários ativos e timeframes, roda as estratégias na última barra fechada,
dimensiona cada sinal pelo risco da conta e passa TUDO pelo Motor de Risco.
Devolve oportunidades aprovadas (ranqueadas) e também as rejeitadas com o motivo —
para o usuário ver por que um ativo não gerou entrada (regra do documento, seção 14).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional

from ..data.candle import Series
from ..strategies.base import Strategy, Signal
from ..strategies.reference import estrategias_padrao
from ..risk.engine import RiskEngine, AccountState, OrderRequest, Side
from .universe import SymbolSpec, SYMBOL_SPECS


@dataclass
class Opportunity:
    symbol: str
    timeframe: str
    strategy: str
    side: Side
    entry: float
    stop: float
    take_profit: float
    rr: float
    confidence: float
    volume: float
    risk_money: float
    approved: bool
    reasons: list[str] = field(default_factory=list)

    @property
    def score(self) -> float:
        # valor esperado grosseiro: confiança x ganho/risco (só faz sentido se aprovado)
        return self.confidence * self.rr if self.approved else -1.0


class OpportunityScanner:
    def __init__(self, risk: RiskEngine, strategies: Optional[list[Strategy]] = None,
                 specs: Optional[dict[str, SymbolSpec]] = None):
        self.risk = risk
        self.strategies = strategies or estrategias_padrao()
        self.specs = specs or SYMBOL_SPECS

    def _avaliar(self, sig: Signal, series: Series, account: AccountState,
                 now: Optional[float]) -> Opportunity:
        spec = self.specs.get(sig.symbol)
        last = series.last
        base = OrderRequest(
            symbol=sig.symbol, side=sig.side, volume=(spec.min_lot if spec else 0.01),
            price=sig.entry, stop_loss=sig.stop, take_profit=sig.take_profit,
            value_per_point_per_lot=(spec.value_per_point_per_lot if spec else 0.0),
            point=(spec.point if spec else 0.0001),
            spread_points=last.spread_points,
            group=(spec.group if spec else ""),
            data_timestamp=last.time, now=(now if now is not None else last.time),
        )
        # dimensiona pelo risco por operação
        max_vol = self.risk.max_volume_for_risk(base, account)
        min_lot = spec.min_lot if spec else 0.01
        if max_vol < min_lot:
            # nem o lote mínimo cabe no risco (típico de conta pequena em ativo pesado)
            base.volume = min_lot
            v = self.risk.evaluate(base, account)
            motivos = v.reasons or []
            if max_vol <= 0 or min_lot > max_vol:
                motivos = list(dict.fromkeys(
                    [f"não cabe no risco por operação: lote mínimo {min_lot} > máximo {max_vol:.2f}"] + motivos))
            return self._op(sig, min_lot, base, approved=False, reasons=motivos)
        base.volume = max_vol
        v = self.risk.evaluate(base, account)
        risk_money = abs(base.price - base.stop_loss) / base.point * base.value_per_point_per_lot * (v.adjusted_volume or base.volume)
        return self._op(sig, v.adjusted_volume or base.volume, base, approved=v.approved,
                        reasons=v.reasons, risk_money=risk_money)

    @staticmethod
    def _op(sig: Signal, volume: float, order: OrderRequest, approved: bool,
            reasons=None, risk_money: float = 0.0) -> Opportunity:
        return Opportunity(
            symbol=sig.symbol, timeframe=sig.timeframe, strategy=sig.strategy,
            side=sig.side, entry=sig.entry, stop=sig.stop, take_profit=sig.take_profit,
            rr=sig.rr, confidence=sig.confidence, volume=volume,
            risk_money=risk_money, approved=approved, reasons=list(reasons or []),
        )

    def scan(self, data: dict[tuple[str, str], Series], account: AccountState,
             now: Optional[float] = None) -> list[Opportunity]:
        """`data` mapeia (symbol, timeframe) -> Series. Retorna oportunidades ranqueadas
        (aprovadas primeiro, por score; depois as rejeitadas)."""
        ops: list[Opportunity] = []
        for (symbol, timeframe), series in data.items():
            if len(series) == 0:
                continue
            for strat in self.strategies:
                sig = strat.generate(series)
                if sig is None:
                    continue
                ops.append(self._avaliar(sig, series, account, now))
        ops.sort(key=lambda o: (o.approved, o.score), reverse=True)
        return ops

    @staticmethod
    def aprovadas(ops: list[Opportunity]) -> list[Opportunity]:
        return [o for o in ops if o.approved]
