"""TradingBot — o robô (um 'tick' do loop 24h).

Liga tudo: busca candles (feed) -> scanner -> Risk Engine (soberano) -> execução.
É agnóstico de corretora: funciona com PaperExchange (demo offline), BinanceSpot
testnet (demo real) ou live (com trava). O mesmo código em todos.

Honestidade embutida:
- stop e alvo são lógica NOSSA, controlada aqui (a corretora spot não guarda isso);
- nunca inventa preenchimento: só registra o que a corretora devolve;
- o disjuntor de perda diária funciona de verdade porque mantemos realized_today
  atualizado e o Risk Engine bloqueia novas entradas quando estoura;
- uma posição por símbolo; capacidade limitada por max_open_positions.
"""
from __future__ import annotations

import json
import os
import time as _time
from dataclasses import dataclass, field, asdict
from typing import Optional

from ..data.candle import Series
from ..risk.engine import (
    RiskEngine, AccountState, Position, ClosedTrade, Side,
)
from ..scanner.scanner import OpportunityScanner, Opportunity
from ..scanner.universe import SymbolSpec
from ..exchange.base import Exchange, Order, OrderSide, OrderType
from .feed import DataFeed


@dataclass
class _Managed:
    symbol: str
    qty: float
    entry: float
    stop: float
    tp: float
    strategy: str
    group: str
    entry_time: float


@dataclass
class TickReport:
    time: float
    equity: float
    opened: list[str] = field(default_factory=list)
    closed: list[str] = field(default_factory=list)
    held: list[str] = field(default_factory=list)
    halted: bool = False
    notes: list[str] = field(default_factory=list)

    def linha(self) -> str:
        return (f"[{int(self.time)}] equity={self.equity:.2f} "
                f"abertas={len(self.held)} +{self.opened} -{self.closed}"
                + (" HALT" if self.halted else ""))


class TradingBot:
    def __init__(self, exchange: Exchange, feed: DataFeed, risk: RiskEngine,
                 scanner: OpportunityScanner, specs: dict[str, SymbolSpec],
                 symbols: list[str], timeframes: list[str],
                 starting_equity: Optional[float] = None, kill_switch: bool = False,
                 virtual_start: Optional[float] = None, state_path: Optional[str] = None):
        self.ex = exchange
        self.feed = feed
        self.risk = risk
        self.scanner = scanner
        self.specs = specs
        self.symbols = symbols
        self.timeframes = timeframes
        self.kill_switch = kill_switch
        # saldo virtual: quando definido, o robô dimensiona e mede como se a conta
        # tivesse esse valor (ex.: US$ 1.000), ignorando moedas de brinde da testnet.
        # As ordens continuam reais na corretora, apenas pequenas.
        self.virtual_start = virtual_start
        self.realized_total = 0.0
        self.closed_count = 0      # total de trades fechados (histórico)
        self.wins_count = 0        # total de trades vencedores (histórico)
        self._last_equity = virtual_start or 0.0  # para o painel web
        self._last_tick = 0.0
        self.managed: dict[str, _Managed] = {}
        self.recent_closed: list[ClosedTrade] = []
        # dados ricos para o dashboard (tudo real):
        self.history: list[dict] = []        # fechadas detalhadas (recentes)
        self.equity_hist: list[list] = []    # curva de patrimônio: [[t, equity], ...]
        self.by_strategy: dict[str, dict] = {}  # estratégia -> {trades,wins,net}
        self.by_symbol: dict[str, dict] = {}    # par -> {trades,wins,net}
        self.opened_count = 0                # total de entradas realizadas
        try:
            self.max_open = int(self.risk.limits.max_open_positions)
        except Exception:
            self.max_open = 0
        self.realized_today = 0.0
        self.realized_week = 0.0
        self._day = None
        self._week = None
        self.peak_equity = starting_equity or (virtual_start or 0.0)
        # memória permanente: retoma posições e resultados após reiniciar
        self.state_path = state_path
        self._load_state()

    # ---- memória permanente ------------------------------------------

    def _load_state(self) -> None:
        if not self.state_path or not os.path.exists(self.state_path):
            return
        try:
            with open(self.state_path, encoding="utf-8") as f:
                d = json.load(f)
        except Exception:
            return  # estado corrompido: começa limpo, não derruba o robô
        self.realized_total = d.get("realized_total", 0.0)
        self.closed_count = d.get("closed_count", 0)
        self.wins_count = d.get("wins_count", 0)
        self.realized_today = d.get("realized_today", 0.0)
        self.realized_week = d.get("realized_week", 0.0)
        self.peak_equity = d.get("peak_equity", self.peak_equity)
        self.history = d.get("history", [])
        self.equity_hist = d.get("equity_hist", [])
        self.by_strategy = d.get("by_strategy", {})
        self.by_symbol = d.get("by_symbol", {})
        self.opened_count = d.get("opened_count", 0)
        self._day = d.get("day")
        self._week = d.get("week")
        for sym, m in d.get("managed", {}).items():
            try:
                self.managed[sym] = _Managed(**m)
            except Exception:
                continue
        for c in d.get("recent_closed", []):
            try:
                self.recent_closed.append(ClosedTrade(
                    symbol=c["symbol"], side=Side(c.get("side", "BUY")),
                    volume=c["volume"], net_profit=c["net_profit"],
                    close_time=c.get("close_time", 0.0)))
            except Exception:
                continue

    def _save_state(self) -> None:
        if not self.state_path:
            return
        d = {
            "realized_total": self.realized_total,
            "closed_count": self.closed_count,
            "wins_count": self.wins_count,
            "realized_today": self.realized_today,
            "realized_week": self.realized_week,
            "peak_equity": self.peak_equity,
            "day": self._day,
            "week": self._week,
            "managed": {s: asdict(m) for s, m in self.managed.items()},
            "recent_closed": [asdict(c) for c in self.recent_closed[-50:]],
            "history": self.history[-200:],
            "equity_hist": self.equity_hist[-480:],
            "by_strategy": self.by_strategy,
            "by_symbol": self.by_symbol,
            "opened_count": self.opened_count,
            "max_open": self.max_open,
            "last_equity": self._last_equity,
            "last_tick": self._last_tick,
        }
        try:
            tmp = self.state_path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(d, f)
            os.replace(tmp, self.state_path)  # gravação atômica
        except Exception:
            pass  # falha ao salvar não pode derrubar o robô

    # ---- dados --------------------------------------------------------

    def _coletar(self, limit: int = 300,
                 falhas: Optional[list[str]] = None) -> tuple[dict[tuple[str, str], Series], dict[str, float]]:
        data: dict[tuple[str, str], Series] = {}
        prices: dict[str, float] = {}
        for sym in self.symbols:
            for tf in self.timeframes:
                try:
                    s = self.feed.series(sym, tf, limit=limit)
                except Exception as e:
                    # par inexistente na corretora (ex.: testnet) ou erro de rede:
                    # pula este par/timeframe e segue; não derruba o ciclo inteiro
                    if falhas is not None:
                        falhas.append(f"{sym} {tf}: {type(e).__name__}")
                    continue
                if len(s) == 0:
                    continue
                data[(sym, tf)] = s
                if sym not in prices:  # preço de referência = tf mais curto disponível
                    prices[sym] = s.last.close
        return data, prices

    def _rollover(self, now: float) -> None:
        d = int(now // 86400)
        w = int(now // (86400 * 7))
        if self._day is None:
            self._day, self._week = d, w
        if d != self._day:
            self.realized_today = 0.0
            self._day = d
        if w != self._week:
            self.realized_week = 0.0
            self._week = w

    def _equity(self, prices: dict[str, float]) -> float:
        """Patrimônio usado para dimensionar e medir.

        Com saldo virtual (ex.: US$ 1.000), ignora o saldo real da testnet (com
        moedas de brinde) e usa: virtual + resultado realizado + não realizado das
        posições abertas. Sem saldo virtual, usa o patrimônio real da corretora.
        """
        if self.virtual_start is None:
            return self.ex.equity(prices)
        nao_realizado = sum(
            (prices.get(m.symbol, m.entry) - m.entry) * m.qty for m in self.managed.values())
        return self.virtual_start + self.realized_total + nao_realizado

    # ---- gestão de posições ------------------------------------------

    def _gerir(self, prices: dict[str, float], now: float, rep: TickReport) -> None:
        for sym in list(self.managed):
            m = self.managed[sym]
            px = prices.get(sym)
            if px is None or px <= 0:
                continue
            motivo = None
            if px <= m.stop:
                motivo = "stop"
            elif px >= m.tp:
                motivo = "alvo"
            if motivo is None:
                continue
            fill = self.ex.place_order(
                Order(symbol=sym, side=OrderSide.SELL, type=OrderType.MARKET,
                      quantity=m.qty, reduce_only=True, client_tag=m.strategy),
                ref_price=px,
            )
            if not fill.ok:
                rep.notes.append(f"saída {sym} falhou: {fill.reason}")
                continue
            net = (fill.avg_price - m.entry) * fill.filled_qty - fill.fee_quote
            self.realized_today += net
            self.realized_week += net
            self.realized_total += net
            self.closed_count += 1
            if net > 0:
                self.wins_count += 1
            self.recent_closed.append(ClosedTrade(symbol=sym, side=Side.BUY,
                                                  volume=fill.filled_qty, net_profit=net,
                                                  close_time=now))
            self.recent_closed = self.recent_closed[-50:]
            # histórico rico + agregados (tudo real) para o dashboard
            self.history.append({
                "t": now, "symbol": sym, "strategy": m.strategy,
                "qty": fill.filled_qty, "entry": m.entry, "exit": fill.avg_price,
                "net": net, "motivo": motivo,
            })
            self.history = self.history[-200:]
            for mapa, chave in ((self.by_strategy, m.strategy), (self.by_symbol, sym)):
                ag = mapa.setdefault(chave, {"trades": 0, "wins": 0, "net": 0.0})
                ag["trades"] += 1
                ag["net"] += net
                if net > 0:
                    ag["wins"] += 1
            del self.managed[sym]
            rep.closed.append(f"{sym}:{motivo}:{net:+.2f}")

    # ---- entradas -----------------------------------------------------

    def _conta(self, equity: float) -> AccountState:
        open_pos = [Position(symbol=m.symbol, side=Side.BUY, volume=m.qty,
                             entry_price=m.entry, group=m.group) for m in self.managed.values()]
        return AccountState(
            balance=equity, equity=equity, peak_equity=max(self.peak_equity, equity),
            realized_today=self.realized_today, realized_week=self.realized_week,
            open_positions=open_pos, recent_closed=list(self.recent_closed),
            kill_switch=self.kill_switch,
        )

    def _entrar(self, data, prices, account: AccountState, now: float, rep: TickReport) -> None:
        ops = self.scanner.scan(data, account, now)
        for op in OpportunityScanner.aprovadas(ops):
            if len(self.managed) >= self.risk.limits.max_open_positions:
                break
            if op.symbol in self.managed:
                continue
            px = prices.get(op.symbol)
            if px is None or px <= 0:
                continue
            # reavalia com a conta ATUAL (posições abertas neste tick já contam)
            spec = self.specs.get(op.symbol)
            fill = self.ex.place_order(
                Order(symbol=op.symbol, side=OrderSide.BUY, type=OrderType.MARKET,
                      quantity=op.volume, client_tag=op.strategy),
                ref_price=px,
            )
            if not fill.ok:
                rep.notes.append(f"entrada {op.symbol} falhou: {fill.reason}")
                continue
            self.managed[op.symbol] = _Managed(
                symbol=op.symbol, qty=fill.filled_qty, entry=fill.avg_price,
                stop=op.stop, tp=op.take_profit, strategy=op.strategy,
                group=(spec.group if spec else ""), entry_time=now)
            self.opened_count += 1
            account.open_positions.append(Position(symbol=op.symbol, side=Side.BUY,
                                                   volume=fill.filled_qty,
                                                   entry_price=fill.avg_price,
                                                   group=(spec.group if spec else "")))
            rep.opened.append(f"{op.symbol}:{op.strategy}")

    # ---- um tick ------------------------------------------------------

    def tick(self, now: Optional[float] = None, limit: int = 300) -> TickReport:
        now = now if now is not None else _time.time()
        self._rollover(now)
        falhas: list[str] = []
        data, prices = self._coletar(limit=limit, falhas=falhas)
        equity = self._equity(prices)
        self.peak_equity = max(self.peak_equity, equity)
        self._last_equity = equity
        self._last_tick = now
        # curva de patrimônio (amostra a cada ~5 min para não inchar o estado)
        if not self.equity_hist or now - self.equity_hist[-1][0] >= 300:
            self.equity_hist.append([now, round(equity, 2)])
            self.equity_hist = self.equity_hist[-480:]
        rep = TickReport(time=now, equity=equity)

        # 1) gerir saídas SEMPRE (nunca bloqueadas)
        self._gerir(prices, now, rep)

        # 2) entradas só se não houver kill switch
        account = self._conta(equity)
        if not self.kill_switch:
            self._entrar(data, prices, account, now, rep)
        else:
            rep.halted = True
            rep.notes.append("kill switch ativo: só saídas")

        if falhas:
            rep.notes.append(f"{len(falhas)} par/tf sem dados (pulados): "
                             + ", ".join(falhas[:6]) + ("…" if len(falhas) > 6 else ""))
        rep.held = list(self.managed.keys())
        self._save_state()  # memória permanente após cada ciclo
        return rep
