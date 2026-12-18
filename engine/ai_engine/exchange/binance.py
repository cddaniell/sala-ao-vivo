"""Cliente REST Binance Spot (testnet por padrão) — para rodar no HOST de deploy.

IMPORTANTE sobre onde isto roda:
- NÃO roda neste contêiner de desenvolvimento: os domínios da Binance estão
  bloqueados aqui (403). Este módulo é feito para o servidor Linux na nuvem onde
  a Binance é alcançável. Aqui só testamos a lógica pura (assinatura, URLs).

Segurança e regras permanentes:
- Padrão ABSOLUTO = TESTNET (dinheiro fake). LIVE (dinheiro real) exige passar
  explicitamente allow_live=True E a variável de ambiente SALA_LIVE_OK=="EU_AUTORIZO".
  Isso materializa a regra "Solicite autorização específica para movimentar dinheiro real".
- Chaves API vêm SÓ de variáveis de ambiente (BINANCE_API_KEY / BINANCE_API_SECRET).
  Nunca de argumento, log ou chat. O segredo nunca é impresso.
- Sem dependências externas: urllib da stdlib.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
import urllib.parse
import urllib.request
from typing import Optional

from .base import (
    Balance, Exchange, Fill, Mode, Order, OrderSide, OrderStatus, OrderType, PositionBook,
)

# mapeia os timeframes do engine para os intervalos da Binance
INTERVALOS = {"M1": "1m", "M5": "5m", "M15": "15m", "M30": "30m",
              "H1": "1h", "H4": "4h", "D1": "1d"}

BASE_TESTNET = "https://testnet.binance.vision"
BASE_LIVE = "https://api.binance.com"


class BinanceError(RuntimeError):
    pass


def assinar(query: str, secret: str) -> str:
    """HMAC-SHA256 do query string com o segredo (hex). Função pura e testável."""
    return hmac.new(secret.encode(), query.encode(), hashlib.sha256).hexdigest()


class BinanceSpot(Exchange):
    def __init__(self, mode: Mode = Mode.TESTNET, quote_asset: str = "USDT",
                 allow_live: bool = False, recv_window: int = 5000, timeout: float = 15.0):
        if mode == Mode.LIVE:
            if not allow_live or os.environ.get("SALA_LIVE_OK") != "EU_AUTORIZO":
                raise BinanceError(
                    "LIVE bloqueado: dinheiro real exige allow_live=True e "
                    "SALA_LIVE_OK='EU_AUTORIZO'. Use TESTNET para demo.")
        if mode == Mode.PAPER:
            raise BinanceError("BinanceSpot é testnet/live; para paper use PaperExchange.")
        self.mode = mode
        self.quote_asset = quote_asset
        self.recv_window = recv_window
        self.timeout = timeout
        self.base = BASE_LIVE if mode == Mode.LIVE else BASE_TESTNET
        self._key = os.environ.get("BINANCE_API_KEY", "")
        self._secret = os.environ.get("BINANCE_API_SECRET", "")

    # ---- HTTP ---------------------------------------------------------

    def _req(self, method: str, path: str, params: dict, signed: bool) -> dict:
        params = dict(params or {})
        headers = {}
        if signed:
            if not self._key or not self._secret:
                raise BinanceError("faltam BINANCE_API_KEY/BINANCE_API_SECRET no ambiente")
            params["timestamp"] = int(time.time() * 1000)
            params["recvWindow"] = self.recv_window
            query = urllib.parse.urlencode(params)
            params_query = query + "&signature=" + assinar(query, self._secret)
            headers["X-MBX-APIKEY"] = self._key
        else:
            params_query = urllib.parse.urlencode(params)

        url = f"{self.base}{path}"
        data = None
        if method == "GET":
            if params_query:
                url = f"{url}?{params_query}"
        else:
            data = params_query.encode()
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                return json.loads(r.read().decode())
        except urllib.error.HTTPError as e:  # pragma: no cover - rede
            body = e.read().decode(errors="replace")
            raise BinanceError(f"HTTP {e.code} em {path}: {body}") from None

    # ---- dados públicos ----------------------------------------------

    def klines(self, symbol: str, timeframe: str, limit: int = 300) -> list[dict]:
        """Candles no formato que Series.from_rows aceita (time em segundos)."""
        interval = INTERVALOS.get(timeframe)
        if not interval:
            raise BinanceError(f"timeframe sem mapeamento: {timeframe}")
        raw = self._req("GET", "/api/v3/klines",
                        {"symbol": symbol, "interval": interval, "limit": limit}, signed=False)
        rows = []
        for k in raw:
            rows.append({"time": k[0] / 1000.0, "open": k[1], "high": k[2],
                         "low": k[3], "close": k[4], "volume": k[5]})
        return rows

    def ticker_price(self, symbol: str) -> float:
        r = self._req("GET", "/api/v3/ticker/price", {"symbol": symbol}, signed=False)
        return float(r["price"])

    def exchange_filters(self, symbol: str) -> dict:
        """Filtros reais do par (stepSize, minQty, minNotional) — sobrescrevem os padrões."""
        info = self._req("GET", "/api/v3/exchangeInfo", {"symbol": symbol}, signed=False)
        sym = info["symbols"][0]
        out = {}
        for f in sym["filters"]:
            if f["filterType"] == "LOT_SIZE":
                out["min_lot"] = float(f["minQty"])
                out["lot_step"] = float(f["stepSize"])
            elif f["filterType"] in ("MIN_NOTIONAL", "NOTIONAL"):
                out["min_notional"] = float(f.get("minNotional", f.get("notional", 0)))
        return out

    # ---- conta (assinado) --------------------------------------------

    def balances(self) -> dict[str, Balance]:
        acc = self._req("GET", "/api/v3/account", {}, signed=True)
        out: dict[str, Balance] = {}
        for b in acc.get("balances", []):
            free, locked = float(b["free"]), float(b["locked"])
            if free or locked:
                out[b["asset"]] = Balance(b["asset"], free=free, locked=locked)
        return out

    def positions(self) -> dict[str, PositionBook]:
        # spot não tem "posição": derivamos dos saldos de ativos != quote
        out: dict[str, PositionBook] = {}
        for asset, bal in self.balances().items():
            if asset == self.quote_asset or bal.total <= 0:
                continue
            out[f"{asset}{self.quote_asset}"] = PositionBook(
                symbol=f"{asset}{self.quote_asset}", quantity=bal.total)
        return out

    def place_order(self, order: Order, ref_price: float) -> Fill:
        if self.mode == Mode.LIVE and os.environ.get("SALA_LIVE_OK") != "EU_AUTORIZO":
            return Fill(OrderStatus.REJECTED, order.symbol, order.side,
                        reason="LIVE sem autorização (SALA_LIVE_OK)")
        params = {"symbol": order.symbol, "side": order.side.value, "type": order.type.value,
                  "quantity": _fmt(order.quantity)}
        if order.type == OrderType.LIMIT:
            params["timeInForce"] = "GTC"
            params["price"] = _fmt(order.price or ref_price)
        r = self._req("POST", "/api/v3/order", params, signed=True)
        status_map = {"FILLED": OrderStatus.FILLED, "PARTIALLY_FILLED": OrderStatus.PARTIAL,
                      "NEW": OrderStatus.PENDING, "REJECTED": OrderStatus.REJECTED}
        executed = float(r.get("executedQty", 0) or 0)
        cummulative = float(r.get("cummulativeQuoteQty", 0) or 0)
        avg = (cummulative / executed) if executed > 0 else 0.0
        fee = sum(float(f.get("commission", 0) or 0) for f in r.get("fills", [])
                  if f.get("commissionAsset") == self.quote_asset)
        return Fill(status=status_map.get(r.get("status", ""), OrderStatus.PENDING),
                    symbol=order.symbol, side=order.side, filled_qty=executed,
                    avg_price=avg, fee_quote=fee, order_id=str(r.get("orderId", "")))

    def equity(self, prices: dict[str, float]) -> float:
        total = 0.0
        for asset, bal in self.balances().items():
            if asset == self.quote_asset:
                total += bal.total
            else:
                px = prices.get(f"{asset}{self.quote_asset}", 0.0)
                total += bal.total * px
        return total


def _fmt(x: float) -> str:
    # evita notação científica em quantidades/preços pequenos
    return f"{x:.8f}".rstrip("0").rstrip(".")
