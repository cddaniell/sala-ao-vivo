#!/usr/bin/env python3
"""Resumo de desempenho do robô (lê o estado salvo). Rodar no host.

    set -a; . /root/sala-robo.env; set +a
    python3 resumo.py

Mostra: patrimônio virtual, resultado acumulado, nº de trades, acerto, posições
abertas (marcadas a mercado quando dá para ler o preço). Só lê — não opera.
"""
from __future__ import annotations

import json
import os


def main() -> int:
    state = os.environ.get("SALA_STATE") or os.path.expanduser("~/sala-robo-estado.json")
    virtual = float(os.environ.get("SALA_EQUITY", "1000") or 1000)

    if not os.path.exists(state):
        print(f"[resumo] sem estado ainda ({state}). O robô talvez não tenha fechado nenhum ciclo.")
        return 0
    with open(state, encoding="utf-8") as f:
        d = json.load(f)

    managed = d.get("managed", {})
    realized_total = d.get("realized_total", 0.0)
    closed_count = d.get("closed_count", 0)
    wins = d.get("wins_count", 0)

    # marca posições abertas a mercado (se conseguir ler preço)
    unreal = 0.0
    precos: dict[str, float] = {}
    try:
        from ai_engine.exchange.binance import BinanceSpot
        from ai_engine.exchange.base import Mode
        mode = Mode.LIVE if os.environ.get("SALA_MODE", "testnet").lower() == "live" else Mode.TESTNET
        ex = BinanceSpot(mode=mode, allow_live=(mode == Mode.LIVE))
        for sym, m in managed.items():
            precos[sym] = ex.ticker_price(sym)
            unreal += (precos[sym] - m["entry"]) * m["qty"]
    except Exception:
        pass  # sem rede/chave: mostra só o realizado

    equity = virtual + realized_total + unreal
    acerto = (100.0 * wins / closed_count) if closed_count else 0.0

    print("==================== RESUMO DO ROBÔ ====================")
    print(f" Patrimônio virtual : US$ {equity:,.2f}")
    print(f"   base US$ {virtual:,.0f}  +  realizado {realized_total:+,.2f}  +  em aberto {unreal:+,.2f}")
    print(f" Retorno acumulado  : {((equity/virtual - 1) * 100):+.2f}%")
    print(f" Trades fechados    : {closed_count}   | acerto {acerto:.1f}% ({wins}/{closed_count})")
    print(f" Posições abertas   : {len(managed)}")
    for sym, m in managed.items():
        px = precos.get(sym)
        pnl = f"{((px - m['entry']) * m['qty']):+.2f}" if px else "s/ preço"
        agora = f" | preço {px}" if px else ""
        print(f"   - {sym}: qtd {m['qty']} | entrada {m['entry']} | stop {m['stop']} | alvo {m['tp']}"
              f"{agora} | PnL {pnl} | {m.get('strategy', '')}")
    print("========================================================")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
