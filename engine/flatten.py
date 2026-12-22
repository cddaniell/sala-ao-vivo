#!/usr/bin/env python3
"""Zera a conta na corretora: vende todo saldo != USDT de volta para USDT.

Use UMA vez para começar o teste do zero (limpa posições soltas de execuções
anteriores). Respeita o modo (testnet por padrão); LIVE exige a trava SALA_LIVE_OK.

Segurança:
- Nunca mexe no USDT (a moeda de cotação).
- Pula moedas sem par /USDT e poeira (abaixo do mínimo da corretora).
- Não derruba por erro em um ativo: tenta os demais.

Rodar (no host, com as chaves carregadas):
    set -a; . /root/sala-robo.env; set +a
    python3 flatten.py
"""
from __future__ import annotations

import math
import os

from ai_engine.exchange.binance import BinanceSpot, BinanceError
from ai_engine.exchange.base import Mode, Order, OrderSide, OrderType


def _floor(x: float, step: float) -> float:
    return math.floor(x / step) * step if step > 0 else x


def main() -> int:
    mode = Mode.LIVE if os.environ.get("SALA_MODE", "testnet").lower() == "live" else Mode.TESTNET
    ex = BinanceSpot(mode=mode, allow_live=(mode == Mode.LIVE))
    quote = ex.quote_asset
    print(f"[flatten] modo={mode.value} — vendendo tudo para {quote} "
          f"(dinheiro {'REAL' if mode == Mode.LIVE else 'FAKE/testnet'})")

    vendidos = 0
    for asset, b in ex.balances().items():
        if asset == quote or b.free <= 0:
            continue
        sym = f"{asset}{quote}"
        try:
            f = ex.exchange_filters(sym)
            price = ex.ticker_price(sym)
        except BinanceError:
            print(f"  · pulado {asset}: sem par {sym}")
            continue
        step = f.get("lot_step", 0.0)
        min_lot = f.get("min_lot", 0.0)
        min_notional = f.get("min_notional", 0.0)
        qty = _floor(b.free, step)
        if qty < min_lot or (min_notional and qty * price < min_notional):
            print(f"  · pulado {asset}: poeira ({b.free})")
            continue
        try:
            fill = ex.place_order(
                Order(sym, OrderSide.SELL, OrderType.MARKET, qty, reduce_only=True),
                ref_price=price)
            print(f"  · {asset}: vendido {fill.filled_qty} -> {fill.status.value} {fill.reason}".rstrip())
            vendidos += 1
        except BinanceError as e:
            print(f"  · {asset}: falhou ({e})")

    print(f"[flatten] fim: {vendidos} ativo(s) vendidos. Saldo concentrado em {quote}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
