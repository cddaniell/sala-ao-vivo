"""Universo de cripto (spot, pares contra USDT).

Pivô para 100% nuvem: cripto roda via API REST num servidor Linux, sem Windows
e sem a máquina do usuário.

Sizing em cripto spot é uniforme e simples:
- 1 "lote" = 1 unidade do ativo base (ex.: 1 BTC);
- point = 1.0 (1 unidade de preço = US$ 1 de variação por moeda);
- value_per_point_per_lot = 1.0 (US$ 1 de variação por 1 moeda = US$ 1).
Assim o Risk Engine dimensiona direto: qtd = risco$ / distância_do_stop$.

min_lot / lot_step aqui são padrões conservadores. No modo testnet/live o cliente
REST da corretora sobrescreve com o filtro real (LOT_SIZE / minQty / stepSize /
minNotional) de cada par — não inventamos esses limites.

Os 20 pares são os de maior liquidez/volume geral; nomes no padrão Binance (…USDT).
"""
from __future__ import annotations

from .universe import SymbolSpec, TIMEFRAMES  # reusa a mesma dataclass e timeframes

QUOTE_ASSET = "USDT"


def _crypto(symbol: str, lot_step: float, min_lot: float, max_spread_points: float) -> SymbolSpec:
    # point e value_per_point_per_lot uniformes para spot (ver docstring)
    return SymbolSpec(
        symbol=symbol,
        point=1.0,
        value_per_point_per_lot=1.0,
        group="CRYPTO",
        min_lot=min_lot,
        lot_step=lot_step,
        max_spread_points=max_spread_points,
    )


# step/min aproximados por faixa de preço (serão corrigidos pela corretora ao vivo).
# max_spread_points aqui é em US$ (point=1.0): teto de spread tolerado por par.
SYMBOL_SPECS: dict[str, SymbolSpec] = {s.symbol: s for s in [
    _crypto("BTCUSDT", 0.00001, 0.00001, 50.0),
    _crypto("ETHUSDT", 0.0001, 0.0001, 5.0),
    _crypto("BNBUSDT", 0.001, 0.001, 2.0),
    _crypto("SOLUSDT", 0.001, 0.001, 0.5),
    _crypto("XRPUSDT", 0.1, 0.1, 0.01),
    _crypto("ADAUSDT", 0.1, 0.1, 0.01),
    _crypto("DOGEUSDT", 1.0, 1.0, 0.005),
    _crypto("AVAXUSDT", 0.01, 0.01, 0.1),
    _crypto("LINKUSDT", 0.01, 0.01, 0.1),
    _crypto("DOTUSDT", 0.01, 0.01, 0.05),
    _crypto("TRXUSDT", 1.0, 1.0, 0.002),
    _crypto("POLUSDT", 0.1, 0.1, 0.005),   # sucessor do MATIC (Polygon)
    _crypto("LTCUSDT", 0.001, 0.001, 0.5),
    _crypto("ATOMUSDT", 0.01, 0.01, 0.05),
    _crypto("UNIUSDT", 0.01, 0.01, 0.05),
    _crypto("ETCUSDT", 0.01, 0.01, 0.1),
    _crypto("XLMUSDT", 1.0, 1.0, 0.002),
    _crypto("NEARUSDT", 0.1, 0.1, 0.02),
    _crypto("APTUSDT", 0.01, 0.01, 0.05),
    _crypto("ARBUSDT", 0.1, 0.1, 0.01),
]}

SYMBOLS = list(SYMBOL_SPECS.keys())
assert len(SYMBOLS) == 20, f"esperados 20 pares cripto, há {len(SYMBOLS)}"

__all__ = ["SYMBOL_SPECS", "SYMBOLS", "TIMEFRAMES", "QUOTE_ASSET", "SymbolSpec"]
