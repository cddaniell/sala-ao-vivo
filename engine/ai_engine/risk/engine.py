"""Motor de Risco soberano (AGENTE 06 do AI Trading Engine V3).

Este módulo tem AUTORIDADE SUPERIOR a qualquer outro agente: nenhuma ordem
chega ao MetaTrader 5 sem um veredito APROVADO daqui. É de propósito simples,
determinístico e sem dependências externas — para ser auditável e testável.

Regras inegociáveis (ver documento V3, seções 5-AGENTE 06, 11 e 22):
  - Proíbe martingale / aumento de lote para recuperar prejuízo.
  - Nunca bloqueia a SAÍDA de uma posição (fechar é sempre permitido).
  - Bloqueia entrada com dados desatualizados.
  - Dimensiona a posição pelo risco por operação; não aumenta para "recuperar".
  - Limites de perda por operação, diária, semanal, drawdown, exposição,
    margem, posições simultâneas, correlação, spread anormal, circuit breaker
    e kill switch.

Tudo em dinheiro da conta (demo). Nada aqui movimenta dinheiro real.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Optional


class Side(str, Enum):
    BUY = "BUY"
    SELL = "SELL"


class Decision(str, Enum):
    BUY = "BUY"
    SELL = "SELL"
    HOLD = "HOLD"
    CLOSE = "CLOSE"
    REDUCE = "REDUCE"


@dataclass
class RiskLimits:
    """Limites de risco. Padrões conservadores para conta demo."""
    max_loss_per_trade_pct: float = 1.0      # % do saldo arriscado por operação
    max_daily_loss_pct: float = 3.0          # perda diária máxima (circuit breaker)
    max_weekly_loss_pct: float = 6.0         # perda semanal máxima
    max_drawdown_pct: float = 15.0           # drawdown do pico de patrimônio
    max_open_positions: int = 5              # posições simultâneas
    max_positions_per_symbol: int = 1        # posições por ativo
    max_positions_per_group: int = 2         # posições em ativos correlacionados
    max_margin_usage_pct: float = 50.0       # uso de margem sobre o patrimônio
    max_leverage: float = 30.0               # alavancagem efetiva máxima
    min_reward_risk: float = 1.5             # alvo/stop mínimo
    require_stop_loss: bool = True           # stop obrigatório
    require_take_profit: bool = False        # alvo obrigatório
    max_spread_points: float = 30.0          # proteção contra spread anormal
    max_data_age_seconds: float = 60.0       # idade máxima dos dados da decisão
    min_lot: float = 0.01
    max_lot: float = 100.0
    lot_step: float = 0.01
    allow_increase_after_loss: bool = False  # False = anti-martingale ligado


@dataclass
class Position:
    symbol: str
    side: Side
    volume: float
    entry_price: float
    margin: float = 0.0
    group: str = ""          # grupo de correlação (ex.: "USD", "XAU")


@dataclass
class ClosedTrade:
    symbol: str
    side: Side
    volume: float
    net_profit: float
    close_time: float = 0.0   # epoch seconds


@dataclass
class AccountState:
    balance: float
    equity: float
    peak_equity: float
    margin_used: float = 0.0
    margin_free: float = 0.0
    realized_today: float = 0.0            # resultado líquido do dia (negativo = perda)
    realized_week: float = 0.0
    open_positions: list[Position] = field(default_factory=list)
    recent_closed: list[ClosedTrade] = field(default_factory=list)  # mais recente por último
    kill_switch: bool = False              # trava manual de emergência (só entradas)


@dataclass
class OrderRequest:
    symbol: str
    side: Side
    volume: float
    price: float
    stop_loss: Optional[float] = None
    take_profit: Optional[float] = None
    value_per_point_per_lot: float = 0.0   # dinheiro ganho/perdido por 1 "ponto" por lote
    point: float = 0.0001                  # tamanho de 1 ponto no preço do ativo
    spread_points: float = 0.0
    margin_required: float = 0.0           # margem estimada para abrir (0 = não checa)
    notional: float = 0.0                  # valor nocional (para alavancagem; 0 = não checa)
    group: str = ""
    data_timestamp: float = 0.0            # epoch seconds dos dados usados na decisão
    now: float = 0.0                       # epoch seconds atual
    is_exit: bool = False                  # True = fechar/reduzir posição


@dataclass
class RiskVerdict:
    approved: bool
    reasons: list[str] = field(default_factory=list)
    max_volume: float = 0.0                # maior volume que respeita o risco por operação
    adjusted_volume: Optional[float] = None  # volume sugerido (<= pedido e <= max_volume)

    @property
    def blocked(self) -> bool:
        return not self.approved


def _floor_step(x: float, step: float) -> float:
    if step <= 0:
        return x
    # + epsilon para evitar que 0.5/0.01 = 49.9999... trunque para 0.49
    return round(int(x / step + 1e-9) * step, 10)


class RiskEngine:
    """Avalia cada ordem contra os limites. Determinístico e sem efeitos colaterais."""

    def __init__(self, limits: Optional[RiskLimits] = None):
        self.limits = limits or RiskLimits()

    # ---- dimensionamento ----
    def max_volume_for_risk(self, order: OrderRequest, account: AccountState) -> float:
        """Maior volume cujo prejuízo no stop <= risco máximo por operação."""
        L = self.limits
        if order.stop_loss is None or order.value_per_point_per_lot <= 0 or order.point <= 0:
            return 0.0
        stop_dist_points = abs(order.price - order.stop_loss) / order.point
        if stop_dist_points <= 0:
            return 0.0
        money_risk_per_lot = stop_dist_points * order.value_per_point_per_lot
        if money_risk_per_lot <= 0:
            return 0.0
        risk_amount = account.balance * L.max_loss_per_trade_pct / 100.0
        vol = risk_amount / money_risk_per_lot
        vol = _floor_step(vol, L.lot_step)
        return max(0.0, min(vol, L.max_lot))

    # ---- avaliação principal ----
    def evaluate(self, order: OrderRequest, account: AccountState) -> RiskVerdict:
        L = self.limits
        reasons: list[str] = []

        # SAÍDA nunca é bloqueada (fechar/reduzir é sempre permitido).
        if order.is_exit:
            return RiskVerdict(approved=True, reasons=["saída: sempre permitida"])

        # 1) kill switch de emergência
        if account.kill_switch:
            reasons.append("kill switch ativo: novas entradas bloqueadas")

        # 2) dados desatualizados
        if L.max_data_age_seconds > 0 and order.now > 0 and order.data_timestamp > 0:
            age = order.now - order.data_timestamp
            if age > L.max_data_age_seconds:
                reasons.append(f"dados desatualizados: {age:.0f}s (máx {L.max_data_age_seconds:.0f}s)")

        # 3) stop obrigatório e no lado certo
        if L.require_stop_loss and order.stop_loss is None:
            reasons.append("sem stop loss (obrigatório)")
        if order.stop_loss is not None:
            if order.side == Side.BUY and order.stop_loss >= order.price:
                reasons.append("stop de compra deve ser abaixo do preço")
            if order.side == Side.SELL and order.stop_loss <= order.price:
                reasons.append("stop de venda deve ser acima do preço")

        # 4) alvo e relação ganho/risco
        if L.require_take_profit and order.take_profit is None:
            reasons.append("sem take profit (obrigatório)")
        if order.take_profit is not None and order.stop_loss is not None:
            stop_dist = abs(order.price - order.stop_loss)
            tp_dist = abs(order.take_profit - order.price)
            if stop_dist > 0:
                rr = tp_dist / stop_dist
                if rr < L.min_reward_risk:
                    reasons.append(f"ganho/risco {rr:.2f} < mínimo {L.min_reward_risk:.2f}")

        # 5) spread anormal
        if L.max_spread_points > 0 and order.spread_points > L.max_spread_points:
            reasons.append(f"spread anormal: {order.spread_points:.0f} pts (máx {L.max_spread_points:.0f})")

        # 6) perda diária (circuit breaker) e semanal
        if account.realized_today <= -(account.balance * L.max_daily_loss_pct / 100.0):
            reasons.append(f"limite de perda diária atingido ({L.max_daily_loss_pct:.1f}%): circuit breaker")
        if account.realized_week <= -(account.balance * L.max_weekly_loss_pct / 100.0):
            reasons.append(f"limite de perda semanal atingido ({L.max_weekly_loss_pct:.1f}%)")

        # 7) drawdown do pico de patrimônio
        if account.peak_equity > 0:
            dd = (account.peak_equity - account.equity) / account.peak_equity * 100.0
            if dd >= L.max_drawdown_pct:
                reasons.append(f"drawdown {dd:.1f}% >= máximo {L.max_drawdown_pct:.1f}%")

        # 8) posições simultâneas, por ativo e por grupo correlacionado
        if len(account.open_positions) >= L.max_open_positions:
            reasons.append(f"máximo de posições simultâneas ({L.max_open_positions})")
        same_symbol = sum(1 for p in account.open_positions if p.symbol == order.symbol)
        if same_symbol >= L.max_positions_per_symbol:
            reasons.append(f"máximo de posições em {order.symbol} ({L.max_positions_per_symbol})")
        if order.group:
            same_group = sum(1 for p in account.open_positions if p.group == order.group)
            if same_group >= L.max_positions_per_group:
                reasons.append(f"máximo de posições no grupo {order.group} ({L.max_positions_per_group})")

        # 9) margem e alavancagem
        if order.margin_required > 0:
            usada = account.margin_used + order.margin_required
            teto = account.equity * L.max_margin_usage_pct / 100.0
            if usada > teto:
                reasons.append(f"uso de margem {usada:.2f} > teto {teto:.2f} ({L.max_margin_usage_pct:.0f}%)")
        if order.notional > 0 and account.equity > 0:
            lev = order.notional / account.equity
            if lev > L.max_leverage:
                reasons.append(f"alavancagem {lev:.1f}x > máximo {L.max_leverage:.1f}x")

        # 10) dimensionamento: não pode exceder o risco por operação
        max_vol = self.max_volume_for_risk(order, account)
        if order.stop_loss is not None and order.value_per_point_per_lot > 0:
            if max_vol <= 0:
                reasons.append("stop muito distante para o risco por operação: nenhum volume cabe")
            elif order.volume > max_vol + 1e-9:
                reasons.append(
                    f"volume {order.volume:.2f} excede o risco por operação "
                    f"({L.max_loss_per_trade_pct:.1f}%): máximo {max_vol:.2f}"
                )

        # 11) anti-martingale: não aumentar lote para recuperar perda
        if not L.allow_increase_after_loss:
            ultimo = self._ultimo_fechado(account, order.symbol)
            if ultimo is not None and ultimo.net_profit < 0 and order.volume > ultimo.volume + 1e-9:
                reasons.append(
                    "aumento de lote após prejuízo (martingale proibido): "
                    f"{order.volume:.2f} > {ultimo.volume:.2f} da última operação com perda"
                )
            if self._streak_crescente(account, order):
                reasons.append("lotes crescendo numa sequência de perdas (martingale proibido)")

        approved = len(reasons) == 0
        adjusted = None
        if approved:
            adjusted = order.volume if max_vol <= 0 else min(order.volume, max_vol)
            adjusted = max(L.min_lot, _floor_step(adjusted, L.lot_step)) if adjusted > 0 else adjusted
        return RiskVerdict(approved=approved, reasons=reasons, max_volume=max_vol, adjusted_volume=adjusted)

    # ---- auxiliares ----
    @staticmethod
    def _ultimo_fechado(account: AccountState, symbol: str) -> Optional[ClosedTrade]:
        for t in reversed(account.recent_closed):
            if t.symbol == symbol:
                return t
        return None

    @staticmethod
    def _streak_crescente(account: AccountState, order: OrderRequest, janela: int = 3) -> bool:
        """Detecta lotes crescentes dentro de uma sequência recente de perdas no ativo."""
        perdas = [t for t in account.recent_closed if t.symbol == order.symbol][-janela:]
        if len(perdas) < 2 or any(t.net_profit >= 0 for t in perdas):
            return False
        vols = [t.volume for t in perdas] + [order.volume]
        return all(b > a + 1e-9 for a, b in zip(vols, vols[1:]))
