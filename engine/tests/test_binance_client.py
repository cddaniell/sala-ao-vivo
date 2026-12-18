"""Testes da lógica pura do cliente Binance (sem rede).

A assinatura é validada contra o vetor oficial da documentação da Binance.
Não há chamada de rede: os domínios da Binance ficam no host de deploy, não aqui.
"""
import os

import pytest

from ai_engine.exchange import assinar, INTERVALOS, BinanceSpot, BinanceError
from ai_engine.exchange.base import Mode


def test_assinatura_vetor_oficial_binance():
    secret = "NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j"
    query = ("symbol=LTCBTC&side=BUY&type=LIMIT&timeInForce=GTC&quantity=1"
             "&price=0.1&recvWindow=5000&timestamp=1499827319559")
    assert assinar(query, secret) == (
        "c8db56825ae71d6d79447849e617115f4a920fa2acdcab2b053c4b2838bd6b71")


def test_intervalos_cobrem_timeframes_do_engine():
    for tf in ("M5", "M15", "H1"):
        assert tf in INTERVALOS


def test_testnet_usa_base_de_testnet():
    ex = BinanceSpot(mode=Mode.TESTNET)
    assert "testnet" in ex.base
    assert ex.mode == Mode.TESTNET


def test_live_bloqueado_sem_autorizacao(monkeypatch):
    monkeypatch.delenv("SALA_LIVE_OK", raising=False)
    with pytest.raises(BinanceError):
        BinanceSpot(mode=Mode.LIVE, allow_live=True)


def test_paper_nao_usa_cliente_binance():
    with pytest.raises(BinanceError):
        BinanceSpot(mode=Mode.PAPER)
