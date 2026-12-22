# Reconstrução — AI Trading Engine V3

> **Como retomar (após /clear ou em nova sessão):** leia este arquivo inteiro. Código em
> `engine/` (Python puro, roda/testa no Linux: `cd engine && python3 -m pytest -q` → **48 testes OK**).
> Branch `reconstrucao/ai-trading-engine-v3`.
>
> **PIVÔ (18/12):** abandonado MT5/forex. Decisão do usuário = **"Trocar p/ cripto (100% nuvem)"** —
> corretora de cripto com **API REST** rodando inteiro num **servidor Linux na nuvem**, SEM Windows e
> SEM a máquina do usuário. "Conta demo" em cripto = **testnet** (API real + dinheiro fake).
>
> **Mercado escolhido (19/12):** **cripto na Binance** — usuário conecta a conta, treina na demo
> (testnet) e depois pode ligar o dinheiro real (com trava).
>
> **Pronto e testado (53 testes):** Motor de Risco soberano (AGENTE 06), dados+indicadores sem
> look-ahead (FASE 4), estratégias de referência (AGENTE 03), Opportunity Scanner (AGENTE 02),
> **camada de execução** (interface `Exchange` + `PaperExchange` offline + cliente `BinanceSpot`
> testnet), **backtest realista** (taxa+slippage, pior caso, sem look-ahead), **universo cripto**
> (20 pares USDT), e o **robô/loop 24h** (`ai_engine/runner` + `engine/run_bot.py`): busca candles →
> scanner → risco → execução, com gestão de stop/alvo, kill switch e disjuntor de perda diária.
> Guia de deploy no VPS em `engine/DEPLOY-VPS.md`.
>
> **Bloqueio real atual (externo):** (1) este contêiner **não alcança** nenhuma fonte de candles de
> cripto (Binance/Coinbase/Kraken → 403), então backtest/operação com dados REAIS só roda no **host de
> deploy**; (2) falta **definir o host Linux 24h** e (3) a **chave de API testnet** (via fluxo seguro,
> nunca colada no chat). O engine já opera ponta a ponta **offline** (provado nos testes).
>
> **NO AR (22/12):** robô rodando 24h no VPS Hostinger (Ubuntu 26.04, Python 3.14) como serviço
> systemd `sala-robo`, na **Binance testnet**, com **saldo virtual US$ 1.000** (`SALA_EQUITY=1000`),
> **memória permanente** (`~/sala-robo-estado.json`, retoma após reiniciar) e conta limpa via `flatten.py`.
> 20 pares (MATIC→POL). Logs: `journalctl -u sala-robo`. Chaves em `/root/sala-robo.env` (não versionado).
>
> **Próximo passo:** observar 3–7 dias na demo, medir desempenho real (trades/acerto/líquido), então
> melhorar estratégias, entrar em ML (AGENTE 04)/Decision (05)/memória auditável e, se quiser, um painel
> web. Dinheiro real só com autorização explícita (trava dupla `SALA_MODE=live` + `SALA_LIVE_OK`).

Branch isolada: `reconstrucao/ai-trading-engine-v3`. O sistema atual (Node/cripto, paper) permanece
intacto em `main` e `claude/happy-carson-uveqsu` — rollback sempre possível.
**Nada neste trabalho movimenta dinheiro real.** Operação real só com autorização humana explícita
(trava dupla no código: `allow_live=True` + `SALA_LIVE_OK="EU_AUTORIZO"`).

## 1. Auditoria do sistema atual (FASE 1) — factual

- **Acerto:** ~29% em ~298 operações. Sistema atual é cripto/Node, long-only, paper na Coinbase.
- **Infra:** o processo do VPS roda desde ~12/12 e **não reinicia** ao receber código novo; sem SSH
  nem token de admin não dá para reiniciar daqui. Isso é relevante para o host (seção 6).
- **Conclusão do pivô:** manter cripto (já era 100% nuvem no sistema antigo), mas reconstruir como
  engine Python V3 com risco soberano, scanner, backtest honesto e execução REST por testnet.

## 2. Divisão de execução (pós-pivô)

- **Núcleo Python** (risco, dados, estratégias, scanner, backtest, execução): roda e é testado no
  **Linux** — aqui e no host de deploy. Sem Windows, sem MT5, sem a máquina do usuário.
- **Execução**: interface neutra `Exchange`. Implementações:
  - `PaperExchange` — simulada, offline, custos reais (taxa+slippage). Roda em qualquer lugar.
  - `BinanceSpot` — API REST, **testnet por padrão**; LIVE só com trava dupla. Roda no host (os
    domínios da Binance são bloqueados neste contêiner de dev).

## 3. Arquitetura (fluxo)

Candles (REST) → Market Intelligence → Opportunity Scanner → Strategy Engine → ML Engine →
Decision Engine → **Risk Engine (soberano)** → Execução (Paper/Testnet/Live) → Memória → Learning →
Backtest/validação → (aprovado?) volta para Strategy; (não) volta para Learning.

## 4. Agentes e estado

| # | Agente | Estado |
|---|--------|--------|
| 01 | Market Intelligence (regime de mercado) | ⏳ |
| 02 | **Opportunity Scanner** (multi-ativo × M5/M15/H1, já passa pelo risco) | ✅ (`engine/ai_engine/scanner`) |
| 03 | **Strategy Engine** (tendência EMA, rompimento Donchian, reversão Bollinger) | ✅ 1ª leva (`engine/ai_engine/strategies`) |
| 04 | Machine Learning (começar simples: logística/XGBoost; RL depois) | ⏳ |
| 05 | Decision Engine (BUY/SELL/HOLD/CLOSE/REDUCE) | ⏳ |
| 06 | **Risk Engine (soberano)** | ✅ (`engine/ai_engine/risk`) |
| 07 | **Execução cripto (REST)** — interface + PaperExchange + BinanceSpot testnet + **robô/loop 24h** | ✅ (`engine/ai_engine/exchange`, `engine/ai_engine/runner`, `engine/run_bot.py`) |
| 08 | Learning (champion/challenger, validação antes de produção) | ⏳ |
| 09 | Supervisor Geral | ⏳ |

Memória permanente auditável, ML, painel e centrais por robô: fases seguintes.

## 5. Fases e andamento

- FASE 1 — Auditoria: ✅
- FASE 2 — Backup/branch isolada: ✅
- FASE 3 — Projetos de referência (rl-trader, FinRL, AI-bot): ⏳ (validar licença/deps)
- FASE 4 — Motor de dados (candles, indicadores sem look-ahead, loader de linhas): ✅
- FASE 5 — Motor de risco soberano: ✅
- FASE 6 — Estratégias de referência: ✅ 1ª leva
- FASE 7 — Agentes de IA (ML, decisão, supervisor): ⏳
- FASE 8 — Execução cripto REST (paper→testnet→live com trava): ✅ paper+testnet prontos; loop ao vivo ⏳
- FASE 9 — Memória permanente: ⏳
- FASE 10 — Backtest realista (taxa+slippage, pior caso, sem look-ahead): ✅ motor pronto e testado;
  **falta rodar com dados reais no host** (candles bloqueados neste contêiner)
- FASES 11-18 — Painel, demo/shadow, avaliação, relatório, (real só com autorização): ⏳

## 6. Bloqueios e o que depende do usuário

1. **Acesso ao VPS Linux** (`salaaovivo.duckdns.org`): o usuário tem SSH/console? Com acesso, eu passo
   o passo a passo (`engine/DEPLOY-VPS.md`) para instalar e subir o robô como serviço systemd. Sem
   acesso, recuperar o acesso ou subir um VPS Linux novo (barato). Eu **não** provisiono/pago servidor.
2. **Conta Binance Spot Testnet** (grátis, dinheiro fake): o usuário cria em testnet.binance.vision e
   gera API key/secret de testnet. As chaves vão como variáveis de ambiente no VPS — **nunca no chat**.
3. **Dados de candle no host:** no VPS a Binance é alcançável, então backtest com dados reais e o loop
   ao vivo funcionam. Neste contêiner de dev, não (Binance bloqueada).

## 7. Próximo passo imediato

Assim que o host e a testnet existirem: (1) rodar o **backtest realista com dados reais** dos 20 pares
× M5/M15/H1 para medir expectativa líquida de verdade; (2) ligar o **loop paper→testnet** (shadow) sem
dinheiro real; (3) só depois, com autorização explícita, considerar live. Enquanto isso, seguir com ML
(AGENTE 04), Decision Engine (05) e memória permanente — tudo testável offline aqui.
