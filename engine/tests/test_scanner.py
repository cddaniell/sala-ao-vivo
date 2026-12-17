from ai_engine.data.candle import Candle, Series
from ai_engine.strategies.reference import TrendEMA, BreakoutDonchian, MeanReversionBollinger
from ai_engine.risk.engine import RiskEngine, RiskLimits, AccountState, Side
from ai_engine.scanner.scanner import OpportunityScanner


def serie(symbol, tf, closes, h=0.0005, spread=2.0):
    s = Series(symbol=symbol, timeframe=tf)
    for i, c in enumerate(closes):
        s.append(Candle(time=float(i), open=c, high=c + h, low=c - h, close=c,
                        volume=100, spread_points=spread))
    return s


def conta1000():
    return AccountState(balance=1000.0, equity=1000.0, peak_equity=1000.0)


def replay_ate_sinal(strat, symbol, tf, closes, h=0.0005):
    """Reproduz a série barra a barra e devolve o primeiro sinal gerado."""
    for k in range(3, len(closes) + 1):
        sig = strat.generate(serie(symbol, tf, closes[:k], h))
        if sig is not None:
            return sig
    return None


def test_trend_ema_gera_compra_na_virada():
    closes = [106, 105, 104, 103, 102, 101, 100, 99, 98, 99, 101, 103, 105, 107]
    sig = replay_ate_sinal(TrendEMA(fast=2, slow=4, atr_period=3), "EURUSD", "H1", closes, h=0.3)
    assert sig is not None and sig.side == Side.BUY and sig.rr > 0


def test_breakout_gera_compra():
    closes = [10, 10.1, 10, 9.9, 10, 10.05, 10, 9.95, 10.5]  # último rompe a máxima
    sig = BreakoutDonchian(period=5, atr_period=3).generate(serie("EURUSD", "M15", closes, h=0.02))
    assert sig is not None and sig.side == Side.BUY
    assert sig.stop < sig.entry < sig.take_profit


# EURUSD realista (~1.10): o último candle rompe a máxima dos 5 anteriores
EUR_BREAKOUT = [1.1000, 1.1010, 1.1000, 1.0990, 1.1000, 1.1005, 1.1000, 1.0995, 1.1050]


def test_meanrev_gera_compra_na_banda_inferior():
    # com k=1.5 um candle abaixo da banda já rompe (com k=2 um ponto isolado cai exatamente na banda)
    closes = [10, 10, 10, 10, 10, 10, 9.0, 9.3]
    sig = MeanReversionBollinger(period=5, k=1.5, atr_period=3).generate(
        serie("EURUSD", "M15", closes, h=0.05))
    assert sig is not None and sig.side == Side.BUY


def test_scanner_aprova_e_dimensiona_para_1000():
    data = {("EURUSD", "M15"): serie("EURUSD", "M15", EUR_BREAKOUT, h=0.0003)}
    sc = OpportunityScanner(RiskEngine(RiskLimits(max_loss_per_trade_pct=1.0)),
                            strategies=[BreakoutDonchian(period=5, atr_period=3)])
    ops = sc.scan(data, conta1000())
    assert len(ops) == 1
    o = ops[0]
    assert o.approved and o.volume >= 0.01
    assert o.risk_money <= 10.0 + 1e-6  # risco <= 1% de 1000


def test_scanner_recusa_ativo_pesado_para_conta_pequena():
    # BTCUSD com candles enormes: nem o lote mínimo cabe em US$ 10 de risco
    closes = [50000, 50200, 50000, 49800, 50000, 50100, 50000, 49900, 52000]
    data = {("BTCUSD", "M15"): serie("BTCUSD", "M15", closes, h=200.0, spread=100.0)}
    sc = OpportunityScanner(RiskEngine(RiskLimits(max_loss_per_trade_pct=1.0)),
                            strategies=[BreakoutDonchian(period=5, atr_period=3)])
    ops = sc.scan(data, conta1000())
    assert len(ops) == 1
    assert not ops[0].approved
    assert any("não cabe no risco" in r for r in ops[0].reasons)


def test_scanner_multi_ativo_multi_timeframe_ranqueia_aprovadas_primeiro():
    data = {
        ("EURUSD", "M5"): serie("EURUSD", "M5", EUR_BREAKOUT, h=0.0003),
        ("EURUSD", "H1"): serie("EURUSD", "H1", EUR_BREAKOUT, h=0.0003),
        ("BTCUSD", "M15"): serie("BTCUSD", "M15",
                                 [50000, 50200, 50000, 49800, 50000, 50100, 50000, 49900, 52000],
                                 h=200.0, spread=100.0),
    }
    sc = OpportunityScanner(RiskEngine(), strategies=[BreakoutDonchian(period=5, atr_period=3)])
    ops = sc.scan(data, conta1000())
    assert len(ops) == 3
    # aprovadas vêm antes das rejeitadas
    assert ops[0].approved and not ops[-1].approved
    assert len(OpportunityScanner.aprovadas(ops)) == 2
