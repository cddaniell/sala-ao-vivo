"""Universo de ativos e specs de contrato.

IMPORTANTE: os valores de `point` e `value_per_point_per_lot` abaixo são PADRÕES
típicos e variam por corretora. No modo ao vivo, a ponte MT5 (`ai_engine/mt5`)
sobrescreve cada um com o `symbol_info` real do broker (contract size, tick value,
tick size). Use estes padrões só para backtest/estimativa e confirme no seu MT5.

20 ativos líquidos e populares (forex majors/minors, metais, índices, energia, cripto).
Os nomes podem diferir por corretora (ex.: US100 vs NAS100, XAUUSD vs GOLD).
"""
from __future__ import annotations

from dataclasses import dataclass

TIMEFRAMES = ["M5", "M15", "H1"]


@dataclass
class SymbolSpec:
    symbol: str
    point: float                 # tamanho de 1 ponto no preço
    value_per_point_per_lot: float  # dinheiro por 1 ponto por 1.0 lote (confirmar no broker)
    group: str                   # grupo de correlação (para o limite por grupo)
    min_lot: float = 0.01
    lot_step: float = 0.01
    max_spread_points: float = 30.0


# padrões típicos — AJUSTAR ao broker (a ponte MT5 corrige em tempo real)
SYMBOL_SPECS: dict[str, SymbolSpec] = {s.symbol: s for s in [
    # Forex majors
    SymbolSpec("EURUSD", 0.0001, 10.0, "USD"),
    SymbolSpec("GBPUSD", 0.0001, 10.0, "USD"),
    SymbolSpec("USDJPY", 0.01, 9.0, "USD", max_spread_points=40),
    SymbolSpec("USDCHF", 0.0001, 11.0, "USD"),
    SymbolSpec("USDCAD", 0.0001, 7.5, "USD"),
    SymbolSpec("AUDUSD", 0.0001, 10.0, "AUD"),
    SymbolSpec("NZDUSD", 0.0001, 10.0, "AUD"),
    # Forex minors/crosses
    SymbolSpec("EURGBP", 0.0001, 12.5, "EUR"),
    SymbolSpec("EURJPY", 0.01, 9.0, "EUR", max_spread_points=40),
    SymbolSpec("GBPJPY", 0.01, 9.0, "GBP", max_spread_points=60),
    SymbolSpec("AUDJPY", 0.01, 9.0, "AUD", max_spread_points=50),
    # Metais
    SymbolSpec("XAUUSD", 0.01, 1.0, "METAL", max_spread_points=50),   # ouro: 1 lote=100oz
    SymbolSpec("XAGUSD", 0.001, 5.0, "METAL", max_spread_points=80),  # prata
    # Índices (CFD) — tamanho de contrato varia MUITO por broker
    SymbolSpec("US30", 1.0, 1.0, "INDEX", max_spread_points=60),
    SymbolSpec("US100", 1.0, 1.0, "INDEX", max_spread_points=60),
    SymbolSpec("US500", 0.1, 1.0, "INDEX", max_spread_points=40),
    SymbolSpec("GER40", 1.0, 1.0, "INDEX", max_spread_points=60),
    SymbolSpec("UK100", 1.0, 1.0, "INDEX", max_spread_points=60),
    # Energia
    SymbolSpec("USOIL", 0.01, 10.0, "ENERGY", max_spread_points=50),  # WTI: 1 lote=1000 barris
    # Cripto (normalmente pesado demais para conta de US$ 1.000 no lote mínimo)
    SymbolSpec("BTCUSD", 1.0, 1.0, "CRYPTO", max_spread_points=3000),
]}

SYMBOLS = list(SYMBOL_SPECS.keys())
assert len(SYMBOLS) == 20, f"esperados 20 ativos, há {len(SYMBOLS)}"
