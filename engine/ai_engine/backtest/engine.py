"""Motor de backtest / paper trading realista (cripto spot).

Princípios (documento V3, seção de backtest honesto):
- SEM look-ahead: a estratégia na barra i só enxerga candles <= i; a entrada é no
  fechamento da barra i; a gestão de saída começa na barra i+1.
- Custos reais: taxa e slippage aplicados pela PaperExchange em toda ordem.
- Pior caso: se stop e alvo são tocados na MESMA barra, assume o STOP primeiro
  (não escolhemos o resultado melhor; não inventamos vitória).
- Spot: só opera comprado. Sinal de venda a descoberto (SELL) é ignorado e contado,
  não "convertido" em algo que a conta spot não faz.
- Uma posição por vez, do flat ao flat (baseline honesto e auditável).

Nada aqui apresenta resultado simulado como real: é backtest, e o relatório diz isso.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional

from ..data.candle import Series, Candle
from ..strategies.base import Strategy
from ..risk.engine import RiskEngine, AccountState, OrderRequest, Side
from ..scanner.universe import SymbolSpec
from ..exchange.paper import PaperExchange
from ..exchange.base import Order, OrderSide, OrderType


@dataclass
class Trade:
    symbol: str
    strategy: str
    side: str
    entry_time: float
    entry_price: float
    exit_time: float
    exit_price: float
    quantity: float
    pnl: float                 # resultado líquido (já com taxas de entrada e saída)
    fees: float
    exit_reason: str           # "stop", "alvo", "fim_dos_dados"

    @property
    def win(self) -> bool:
        return self.pnl > 0


@dataclass
class BacktestConfig:
    warmup: int = 30           # barras iniciais ignoradas (indicadores aquecendo)
    risk_per_trade_pct: float = 1.0


@dataclass
class BacktestResult:
    symbol: str
    strategy: str
    starting_equity: float
    final_equity: float
    trades: list[Trade] = field(default_factory=list)
    shorts_ignored: int = 0
    equity_curve: list[float] = field(default_factory=list)

    @property
    def n_trades(self) -> int:
        return len(self.trades)

    @property
    def wins(self) -> int:
        return sum(1 for t in self.trades if t.win)

    @property
    def win_rate(self) -> float:
        return self.wins / self.n_trades if self.n_trades else 0.0

    @property
    def gross_profit(self) -> float:
        return sum(t.pnl for t in self.trades if t.pnl > 0)

    @property
    def gross_loss(self) -> float:
        return sum(-t.pnl for t in self.trades if t.pnl < 0)

    @property
    def net(self) -> float:
        return self.final_equity - self.starting_equity

    @property
    def profit_factor(self) -> Optional[float]:
        if self.gross_loss <= 0:
            return None  # sem perdas: fator indefinido (amostra insuficiente p/ afirmar algo)
        return self.gross_profit / self.gross_loss

    @property
    def expectancy(self) -> float:
        return self.net / self.n_trades if self.n_trades else 0.0

    @property
    def max_drawdown_pct(self) -> float:
        peak = self.starting_equity
        mdd = 0.0
        for eq in self.equity_curve:
            peak = max(peak, eq)
            if peak > 0:
                mdd = max(mdd, (peak - eq) / peak * 100.0)
        return mdd

    def resumo(self) -> str:
        pf = "n/d" if self.profit_factor is None else f"{self.profit_factor:.2f}"
        return (
            f"{self.symbol} [{self.strategy}] "
            f"trades={self.n_trades} acerto={self.win_rate*100:.1f}% "
            f"liquido={self.net:+.2f} PF={pf} "
            f"DDmax={self.max_drawdown_pct:.1f}% "
            f"equity={self.starting_equity:.2f}->{self.final_equity:.2f}"
        )


def _check_exit_long(stop: float, tp: float, c: Candle) -> Optional[tuple[float, str]]:
    """Saída de posição comprada nesta barra. Pior caso: stop antes do alvo."""
    hit_stop = stop is not None and c.low <= stop
    hit_tp = tp is not None and c.high >= tp
    if hit_stop:
        return stop, "stop"
    if hit_tp:
        return tp, "alvo"
    return None


def run_backtest(
    series: Series,
    strategy: Strategy,
    risk: RiskEngine,
    spec: SymbolSpec,
    starting_equity: float = 1000.0,
    config: Optional[BacktestConfig] = None,
    fee_rate: float = 0.001,
    slippage_rate: float = 0.0005,
) -> BacktestResult:
    cfg = config or BacktestConfig()
    ex = PaperExchange(starting_cash=starting_equity, quote_asset="USDT",
                       fee_rate=fee_rate, slippage_rate=slippage_rate)
    res = BacktestResult(symbol=series.symbol, strategy=strategy.name,
                         starting_equity=starting_equity, final_equity=starting_equity)

    candles = series.candles
    n = len(candles)
    pos: Optional[dict] = None  # {entry_price, qty, stop, tp, entry_time, entry_fee}

    for i in range(n):
        c = candles[i]

        # 1) gerir posição aberta (nunca na própria barra de entrada)
        if pos is not None:
            ex_info = _check_exit_long(pos["stop"], pos["tp"], c)
            if ex_info is not None:
                price, reason = ex_info
                fill = ex.place_order(
                    Order(symbol=series.symbol, side=OrderSide.SELL, type=OrderType.MARKET,
                          quantity=pos["qty"], reduce_only=True, client_tag=strategy.name),
                    ref_price=price,
                )
                if fill.ok:
                    pnl = (fill.avg_price - pos["entry_price"]) * fill.filled_qty - pos["entry_fee"] - fill.fee_quote
                    res.trades.append(Trade(
                        symbol=series.symbol, strategy=strategy.name, side="BUY",
                        entry_time=pos["entry_time"], entry_price=pos["entry_price"],
                        exit_time=c.time, exit_price=fill.avg_price, quantity=fill.filled_qty,
                        pnl=pnl, fees=pos["entry_fee"] + fill.fee_quote, exit_reason=reason,
                    ))
                    pos = None

        # marca equity a mercado a cada barra (para drawdown honesto)
        res.equity_curve.append(ex.equity({series.symbol: c.close}))

        # 2) procurar nova entrada (precisa de barra seguinte para gerir)
        if pos is None and i >= cfg.warmup and i < n - 1:
            sub = Series(series.symbol, series.timeframe, candles[: i + 1])
            sig = strategy.generate(sub)
            if sig is None:
                continue
            if sig.side != Side.BUY:
                res.shorts_ignored += 1
                continue

            equity_now = ex.equity({series.symbol: c.close})
            account = AccountState(balance=equity_now, equity=equity_now, peak_equity=equity_now)
            req = OrderRequest(
                symbol=series.symbol, side=Side.BUY, volume=spec.min_lot,
                price=c.close, stop_loss=sig.stop, take_profit=sig.take_profit,
                value_per_point_per_lot=spec.value_per_point_per_lot, point=spec.point,
                spread_points=c.spread_points, group=spec.group,
                data_timestamp=c.time, now=c.time,
            )
            max_vol = risk.max_volume_for_risk(req, account)
            if max_vol < spec.min_lot:
                continue
            req.volume = max_vol
            verdict = risk.evaluate(req, account)
            if not verdict.approved:
                continue
            qty = verdict.adjusted_volume or max_vol
            fill = ex.place_order(
                Order(symbol=series.symbol, side=OrderSide.BUY, type=OrderType.MARKET,
                      quantity=qty, client_tag=strategy.name),
                ref_price=c.close,
            )
            if fill.ok:
                pos = {
                    "entry_price": fill.avg_price, "qty": fill.filled_qty,
                    "stop": sig.stop, "tp": sig.take_profit,
                    "entry_time": c.time, "entry_fee": fill.fee_quote,
                }

    # fecha posição remanescente no último fechamento (não deixa posição aberta no relatório)
    if pos is not None and n:
        last = candles[-1]
        fill = ex.place_order(
            Order(symbol=series.symbol, side=OrderSide.SELL, type=OrderType.MARKET,
                  quantity=pos["qty"], reduce_only=True, client_tag=strategy.name),
            ref_price=last.close,
        )
        if fill.ok:
            pnl = (fill.avg_price - pos["entry_price"]) * fill.filled_qty - pos["entry_fee"] - fill.fee_quote
            res.trades.append(Trade(
                symbol=series.symbol, strategy=strategy.name, side="BUY",
                entry_time=pos["entry_time"], entry_price=pos["entry_price"],
                exit_time=last.time, exit_price=fill.avg_price, quantity=fill.filled_qty,
                pnl=pnl, fees=pos["entry_fee"] + fill.fee_quote, exit_reason="fim_dos_dados",
            ))

    res.final_equity = ex.equity({series.symbol: candles[-1].close}) if n else starting_equity
    return res
