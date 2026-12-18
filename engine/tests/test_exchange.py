"""Testes da PaperExchange: custos reais, sem caixa negativo, sem short no spot."""
from ai_engine.exchange import (
    PaperExchange, Order, OrderSide, OrderType, OrderStatus, Mode,
)


def test_modo_paper_explicito():
    ex = PaperExchange(starting_cash=1000.0)
    assert ex.mode == Mode.PAPER
    assert ex.quote_asset == "USDT"


def test_compra_aplica_taxa_e_slippage():
    ex = PaperExchange(starting_cash=1000.0, fee_rate=0.001, slippage_rate=0.0005)
    f = ex.place_order(
        Order("BTCUSDT", OrderSide.BUY, OrderType.MARKET, quantity=0.01), ref_price=50000.0)
    assert f.status == OrderStatus.FILLED
    # preço de compra desliza para cima
    assert f.avg_price == 50000.0 * 1.0005
    assert f.fee_quote > 0
    assert f.slippage_quote > 0
    # caixa debitado = nocional + taxa
    nocional = 0.01 * f.avg_price
    assert abs(ex.cash - (1000.0 - nocional - f.fee_quote)) < 1e-6


def test_recusa_sem_preco():
    ex = PaperExchange(starting_cash=1000.0)
    f = ex.place_order(Order("BTCUSDT", OrderSide.BUY, OrderType.MARKET, 0.01), ref_price=0.0)
    assert f.status == OrderStatus.REJECTED
    assert "referência" in f.reason


def test_recusa_caixa_insuficiente():
    ex = PaperExchange(starting_cash=100.0)
    f = ex.place_order(Order("BTCUSDT", OrderSide.BUY, OrderType.MARKET, 0.01), ref_price=50000.0)
    assert f.status == OrderStatus.REJECTED
    assert "caixa insuficiente" in f.reason


def test_nao_vende_a_descoberto_no_spot():
    ex = PaperExchange(starting_cash=1000.0)
    f = ex.place_order(Order("BTCUSDT", OrderSide.SELL, OrderType.MARKET, 0.01), ref_price=50000.0)
    assert f.status == OrderStatus.REJECTED
    assert "descoberto" in f.reason


def test_ciclo_compra_venda_atualiza_posicao_e_caixa():
    ex = PaperExchange(starting_cash=1000.0, fee_rate=0.0, slippage_rate=0.0)
    ex.place_order(Order("ETHUSDT", OrderSide.BUY, OrderType.MARKET, 0.1), ref_price=2000.0)
    assert ex.positions()["ETHUSDT"].quantity == 0.1
    assert ex.positions()["ETHUSDT"].avg_entry == 2000.0
    # vende tudo a 2100 -> lucro 0.1*100 = 10
    ex.place_order(Order("ETHUSDT", OrderSide.SELL, OrderType.MARKET, 0.1, reduce_only=True), ref_price=2100.0)
    assert "ETHUSDT" not in ex.positions()
    assert abs(ex.cash - 1010.0) < 1e-6


def test_equity_marca_a_mercado():
    ex = PaperExchange(starting_cash=1000.0, fee_rate=0.0, slippage_rate=0.0)
    ex.place_order(Order("ETHUSDT", OrderSide.BUY, OrderType.MARKET, 0.1), ref_price=2000.0)
    # caixa 800, posição 0.1 ETH; a 2500 -> equity 800 + 250 = 1050
    assert abs(ex.equity({"ETHUSDT": 2500.0}) - 1050.0) < 1e-6
