# AI Trading Engine V3 — núcleo em Python

Reconstrução do **Sala ao Vivo** para operar no **MetaTrader 5** (forex/CFD, compra e venda),
conforme o documento V3. Convive, nesta fase, com o sistema atual (Node/cripto) no mesmo
repositório, na branch `reconstrucao/ai-trading-engine-v3`. **Nada aqui movimenta dinheiro real.**

## Onde cada coisa roda

- **Núcleo em Python (este diretório):** risco, estratégias, backtest, ML, memória, agentes.
  Roda e é testado em **Linux** (inclusive aqui). Sem dependência de MT5.
- **Execução MT5 (`ai_engine/mt5/`, em construção):** usa a lib `MetaTrader5`, que só existe
  para **Windows**. Roda na **sua máquina/VPS Windows com o terminal MT5 aberto** e uma
  **conta demo**. O núcleo manda ordens já aprovadas pelo Motor de Risco; a ponte MT5 executa.

## Estado atual (ver `../RECONSTRUCAO-V3.md`)

| Componente | Estado |
|---|---|
| AGENTE 06 — Motor de Risco soberano | ✅ pronto e testado (`ai_engine/risk`) |
| Dados, estratégias, backtest, ML, memória, agentes, MT5, painel | ⏳ próximas fases |

## Rodar os testes (Linux)

```bash
cd engine
python3 -m pip install -r requirements-dev.txt
python3 -m pytest -q
```

## Motor de Risco — princípios inegociáveis

- Tem **autoridade superior**: nenhuma ordem vai ao MT5 sem veredito aprovado.
- **Proíbe martingale** e aumento de lote para recuperar prejuízo.
- **Nunca bloqueia a saída** de uma posição (fechar é sempre permitido).
- Bloqueia entrada com **dados desatualizados**.
- Dimensiona a posição pelo **risco por operação**; não aumenta para "recuperar".
- Limites: perda por operação, diária, semanal, drawdown, exposição, margem, alavancagem,
  posições simultâneas, ativos correlacionados, spread anormal, circuit breaker, kill switch.

Exemplo mínimo:

```python
from ai_engine.risk import RiskEngine, RiskLimits, AccountState, OrderRequest, Side

motor = RiskEngine(RiskLimits(max_loss_per_trade_pct=1.0))
conta = AccountState(balance=10_000, equity=10_000, peak_equity=10_000)
ordem = OrderRequest(symbol="EURUSD", side=Side.BUY, volume=0.5, price=1.10,
                     stop_loss=1.098, take_profit=1.104,
                     value_per_point_per_lot=10.0, point=0.0001)
v = motor.evaluate(ordem, conta)
print(v.approved, v.reasons, v.adjusted_volume)
```
