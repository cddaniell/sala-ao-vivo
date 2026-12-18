"""Testes do motor de backtest com dados determinísticos."""
from typing import Optional

from ai_engine.data.candle import Series, Candle
from ai_engine.strategies.base import Strategy, Signal
from ai_engine.risk.engine import RiskEngine, RiskLimits, Side
from ai_engine.scanner.universe import SymbolSpec
from ai_engine.backtest import run_backtest, BacktestConfig


SPEC = SymbolSpec("TESTUSDT", point=1.0, value_per_point_per_lot=1.0, group="CRYPTO",
                  min_lot=0.001, lot_step=0.001, max_spread_points=1000.0)


class _SinalUnico(Strategy):
    """Dispara UM sinal de compra na barra i == gatilho (entry=100, stop=98, alvo=104)."""
    name = "sinal_unico"

    def __init__(self, gatilho: int, side: Side = Side.BUY):
        self.gatilho = gatilho
        self.side = side

    def generate(self, s: Series) -> Optional[Signal]:
        if len(s) != self.gatilho + 1:
            return None
        return Signal(symbol=s.symbol, timeframe=s.timeframe, strategy=self.name,
                      side=self.side, entry=100.0, stop=98.0, take_profit=104.0, confidence=0.6)


def _serie(barras: list[tuple[float, float, float, float]]) -> Series:
    cs = [Candle(time=float(i), open=o, high=h, low=lo, close=c)
          for i, (o, h, lo, c) in enumerate(barras)]
    return Series("TESTUSDT", "M5", cs)


def _risk() -> RiskEngine:
    return RiskEngine(RiskLimits(max_loss_per_trade_pct=1.0, min_reward_risk=1.5,
                                 require_stop_loss=True))


def test_trade_vencedor_com_taxa_reduz_lucro():
    # 6 barras flat a 100 (aquecimento), depois barra que toca o alvo 104
    barras = [(100, 100, 100, 100)] * 6 + [(100, 105, 99, 103), (103, 103, 103, 103)]
    serie = _serie(barras)
    res = run_backtest(serie, _SinalUnico(gatilho=5), _risk(), SPEC,
                       starting_equity=1000.0, config=BacktestConfig(warmup=5),
                       fee_rate=0.001, slippage_rate=0.0)
    assert res.n_trades == 1
    t = res.trades[0]
    assert t.exit_reason == "alvo"
    assert t.exit_price == 104.0
    assert t.win
    assert t.fees > 0                    # taxa aplicada (custo não escondido)
    assert res.final_equity > 1000.0
    # lucro bruto seria (104-100)*qty; taxa reduz o líquido
    assert t.pnl < (104.0 - 100.0) * t.quantity


def test_pior_caso_stop_antes_do_alvo():
    # barra toca stop (97<=98) E alvo (105>=104): assume STOP primeiro
    barras = [(100, 100, 100, 100)] * 6 + [(100, 105, 97, 100), (100, 100, 100, 100)]
    serie = _serie(barras)
    res = run_backtest(serie, _SinalUnico(gatilho=5), _risk(), SPEC,
                       starting_equity=1000.0, config=BacktestConfig(warmup=5),
                       fee_rate=0.0, slippage_rate=0.0)
    assert res.n_trades == 1
    assert res.trades[0].exit_reason == "stop"
    assert res.trades[0].exit_price == 98.0
    assert not res.trades[0].win


def test_short_ignorado_no_spot():
    barras = [(100, 100, 100, 100)] * 6 + [(100, 105, 99, 103), (103, 103, 103, 103)]
    serie = _serie(barras)
    res = run_backtest(serie, _SinalUnico(gatilho=5, side=Side.SELL), _risk(), SPEC,
                       starting_equity=1000.0, config=BacktestConfig(warmup=5))
    assert res.n_trades == 0
    assert res.shorts_ignored >= 1
    assert res.final_equity == 1000.0


def test_profit_factor_indefinido_sem_perdas():
    barras = [(100, 100, 100, 100)] * 6 + [(100, 105, 99, 103), (103, 103, 103, 103)]
    serie = _serie(barras)
    res = run_backtest(serie, _SinalUnico(gatilho=5), _risk(), SPEC,
                       starting_equity=1000.0, config=BacktestConfig(warmup=5),
                       fee_rate=0.0, slippage_rate=0.0)
    assert res.gross_loss == 0.0
    assert res.profit_factor is None     # não finge fator infinito


def test_universo_crypto_tem_20_pares():
    from ai_engine.scanner.universe_crypto import SYMBOLS, QUOTE_ASSET
    assert len(SYMBOLS) == 20
    assert all(s.endswith(QUOTE_ASSET) for s in SYMBOLS)
