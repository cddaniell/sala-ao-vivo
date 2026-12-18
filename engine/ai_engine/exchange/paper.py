"""PaperExchange — corretora simulada para cripto spot.

Roda 100% offline (sem conta, sem API, sem servidor). Serve para:
- provar o engine ponta a ponta antes de qualquer conta real;
- backtest e demo honestos, com custo de taxa + slippage aplicados.

Honestidade embutida:
- nunca preenche ordem sem preço de referência > 0;
- aplica taxa (fee_rate) e slippage sobre TODA ordem — custo nunca escondido;
- spot: sem alavancagem, sem venda a descoberto, não gasta caixa que não existe;
- saída (reduce_only) só reduz posição existente.

Não é conta real e nunca se apresenta como tal: mode == Mode.PAPER.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional

from .base import (
    Balance,
    Exchange,
    Fill,
    Mode,
    Order,
    OrderSide,
    OrderStatus,
    OrderType,
    PositionBook,
)


@dataclass
class PaperExchange(Exchange):
    """Corretora paper de cripto spot.

    quote_asset: moeda de cotação (ex.: USDT).
    fee_rate: taxa por ordem (0.001 = 0,1%, padrão spot Binance).
    slippage_rate: desvio adverso de preço aplicado a ordens a mercado.
    """

    mode: Mode = Mode.PAPER
    quote_asset: str = "USDT"
    fee_rate: float = 0.001
    slippage_rate: float = 0.0005
    _cash: float = 0.0
    _positions: dict[str, PositionBook] = field(default_factory=dict)
    _order_seq: int = 0

    def __init__(
        self,
        starting_cash: float = 1000.0,
        quote_asset: str = "USDT",
        fee_rate: float = 0.001,
        slippage_rate: float = 0.0005,
    ) -> None:
        self.mode = Mode.PAPER
        self.quote_asset = quote_asset
        self.fee_rate = float(fee_rate)
        self.slippage_rate = float(slippage_rate)
        self._cash = float(starting_cash)
        self._positions = {}
        self._order_seq = 0

    # ---- introspecção -------------------------------------------------

    def balances(self) -> dict[str, Balance]:
        out: dict[str, Balance] = {self.quote_asset: Balance(self.quote_asset, free=self._cash)}
        for sym, pos in self._positions.items():
            if pos.is_open:
                base = _base_asset(sym, self.quote_asset)
                prev = out.get(base, Balance(base))
                out[base] = Balance(base, free=prev.free + pos.quantity, locked=prev.locked)
        return out

    def positions(self) -> dict[str, PositionBook]:
        return {s: p for s, p in self._positions.items() if p.is_open}

    @property
    def cash(self) -> float:
        return self._cash

    def equity(self, prices: dict[str, float]) -> float:
        total = self._cash
        for sym, pos in self._positions.items():
            if not pos.is_open:
                continue
            px = prices.get(sym)
            if px is None or px <= 0:
                # sem preço confiável, marca pelo preço de entrada (não inventa ganho)
                px = pos.avg_entry
            total += pos.quantity * px
        return total

    # ---- execução -----------------------------------------------------

    def place_order(self, order: Order, ref_price: float) -> Fill:
        if ref_price is None or ref_price <= 0:
            return self._reject(order, "sem preço de referência confiável")
        if order.quantity <= 0:
            return self._reject(order, "quantidade deve ser > 0")

        fill_price = self._apply_slippage(order, ref_price)
        notional = order.quantity * fill_price
        fee = notional * self.fee_rate
        slip_cost = order.quantity * abs(fill_price - ref_price)
        self._order_seq += 1
        oid = f"paper-{self._order_seq}"

        if order.side == OrderSide.BUY:
            return self._buy(order, fill_price, notional, fee, slip_cost, oid)
        return self._sell(order, fill_price, notional, fee, slip_cost, oid)

    # ---- internos -----------------------------------------------------

    def _buy(self, order, fill_price, notional, fee, slip_cost, oid) -> Fill:
        cost = notional + fee
        if cost > self._cash + 1e-9:
            return self._reject(order, f"caixa insuficiente: precisa {cost:.2f} {self.quote_asset}, tem {self._cash:.2f}")
        self._cash -= cost
        pos = self._positions.get(order.symbol) or PositionBook(order.symbol)
        new_qty = pos.quantity + order.quantity
        # preço médio ponderado
        pos.avg_entry = (
            (pos.avg_entry * pos.quantity + fill_price * order.quantity) / new_qty
            if new_qty > 0
            else 0.0
        )
        pos.quantity = new_qty
        if order.client_tag:
            pos.strategy = order.client_tag
        self._positions[order.symbol] = pos
        return Fill(
            status=OrderStatus.FILLED,
            symbol=order.symbol,
            side=order.side,
            filled_qty=order.quantity,
            avg_price=fill_price,
            fee_quote=fee,
            slippage_quote=slip_cost,
            order_id=oid,
        )

    def _sell(self, order, fill_price, notional, fee, slip_cost, oid) -> Fill:
        pos = self._positions.get(order.symbol)
        held = pos.quantity if pos else 0.0
        if held <= 0:
            return self._reject(order, "sem posição para vender (spot não permite vender a descoberto)")
        qty = min(order.quantity, held)  # spot: não vende além do que tem
        proceeds = qty * fill_price - fee
        self._cash += proceeds
        pos.quantity = held - qty
        if pos.quantity <= 1e-12:
            pos.quantity = 0.0
            pos.avg_entry = 0.0
            pos.stop = None
            pos.take_profit = None
        self._positions[order.symbol] = pos
        status = OrderStatus.FILLED if qty >= order.quantity - 1e-12 else OrderStatus.PARTIAL
        return Fill(
            status=status,
            symbol=order.symbol,
            side=order.side,
            filled_qty=qty,
            avg_price=fill_price,
            fee_quote=fee,
            slippage_quote=slip_cost,
            order_id=oid,
            reason="" if status == OrderStatus.FILLED else "vendido apenas o disponível em carteira",
        )

    def _apply_slippage(self, order: Order, ref_price: float) -> float:
        if order.type == OrderType.LIMIT and order.price:
            return order.price  # limit preenche no preço pedido (simplificação honesta p/ paper)
        # mercado: desliza contra nós
        if order.side == OrderSide.BUY:
            return ref_price * (1.0 + self.slippage_rate)
        return ref_price * (1.0 - self.slippage_rate)

    def _reject(self, order: Order, reason: str) -> Fill:
        return Fill(
            status=OrderStatus.REJECTED,
            symbol=order.symbol,
            side=order.side,
            reason=reason,
        )

    def set_protection(self, symbol: str, stop: Optional[float] = None, take_profit: Optional[float] = None) -> None:
        """Registra stop/alvo na posição (gestão feita pelo engine, não pela corretora paper)."""
        pos = self._positions.get(symbol)
        if pos and pos.is_open:
            if stop is not None:
                pos.stop = stop
            if take_profit is not None:
                pos.take_profit = take_profit


def _base_asset(symbol: str, quote: str) -> str:
    """BTCUSDT + quote=USDT -> BTC."""
    if symbol.endswith(quote):
        return symbol[: -len(quote)]
    return symbol
