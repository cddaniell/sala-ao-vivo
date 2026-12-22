#!/usr/bin/env python3
"""Ponto de entrada do robô de cripto (roda no host Linux 24h).

NÃO roda neste contêiner de desenvolvimento (a Binance é bloqueada aqui). É feito
para o servidor Linux na nuvem, onde a Binance é alcançável.

Configuração por variáveis de ambiente (NUNCA chaves no código/chat):
  SALA_MODE        testnet (padrão) | live
  BINANCE_API_KEY, BINANCE_API_SECRET   chaves (testnet usa chaves de testnet!)
  SALA_SYMBOLS     lista separada por vírgula (padrão: 20 pares USDT do universo)
  SALA_TIMEFRAMES  padrão: M5,M15,H1
  SALA_RISK_PCT    risco por operação em % (padrão: 1.0)
  SALA_EQUITY      saldo virtual (ex.: 1000) p/ dimensionar/medir como US$ 1.000,
                   ignorando moedas de brinde da testnet (vazio = usa saldo real)
  SALA_INTERVAL    segundos entre ticks (padrão: 60)
  SALA_RUN_ONCE    "1" roda um tick só e sai (teste/cron)
  SALA_KILL        "1" liga o kill switch (só saídas, nenhuma entrada nova)
  SALA_PANEL       porta do painel web de acompanhamento (ex.: 8080; vazio = desligado)
  SALA_LIVE_OK     precisa ser "EU_AUTORIZO" para o modo live (trava de dinheiro real)

Demo (recomendado): crie chaves em https://testnet.binance.vision (grátis, saldo
fake), exporte BINANCE_API_KEY/SECRET e rode com SALA_MODE=testnet.
"""
from __future__ import annotations

import os
import sys
import time

from ai_engine.exchange.base import Mode
from ai_engine.exchange.binance import BinanceSpot, BinanceError
from ai_engine.runner.feed import BinanceFeed
from ai_engine.runner.bot import TradingBot
from ai_engine.risk.engine import RiskEngine, RiskLimits
from ai_engine.scanner.scanner import OpportunityScanner
from ai_engine.scanner.universe_crypto import SYMBOL_SPECS, SYMBOLS, TIMEFRAMES


def _env_list(name: str, default: list[str]) -> list[str]:
    raw = os.environ.get(name, "").strip()
    return [x.strip() for x in raw.split(",") if x.strip()] if raw else list(default)


def montar():
    mode_str = os.environ.get("SALA_MODE", "testnet").lower()
    mode = Mode.LIVE if mode_str == "live" else Mode.TESTNET
    allow_live = mode == Mode.LIVE

    client = BinanceSpot(mode=mode, allow_live=allow_live)
    feed = BinanceFeed(client)

    symbols = _env_list("SALA_SYMBOLS", SYMBOLS)
    timeframes = _env_list("SALA_TIMEFRAMES", TIMEFRAMES)
    risk_pct = float(os.environ.get("SALA_RISK_PCT", "1.0"))

    # specs: parte dos padrões, corrige com os filtros REAIS da corretora e
    # REMOVE da lista qualquer par que não exista aqui (ex.: na testnet)
    specs: dict = {}
    for sym in symbols:
        if sym not in SYMBOL_SPECS:
            continue
        spec = SYMBOL_SPECS[sym]
        try:
            f = client.exchange_filters(sym)
            if f.get("min_lot"):
                spec.min_lot = f["min_lot"]
            if f.get("lot_step"):
                spec.lot_step = f["lot_step"]
            specs[sym] = spec
        except BinanceError as e:
            msg = str(e)
            if "Invalid symbol" in msg or "-1121" in msg:
                print(f"[info] {sym} não existe nesta corretora — removido da lista", file=sys.stderr)
            else:
                print(f"[aviso] filtros de {sym} não lidos ({e}); mantido com padrão", file=sys.stderr)
                specs[sym] = spec
    symbols = list(specs.keys())

    # saldo virtual opcional: SALA_EQUITY=1000 faz o robô dimensionar/medir como
    # se a conta tivesse US$ 1.000, mesmo a testnet dando moedas de brinde.
    virtual_env = os.environ.get("SALA_EQUITY", "").strip()
    virtual_start = float(virtual_env) if virtual_env else None

    limits = RiskLimits(max_loss_per_trade_pct=risk_pct)
    risk = RiskEngine(limits)
    scanner = OpportunityScanner(risk, specs=specs)

    kill = os.environ.get("SALA_KILL", "0") == "1"
    # memória permanente: por padrão em ~/sala-robo-estado.json
    state_path = os.environ.get("SALA_STATE") or os.path.expanduser("~/sala-robo-estado.json")
    bot = TradingBot(client, feed, risk, scanner, specs, symbols, timeframes,
                     kill_switch=kill, virtual_start=virtual_start, state_path=state_path)
    return bot, mode, symbols, virtual_start


def main() -> int:
    # rodando como serviço (systemd), o stdout fica em buffer e as linhas de ciclo
    # não aparecem no journal até encher o buffer. Linha-a-linha resolve.
    try:
        sys.stdout.reconfigure(line_buffering=True)
        sys.stderr.reconfigure(line_buffering=True)
    except Exception:
        pass
    try:
        bot, mode, symbols, virtual_start = montar()
    except BinanceError as e:
        print(f"[ERRO] {e}", file=sys.stderr)
        return 2

    saldo = f"saldo virtual US$ {virtual_start:.0f}" if virtual_start else "saldo real da conta"
    print(f"[robô] modo={mode.value} pares={len(symbols)} tf={bot.timeframes} "
          f"({saldo}; dinheiro {'REAL' if mode == Mode.LIVE else 'FAKE/testnet'})")

    # painel web opcional (só leitura): SALA_PANEL=8080 liga a página de acompanhamento
    panel_port = os.environ.get("SALA_PANEL", "").strip()
    if panel_port:
        try:
            from ai_engine.runner.panel import start_panel
            start_panel(int(panel_port), bot.state_path, virtual_start or 0.0)
            print(f"[robô] painel web ligado na porta {panel_port}")
        except Exception as e:
            print(f"[aviso] painel não iniciou: {e}", file=sys.stderr)
    if mode == Mode.LIVE:
        print("[robô] ATENÇÃO: modo LIVE com dinheiro real (trava SALA_LIVE_OK conferida).")

    interval = float(os.environ.get("SALA_INTERVAL", "60"))
    run_once = os.environ.get("SALA_RUN_ONCE", "0") == "1"

    while True:
        try:
            rep = bot.tick()
            print(rep.linha())
            for n in rep.notes:
                print("   ·", n)
        except BinanceError as e:
            print(f"[rede/binance] {e}", file=sys.stderr)
        except Exception as e:  # não derruba o robô por um tick ruim
            print(f"[tick falhou] {type(e).__name__}: {e}", file=sys.stderr)
        if run_once:
            return 0
        time.sleep(interval)


if __name__ == "__main__":
    raise SystemExit(main())
