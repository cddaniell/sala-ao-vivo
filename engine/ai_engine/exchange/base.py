"""Camada de execução — interface neutra de exchange.

Define o contrato que qualquer corretora de cripto (paper, testnet ou real)
precisa cumprir. O engine (scanner + risco) fala só com esta interface, nunca
com uma corretora específica. Assim trocamos PaperExchange -> BinanceTestnet ->
Binance real sem mexer no núcleo.

Regras permanentes refletidas aqui:
- Nada de ordem a mercado sem preço conhecido (evita "inventar" preenchimento).
- Toda ordem registra taxa e slippage reais do ambiente (não esconder custo).
- O modo (paper/testnet/live) é explícito e auditável.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional


class Mode(str, Enum):
    """Ambiente de execução. 'live' só com autorização humana explícita."""

    PAPER = "paper"      # simulado, roda em qualquer lugar, sem conta/rede
    TESTNET = "testnet"  # API real da corretora, dinheiro fake
    LIVE = "live"        # dinheiro real — exige autorização específica


class OrderSide(str, Enum):
    BUY = "BUY"
    SELL = "SELL"


class OrderType(str, Enum):
    MARKET = "MARKET"
    LIMIT = "LIMIT"


class OrderStatus(str, Enum):
    FILLED = "FILLED"
    PARTIAL = "PARTIAL"
    REJECTED = "REJECTED"
    PENDING = "PENDING"


@dataclass(frozen=True)
class Order:
    """Pedido de ordem. quantity é em quantidade do ativo base (ex.: BTC)."""

    symbol: str
    side: OrderSide
    type: OrderType
    quantity: float
    price: Optional[float] = None  # obrigatório p/ LIMIT; p/ MARKET é o preço de referência
    reduce_only: bool = False      # True = só reduz/encerra posição (saída)
    client_tag: str = ""           # rastreio (estratégia/opportunity que originou)


@dataclass(frozen=True)
class Fill:
    """Resultado do envio de uma ordem. Sempre reflete custo real aplicado."""

    status: OrderStatus
    symbol: str
    side: OrderSide
    filled_qty: float = 0.0
    avg_price: float = 0.0
    fee_quote: float = 0.0          # taxa cobrada, na moeda de cotação (ex.: USDT)
    slippage_quote: float = 0.0     # custo de slippage estimado, na moeda de cotação
    order_id: str = ""
    reason: str = ""                # motivo quando REJECTED

    @property
    def ok(self) -> bool:
        return self.status in (OrderStatus.FILLED, OrderStatus.PARTIAL)


@dataclass(frozen=True)
class Balance:
    """Saldo de um ativo."""

    asset: str
    free: float = 0.0
    locked: float = 0.0

    @property
    def total(self) -> float:
        return self.free + self.locked


@dataclass
class PositionBook:
    """Posição aberta de um símbolo (spot: quantidade do ativo base)."""

    symbol: str
    quantity: float = 0.0           # >0 comprado; spot não tem vendido a descoberto
    avg_entry: float = 0.0
    stop: Optional[float] = None
    take_profit: Optional[float] = None
    strategy: str = ""

    @property
    def is_open(self) -> bool:
        return abs(self.quantity) > 0.0


class Exchange(ABC):
    """Contrato mínimo que o engine usa. Implementações: paper, testnet, live."""

    mode: Mode
    quote_asset: str  # moeda de cotação (ex.: USDT)

    @abstractmethod
    def balances(self) -> dict[str, Balance]:
        """Saldos atuais por ativo."""

    @abstractmethod
    def positions(self) -> dict[str, PositionBook]:
        """Posições abertas por símbolo."""

    @abstractmethod
    def place_order(self, order: Order, ref_price: float) -> Fill:
        """Envia uma ordem. ref_price é o preço de mercado conhecido no momento.

        Nunca preenche sem ref_price > 0 (não inventamos preço).
        """

    @abstractmethod
    def equity(self, prices: dict[str, float]) -> float:
        """Patrimônio total (quote) marcado a mercado com os preços informados."""
