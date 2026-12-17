"""Testes do Motor de Risco soberano. Puro Python, sem dependências externas."""
from ai_engine.risk import (
    RiskEngine, RiskLimits, AccountState, OrderRequest, Position, ClosedTrade, Side,
)


def conta(**kw):
    base = dict(balance=10_000.0, equity=10_000.0, peak_equity=10_000.0)
    base.update(kw)
    return AccountState(**base)


def ordem(**kw):
    # EURUSD-like: point 0.0001, US$10 por ponto por lote; stop a 20 pontos
    base = dict(
        symbol="EURUSD", side=Side.BUY, volume=0.10, price=1.1000,
        stop_loss=1.0980, take_profit=1.1040,
        value_per_point_per_lot=10.0, point=0.0001,
        spread_points=5.0, data_timestamp=1000.0, now=1010.0,
    )
    base.update(kw)
    return OrderRequest(**base)


def test_ordem_boa_e_aprovada():
    v = RiskEngine().evaluate(ordem(), conta())
    assert v.approved, v.reasons
    assert v.adjusted_volume is not None and v.adjusted_volume > 0


def test_saida_sempre_permitida_mesmo_com_kill_switch_e_perda_diaria():
    c = conta(kill_switch=True, realized_today=-9_000.0)
    v = RiskEngine().evaluate(ordem(is_exit=True, stop_loss=None), c)
    assert v.approved


def test_kill_switch_bloqueia_entrada():
    v = RiskEngine().evaluate(ordem(), conta(kill_switch=True))
    assert v.blocked and any("kill switch" in r for r in v.reasons)


def test_sem_stop_e_bloqueado():
    v = RiskEngine().evaluate(ordem(stop_loss=None), conta())
    assert v.blocked and any("sem stop" in r for r in v.reasons)


def test_stop_do_lado_errado():
    v = RiskEngine().evaluate(ordem(side=Side.BUY, stop_loss=1.1050), conta())
    assert v.blocked and any("stop de compra" in r for r in v.reasons)


def test_dados_desatualizados():
    v = RiskEngine().evaluate(ordem(data_timestamp=1000.0, now=2000.0), conta())
    assert v.blocked and any("desatualizados" in r for r in v.reasons)


def test_spread_anormal():
    v = RiskEngine().evaluate(ordem(spread_points=100.0), conta())
    assert v.blocked and any("spread anormal" in r for r in v.reasons)


def test_ganho_risco_insuficiente():
    # alvo a 10 pts, stop a 20 pts -> rr 0.5 < 1.5
    v = RiskEngine().evaluate(ordem(take_profit=1.1010), conta())
    assert v.blocked and any("ganho/risco" in r for r in v.reasons)


def test_perda_diaria_circuit_breaker():
    # 3% de 10.000 = 300; perda de 350 estoura
    v = RiskEngine().evaluate(ordem(), conta(realized_today=-350.0))
    assert v.blocked and any("perda diária" in r for r in v.reasons)


def test_drawdown_maximo():
    c = conta(equity=8_000.0, peak_equity=10_000.0)  # 20% de drawdown
    v = RiskEngine().evaluate(ordem(), c)
    assert v.blocked and any("drawdown" in r for r in v.reasons)


def test_maximo_posicoes_simultaneas():
    pos = [Position(symbol=f"S{i}", side=Side.BUY, volume=0.1, entry_price=1.0) for i in range(5)]
    v = RiskEngine().evaluate(ordem(), conta(open_positions=pos))
    assert v.blocked and any("posições simultâneas" in r for r in v.reasons)


def test_maximo_por_ativo():
    pos = [Position(symbol="EURUSD", side=Side.BUY, volume=0.1, entry_price=1.1)]
    v = RiskEngine().evaluate(ordem(), conta(open_positions=pos))
    assert v.blocked and any("posições em EURUSD" in r for r in v.reasons)


def test_grupo_correlacionado():
    lim = RiskLimits(max_positions_per_group=1)
    pos = [Position(symbol="USDJPY", side=Side.BUY, volume=0.1, entry_price=150.0, group="USD")]
    v = RiskEngine(lim).evaluate(ordem(symbol="USDCHF", group="USD"), conta(open_positions=pos))
    assert v.blocked and any("grupo USD" in r for r in v.reasons)


def test_volume_excede_risco_por_operacao():
    # risco 1% de 10.000 = 100; stop 20 pts * 10/pt = 200 por lote -> máx 0.5 lote
    v = RiskEngine().evaluate(ordem(volume=1.0), conta())
    assert v.blocked and any("excede o risco por operação" in r for r in v.reasons)
    assert abs(v.max_volume - 0.5) < 1e-9


def test_volume_no_limite_passa_e_ajusta():
    v = RiskEngine().evaluate(ordem(volume=0.5), conta())
    assert v.approved
    assert abs(v.adjusted_volume - 0.5) < 1e-9


def test_margem_excede_teto():
    # teto 50% de 10.000 = 5.000; já usados 4.800 + 500 = 5.300 estoura
    v = RiskEngine().evaluate(ordem(margin_required=500.0), conta(margin_used=4_800.0))
    assert v.blocked and any("margem" in r for r in v.reasons)


def test_alavancagem_excede():
    v = RiskEngine().evaluate(ordem(notional=400_000.0), conta())  # 40x sobre 10.000
    assert v.blocked and any("alavancagem" in r for r in v.reasons)


def test_anti_martingale_aumento_apos_perda():
    c = conta(recent_closed=[ClosedTrade(symbol="EURUSD", side=Side.BUY, volume=0.10, net_profit=-50.0)])
    v = RiskEngine().evaluate(ordem(volume=0.20), c)
    assert v.blocked and any("martingale" in r for r in v.reasons)


def test_anti_martingale_sequencia_crescente():
    c = conta(recent_closed=[
        ClosedTrade(symbol="EURUSD", side=Side.BUY, volume=0.10, net_profit=-10.0),
        ClosedTrade(symbol="EURUSD", side=Side.BUY, volume=0.20, net_profit=-10.0),
    ])
    v = RiskEngine().evaluate(ordem(volume=0.30), c)
    assert v.blocked and any("sequência de perdas" in r for r in v.reasons)


def test_mesmo_volume_apos_perda_e_permitido():
    # repetir o mesmo lote após uma perda NÃO é martingale
    c = conta(recent_closed=[ClosedTrade(symbol="EURUSD", side=Side.BUY, volume=0.10, net_profit=-50.0)])
    v = RiskEngine().evaluate(ordem(volume=0.10), c)
    assert v.approved, v.reasons
