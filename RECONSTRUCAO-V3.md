# Reconstrução — AI Trading Engine V3

> **Como retomar (após /clear ou em nova sessão):** leia este arquivo inteiro. Código em
> `engine/` (Python, roda/testa no Linux: `cd engine && python3 -m pytest -q`). Branch
> `reconstrucao/ai-trading-engine-v3`. **Pronto:** Motor de Risco (AGENTE 06), dados+indicadores
> (FASE 4), estratégias de referência (AGENTE 03) e Opportunity Scanner (AGENTE 02) — 31 testes OK.
> **Decisões do usuário:** reconstruir em MT5/Python; tem conta demo; universo = 20 ativos × M5/M15/H1;
> conta demo US$ 1.000, risco 1%. **Próximo passo:** escrever a ponte MT5 (lado Windows) para ler o
> histórico real dos 20 ativos e depois executar na demo. **Aguardando do usuário:** nome da
> corretora/servidor MT5 (ex.: "XM-Demo") e os nomes dos símbolos no broker.
> **Pendências paralelas:** (1) VPS do sistema atual não reinicia desde ~12/12 — precisa de
> `sudo systemctl restart sala-dos-robos` na VPS; (2) tarefa diária de acompanhamento do acerto
> segue rodando sozinha.

Branch isolada: `reconstrucao/ai-trading-engine-v3`. O sistema atual (Node/cripto, paper)
permanece intacto em `main` e `claude/happy-carson-uveqsu` — rollback sempre possível.
**Nada neste trabalho movimenta dinheiro real.** Operação real só com autorização humana explícita.

## 1. Auditoria do sistema atual (FASE 1) — factual, desta sessão

- **Acerto:** ~29,4% em ~298 operações (objetivo configurado = acerto).
- **Pouquíssimas operações reais:** só 2 robôs escalados; sistema é **long-only** (só compra) num
  mercado em queda, com filtro de tendência — os gatilhos quase nunca disparam.
- **Famílias novas** (Vegas/Supertrend) já foram adotadas pelo estudo genético; liquidez ainda não.
- **Achado crítico de infraestrutura:** o processo do VPS roda desde ~12/12 e **não reinicia** ao
  recerber código novo (confirmado por `/api/central/sistema → desde`). Correções recentes de
  `.mjs` (confluência, escalação) estão no disco do VPS mas **não estão em execução**. Sem SSH nem
  token de admin, não é possível reiniciar daqui.
- **Conclusão:** o sistema atual é cripto/Node; o alvo V3 é MT5/Python (forex/CFD, compra e venda).
  É reconstrução, não refatoração. Decisão do usuário (17/12): **reconstruir em MT5/Python**, com
  **conta demo** disponível.

## 2. Divisão de execução (importante)

- **Núcleo Python** (risco, dados, estratégias, backtest, ML, memória, agentes): roda e é testado
  no **Linux** (aqui). O bloqueio do VPS Linux **não** afeta este trilho.
- **Execução MT5**: a lib `MetaTrader5` só existe para **Windows**. Roda na **máquina Windows do
  usuário com o terminal MT5 + conta demo**. O núcleo entrega ordens já aprovadas; a ponte executa.

## 3. Arquitetura (fluxo aprovado)

Dados MT5 → Market Intelligence → Opportunity Scanner → Strategy Engine → ML Engine →
Decision Engine → **Risk Engine (soberano)** → MT5 Execution → Memória → Learning →
Backtest/validação → (aprovado?) volta para Strategy; (não) volta para Learning.

## 4. Agentes e estado

| # | Agente | Estado |
|---|--------|--------|
| 01 | Market Intelligence (regime de mercado) | ⏳ |
| 02 | **Opportunity Scanner** (multi-ativo × M5/M15/H1, já passa pelo risco) | ✅ pronto e testado (`engine/ai_engine/scanner`) |
| 03 | **Strategy Engine** (tendência EMA, rompimento Donchian, reversão Bollinger) | ✅ 1ª leva pronta e testada (`engine/ai_engine/strategies`) |
| 04 | Machine Learning (começar simples: logística/XGBoost; RL depois) | ⏳ |
| 05 | Decision Engine (BUY/SELL/HOLD/CLOSE/REDUCE) | ⏳ |
| 06 | **Risk Engine (soberano)** | ✅ **pronto e testado** (`engine/ai_engine/risk`, 20 testes) |
| 07 | MT5 Execution (ponte Python↔MT5, só Windows) | ⏳ |
| 08 | Learning (champion/challenger, validação antes de produção) | ⏳ |
| 09 | Supervisor Geral | ⏳ |

Memória permanente auditável, backtest realista (spread/slippage/swap/comissão/latência,
walk-forward, Monte Carlo), painel e centrais por robô: fases seguintes.

## 5. Fases (do documento V3) e andamento

- FASE 1 — Auditoria: ✅ (acima)
- FASE 2 — Backup/branch isolada: ✅ (`reconstrucao/ai-trading-engine-v3`)
- FASE 3 — Projetos de referência (rl-trader, FinRL, AI-bot): ⏳ (validar disponibilidade e licença)
- FASE 4 — Motor de dados (candles, indicadores sem look-ahead, loader CSV MT5): ✅
- FASE 5 — Motor de risco: ✅
- FASE 6 — Estratégias de referência (tendência/rompimento/reversão): ✅ 1ª leva
- FASE 7 — Agentes de IA: ⏳
- FASE 8 — Integração MT5 (lado Windows): ⏳
- FASE 9 — Memória permanente: ⏳
- FASE 10 — Backtest/robustez: ⏳
- FASES 11-18 — Painel, integração, demo/shadow, avaliação, relatório, (real só com autorização): ⏳

## 6. Bloqueios e o que depende do usuário

- **VPS Linux não reinicia** (não afeta o trilho MT5, mas segue pendente p/ o sistema atual).
- **MT5 (Windows + conta demo):** disponível pelo usuário. Para a FASE 8, vamos precisar:
  exportar dados históricos do(s) ativo(s) escolhido(s) (ou rodar a ponte de dados na máquina
  Windows), e definir ativos autorizados, horários e tamanho de conta demo.
- **Projetos de referência:** alguns podem estar indisponíveis/incompletos; cada uso será
  registrado com commit/versão, e substituições documentadas.

## 7. Próximo passo imediato

FASE 10 — **backtest realista** (spread, slippage, swap, comissão, latência, walk-forward,
Monte Carlo) para medir expectativa líquida de verdade das estratégias antes de operar.
Em paralelo, a **ponte MT5** (lado Windows) para ler o histórico real dos 20 ativos e, depois,
executar na conta demo. Universo e timeframes já definidos: 20 ativos × M5/M15/H1, conta US$ 1.000.
