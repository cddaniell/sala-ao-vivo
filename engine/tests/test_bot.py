"""Testes do TradingBot: abre no sinal, fecha no alvo, kill switch só trava entradas."""
from typing import Optional

from ai_engine.data.candle import Series, Candle
from ai_engine.strategies.base import Strategy, Signal
from ai_engine.risk.engine import RiskEngine, RiskLimits, Side
from ai_engine.scanner.scanner import OpportunityScanner
from ai_engine.scanner.universe import SymbolSpec
from ai_engine.exchange.paper import PaperExchange
from ai_engine.runner.bot import TradingBot


SPEC = SymbolSpec("TESTUSDT", point=1.0, value_per_point_per_lot=1.0, group="CRYPTO",
                  min_lot=0.001, lot_step=0.001, max_spread_points=1000.0)
SPECS = {"TESTUSDT": SPEC}


class _CompraEm100(Strategy):
    """Dispara BUY quando o último fechamento é exatamente 100 (entry=100/stop=98/alvo=104)."""
    name = "compra_em_100"

    def generate(self, s: Series) -> Optional[Signal]:
        if abs(s.last.close - 100.0) > 1e-9:
            return None
        return Signal(symbol=s.symbol, timeframe=s.timeframe, strategy=self.name,
                      side=Side.BUY, entry=100.0, stop=98.0, take_profit=104.0, confidence=0.6)


class _Feed:
    """Feed de teste: série plana no preço atual, com a última barra no 'agora'."""
    def __init__(self):
        self.close = 100.0
        self.now = 1_000_000.0   # epoch do tick (última barra carimbada aqui)

    def series(self, symbol: str, timeframe: str, limit: int = 300) -> Series:
        # 30 barras de 300s terminando exatamente em self.now (dados "frescos")
        cs = [Candle(time=self.now - (29 - i) * 300, open=self.close, high=self.close,
                     low=self.close, close=self.close) for i in range(30)]
        return Series(symbol, timeframe, cs)


def _bot(kill=False):
    feed = _Feed()
    risk = RiskEngine(RiskLimits(max_loss_per_trade_pct=1.0, min_reward_risk=1.5))
    scanner = OpportunityScanner(risk, strategies=[_CompraEm100()], specs=SPECS)
    bot = TradingBot(PaperExchange(starting_cash=1000.0, fee_rate=0.0, slippage_rate=0.0),
                     feed, risk, scanner, SPECS, symbols=["TESTUSDT"], timeframes=["M5"],
                     starting_equity=1000.0, kill_switch=kill)
    return bot, feed


def test_abre_no_sinal_e_fecha_no_alvo():
    bot, feed = _bot()
    r1 = bot.tick(now=feed.now)
    assert "TESTUSDT:compra_em_100" in r1.opened
    assert "TESTUSDT" in bot.managed
    # preço sobe e toca o alvo 104 -> fecha com lucro
    feed.close = 104.0
    feed.now += 300
    r2 = bot.tick(now=feed.now)
    assert any(c.startswith("TESTUSDT:alvo") for c in r2.closed)
    assert "TESTUSDT" not in bot.managed
    assert bot.realized_today > 0


def test_fecha_no_stop_com_prejuizo():
    bot, feed = _bot()
    bot.tick(now=feed.now)
    feed.close = 97.0
    feed.now += 300   # abaixo do stop 98
    r2 = bot.tick(now=feed.now)
    assert any(c.startswith("TESTUSDT:stop") for c in r2.closed)
    assert bot.realized_today < 0


def test_kill_switch_bloqueia_entrada():
    bot, feed = _bot(kill=True)
    r = bot.tick(now=feed.now)
    assert r.halted
    assert r.opened == []
    assert "TESTUSDT" not in bot.managed


def test_kill_switch_nao_bloqueia_saida():
    bot, feed = _bot()
    bot.tick(now=feed.now)              # abre normalmente
    assert "TESTUSDT" in bot.managed
    bot.kill_switch = True            # liga o kill switch DEPOIS de aberto
    feed.close = 104.0
    feed.now += 300
    r = bot.tick(now=feed.now)
    assert any(c.startswith("TESTUSDT:alvo") for c in r.closed)  # saída ainda acontece
    assert "TESTUSDT" not in bot.managed


def test_saldo_virtual_dimensiona_por_1000():
    feed = _Feed()
    risk = RiskEngine(RiskLimits(max_loss_per_trade_pct=1.0, min_reward_risk=1.5))
    scanner = OpportunityScanner(risk, strategies=[_CompraEm100()], specs=SPECS)
    # corretora com MUITO caixa, mas saldo virtual de US$ 1.000
    bot = TradingBot(PaperExchange(starting_cash=1_000_000.0, fee_rate=0.0, slippage_rate=0.0),
                     feed, risk, scanner, SPECS, symbols=["TESTUSDT"], timeframes=["M5"],
                     virtual_start=1000.0)
    r = bot.tick(now=feed.now)
    assert "TESTUSDT" in bot.managed
    # risco 1% de 1000 = 10; distância do stop = 2 (100->98); qty ~ 10/2 = 5
    assert abs(bot.managed["TESTUSDT"].qty - 5.0) < 0.01
    # equity reportado segue o saldo virtual, não o caixa real da corretora
    assert abs(r.equity - 1000.0) < 1e-6


def test_memoria_permanente_retoma_posicao(tmp_path):
    estado = str(tmp_path / "estado.json")
    # 1º robô: abre posição e salva estado
    feed = _Feed()
    risk = RiskEngine(RiskLimits(max_loss_per_trade_pct=1.0, min_reward_risk=1.5))
    scanner = OpportunityScanner(risk, strategies=[_CompraEm100()], specs=SPECS)
    bot = TradingBot(PaperExchange(starting_cash=1000.0, fee_rate=0.0, slippage_rate=0.0),
                     feed, risk, scanner, SPECS, symbols=["TESTUSDT"], timeframes=["M5"],
                     virtual_start=1000.0, state_path=estado)
    bot.tick(now=feed.now)
    assert "TESTUSDT" in bot.managed
    qty = bot.managed["TESTUSDT"].qty

    # 2º robô (como se tivesse reiniciado): carrega o MESMO estado
    bot2 = TradingBot(PaperExchange(starting_cash=1000.0, fee_rate=0.0, slippage_rate=0.0),
                      _Feed(), risk, scanner, SPECS, symbols=["TESTUSDT"], timeframes=["M5"],
                      virtual_start=1000.0, state_path=estado)
    assert "TESTUSDT" in bot2.managed                       # retomou a posição
    assert abs(bot2.managed["TESTUSDT"].qty - qty) < 1e-9
    assert bot2.managed["TESTUSDT"].stop == 98.0            # com stop/alvo preservados
    assert bot2.managed["TESTUSDT"].tp == 104.0


def test_dados_do_dashboard(tmp_path):
    """Fechar um trade alimenta histórico/agregados e o painel lê tudo (dados reais)."""
    estado = str(tmp_path / "estado.json")
    feed = _Feed()
    risk = RiskEngine(RiskLimits(max_loss_per_trade_pct=1.0, min_reward_risk=1.5))
    scanner = OpportunityScanner(risk, strategies=[_CompraEm100()], specs=SPECS)
    bot = TradingBot(PaperExchange(starting_cash=1000.0, fee_rate=0.0, slippage_rate=0.0),
                     feed, risk, scanner, SPECS, symbols=["TESTUSDT"], timeframes=["M5"],
                     virtual_start=1000.0, state_path=estado)
    bot.tick(now=feed.now)                 # abre (entrada contada)
    assert bot.opened_count == 1
    feed.close = 104.0; feed.now += 300
    bot.tick(now=feed.now)                 # fecha no alvo (lucro)
    assert len(bot.history) == 1
    h = bot.history[0]
    assert h["symbol"] == "TESTUSDT" and h["motivo"] == "alvo" and h["net"] > 0
    assert bot.by_strategy["compra_em_100"]["trades"] == 1
    assert bot.by_strategy["compra_em_100"]["wins"] == 1
    assert bot.by_symbol["TESTUSDT"]["net"] > 0
    assert len(bot.equity_hist) >= 1

    # o painel lê o estado salvo e calcula as métricas
    from ai_engine.runner.panel import _ler_estado
    d = _ler_estado(estado, 1000.0)
    assert d["trades"] == 1 and d["wins"] == 1 and d["acerto_pct"] == 100.0
    assert d["entradas"] == 1 and d["max_open"] == risk.limits.max_open_positions
    assert len(d["history"]) == 1 and "compra_em_100" in d["by_strategy"]
    import json
    json.dumps(d)                          # /data serializa


def test_uma_posicao_por_simbolo():
    bot, feed = _bot()
    bot.tick(now=feed.now)
    qtd_antes = len(bot.managed)
    feed.now += 300
    bot.tick(now=feed.now)             # mesmo preço 100: não abre segunda no mesmo símbolo
    assert len(bot.managed) == qtd_antes == 1
