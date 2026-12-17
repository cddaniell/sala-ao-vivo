#!/usr/bin/env python3
"""DEMONSTRAÇÃO do Opportunity Scanner com dados SINTÉTICOS (não é mercado real).

Mostra o formato da varredura multi-ativo/multi-timeframe com a conta de US$ 1.000.
Os dados reais virão do seu MetaTrader 5 (CSV exportado ou a ponte ao vivo).

Rodar:  python3 scan_demo.py
"""
from ai_engine.data.candle import Candle, Series
from ai_engine.risk.engine import RiskEngine, RiskLimits, AccountState
from ai_engine.scanner.scanner import OpportunityScanner
from ai_engine.strategies.reference import TrendEMA, BreakoutDonchian, MeanReversionBollinger


def serie(symbol, tf, closes, h):
    s = Series(symbol=symbol, timeframe=tf)
    for i, c in enumerate(closes):
        s.append(Candle(time=float(i), open=c, high=c + h, low=c - h, close=c,
                        volume=100, spread_points=2.0))
    return s


def main():
    conta = AccountState(balance=1000.0, equity=1000.0, peak_equity=1000.0)
    # janelas curtas só para a DEMO caber em poucas barras sintéticas;
    # em produção valem os parâmetros padrão (20/26 barras) com histórico de verdade.
    estrategias = [BreakoutDonchian(period=5, atr_period=3),
                   TrendEMA(fast=3, slow=6, atr_period=3),
                   MeanReversionBollinger(period=5, k=1.5, atr_period=3)]
    scanner = OpportunityScanner(RiskEngine(RiskLimits(max_loss_per_trade_pct=1.0)),
                                 strategies=estrategias)

    eur = [1.1000, 1.1010, 1.1000, 1.0990, 1.1000, 1.1005, 1.1000, 1.0995, 1.1050]
    xau = [2400, 2402, 2400, 2398, 2400, 2401, 2400, 2399, 2412]
    btc = [50000, 50200, 50000, 49800, 50000, 50100, 50000, 49900, 52000]
    data = {
        ("EURUSD", "M15"): serie("EURUSD", "M15", eur, 0.0003),
        ("EURUSD", "H1"): serie("EURUSD", "H1", eur, 0.0003),
        ("XAUUSD", "M15"): serie("XAUUSD", "M15", xau, 0.6),
        ("BTCUSD", "M15"): serie("BTCUSD", "M15", btc, 200.0),
    }

    ops = scanner.scan(data, conta)
    print("=== DEMO: varredura (dados sintéticos) — conta US$ 1.000, risco 1% ===\n")
    print(f"{'ATIVO':8} {'TF':4} {'ESTRATÉGIA':18} {'LADO':5} {'ENTRADA':>10} "
          f"{'STOP':>10} {'ALVO':>10} {'R:R':>4} {'LOTE':>5} {'RISCO$':>7}  STATUS")
    for o in ops:
        status = "APROVADA" if o.approved else "recusada: " + (o.reasons[0] if o.reasons else "")
        print(f"{o.symbol:8} {o.timeframe:4} {o.strategy:18} {o.side.value:5} "
              f"{o.entry:>10.4f} {o.stop:>10.4f} {o.take_profit:>10.4f} {o.rr:>4.1f} "
              f"{o.volume:>5.2f} {o.risk_money:>7.2f}  {status}")
    apro = OpportunityScanner.aprovadas(ops)
    print(f"\n{len(apro)} aprovada(s) de {len(ops)} sinais.  (dados reais virão do MT5)")


if __name__ == "__main__":
    main()
