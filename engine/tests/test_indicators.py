from ai_engine.data import indicators as ind


def test_sma_basico():
    v = [1, 2, 3, 4, 5]
    out = ind.sma(v, 3)
    assert out[:2] == [None, None]
    assert out[2] == 2.0 and out[3] == 3.0 and out[4] == 4.0


def test_ema_converge_e_sem_lookahead():
    v = [10.0] * 10
    out = ind.ema(v, 4)
    assert out[2] is None and out[3] == 10.0
    assert out[-1] == 10.0  # série constante -> EMA constante


def test_rsi_limites():
    subindo = list(range(1, 30))
    r = ind.rsi([float(x) for x in subindo], 14)
    assert r[14] is not None and 99.0 <= r[-1] <= 100.0  # só sobe -> RSI ~100


def test_atr_positivo():
    n = 30
    highs = [100 + i + 1 for i in range(n)]
    lows = [100 + i - 1 for i in range(n)]
    closes = [100 + i for i in range(n)]
    a = ind.atr(highs, lows, closes, 14)
    assert a[14] is not None and a[-1] > 0


def test_donchian_nao_inclui_barra_atual():
    highs = [1, 2, 3, 10, 4]
    dh = ind.donchian_high(highs, 3)
    # na barra 3 (valor 10), a máxima das 3 anteriores é max(1,2,3)=3
    assert dh[3] == 3
