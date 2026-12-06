# Auditoria técnica e plano: Central Ultra Max

Este documento separa o que **funciona de verdade**, o que é **parcial**, o que é **só visual** e o que **ainda não existe**.
Data da auditoria: dezembro de 2026.

## 1. Diagnóstico do sistema anterior (antes desta atualização)

### Como funcionava

| Parte | Como era | Situação |
|---|---|---|
| Preços | Coinbase por WebSocket, Binance como reserva; ouro via PAXG. Velas de 1 min guardadas (6.000 por ativo). | **Real** (dados de mercado verdadeiros) |
| Operações | 27 robôs avaliam o mercado a cada 2 s. Só **compra** à vista (não há venda a descoberto nem alavancagem). Taxa de 0,1% por lado. | **Simulação** (paper trading): nenhuma ordem vai para corretora |
| Lucro e prejuízo | `vender()` calculava o resultado com a taxa nas duas pontas. O cálculo estava correto. | Correto, mas **sem slippage** |
| Estratégias | 8 famílias da literatura (tendência, reversão, MACD, RSI, Bollinger, Donchian, momentum, Keltner), com stop, alvo e stop móvel. | **Implementado** |
| Aprendizado | Algoritmo genético com walk-forward (3 trechos) a cada 15 min; regressão logística (meta-labeling) por robô, atualizada a cada operação; sorteio de Thompson entre famílias. | **Implementado e real**, mas a "chance" do cérebro **não era calibrada** e aparecia como se fosse probabilidade |
| Centro de Pesquisa | 8 pesquisadores testam hipóteses com walk-forward; as aprovadas viram candidatas no estudo. | **Implementado** |
| "Aprender com o erro" | A lição era um texto montado com os 2 maiores pesos negativos do cérebro. | **Parcial**: sem classificação do tipo de erro e sem checar se o padrão se repete |
| Histórico | `r.historico` guardava só as **últimas 60 operações por robô**, dentro do `estado.json`. O diário guardava 300 linhas. | **Insuficiente**: o histórico se perdia, sem prontuário e sem auditoria |
| Gestão de risco | Só o stop e o tamanho do genoma de cada robô, que **o próprio robô alterava** no estudo. | **Não existia** motor de risco independente |
| Controles | Nenhum: o site era só leitura. | **Não existia** |
| Salas e laboratórios | O 3D mostrava as salas; os números por sala eram só o "resultado de hoje". | Visual + parcial |
| Persistência | Um único `estado.json` regravado a cada 30 s. Uma queda podia perder até 30 s de operações. | Frágil |
| Modos | `SIMULAR=1` usava o **mesmo arquivo** que o modo com preços reais. | **Misturava** saldos de simulação e paper |
| Segurança | Sem rotas de escrita, então sem risco de alteração externa. Sem HTTPS. | OK para leitura |

### Problemas encontrados

1. **Histórico perdido**: só 60 operações por robô; não dava para reconstruir o que aconteceu.
2. **Robôs controlavam o próprio risco**: o estudo podia aumentar o tamanho e o stop dentro do estilo, sem nenhum limite global.
3. **A pontuação do cérebro aparecia como "chance de acerto"** sem nenhuma calibração.
4. **Sem slippage**: o resultado simulado era otimista.
5. **`operacoes` contava em dobro**: era incrementado na compra e na venda. Mantido por compatibilidade; os painéis novos usam o livro.
6. **Simulação e paper no mesmo arquivo.**
7. **Saída por troca de mercado** registrada como "sinal de saída".
8. **Informação apresentada como fato**: a meta de 90% de acerto é um objetivo, e o site já dizia isso. Movimento das pessoas no 3D, conversas e balões são **ilustração** da atividade real (o texto vem do estado real, mas a animação é visual).

## 2. Arquitetura adotada

Mantive um único processo Node sem dependências: os agentes não fazem I/O pesado, e um processo evita problemas de concorrência e sincronização de posições. Filas e serviços separados por agente seriam complexidade sem ganho nesta escala.

```
preços (Coinbase/Binance) ──> velas ──> decidir() a cada 2 s
                                         │  regra da estratégia → sinal
                                         │  cérebro → pontuação (não é probabilidade)
                                         │  regime de mercado (regime.mjs)
                                         │  filtro de regime aprendido (analise.mjs)
                                         ▼
                                motor de risco (risco.mjs)  ← limites só mudam pela administração
                                         │ autoriza / reduz / bloqueia (+ evento)
                                         ▼
                           execução simulada (taxa + slippage)
                                         ▼
                 livro imutável (livro.mjs, SQLite): operação + prontuário + eventos
                                         ▼
                   métricas (metricas.mjs) → API (central.mjs) → Central (site/central.html)
```

- **Livro de registros** (`src/livro.mjs`): SQLite embutido do Node (`node:sqlite`, Node 22.13+), WAL, índices por data, robô, sala, ativo, estratégia e resultado. **Gatilhos impedem UPDATE e DELETE**: correções e informações posteriores entram como eventos novos. Inserção idempotente pelo id da operação (robô + horário da entrada): depois de uma queda, a mesma operação nunca entra duas vezes. Em Node antigo cai para JSONL só de acréscimo.
- **Modos separados**: `paper` usa `estado.json` e `livro.db` (compatível com os dados que já existem); `simulacao` usa `estado-simulacao.json` e `livro-simulacao.db`. `MODO=real` é **recusado** na partida.
- **Estado salvo 3 s depois de cada operação**, além do ciclo de 30 s.
- **Migração**: as operações antigas que estavam no estado (até 60 por robô) entram uma vez no livro, marcadas como "importadas" (sem prontuário, porque esses detalhes não eram guardados).
- **Segurança**: leitura pública como antes. Escrita só em `/api/admin/*` com token (comparação em tempo constante, limite de 10 tentativas erradas por minuto por IP, corpo limitado a 20 KB, campos validados e limitados a faixas). O token fica em `ADMIN_TOKEN` ou em `dados/admin-token.txt` (permissão 600). **Limitação**: sem HTTPS o token viaja aberto; use um domínio com HTTPS.

## 3. Relatório por fase

### Fase 1: auditoria
Feita (seção 1). Arquivos lidos: todo `src/`, `servidor.mjs` e `site/`.

### Fase 2: arquitetura e dados
- Novo: `src/livro.mjs`. Alterados: `src/config.mjs` (modos, slippage, token, banco), `src/estado.mjs` (migração, salvar após operação), `servidor.mjs`.
- Testes: gravação, idempotência, imutabilidade (UPDATE e DELETE recusados), filtros, ordenação, paginação, exportação; volume com 300 mil operações (consultas paginadas entre 18 e 200 ms).

### Fase 3: central de controle dos robôs
- Página por robô com todos os campos pedidos e os controles: ativo, pausado, pausa temporária, desativado, **observação** (analisa e registra o que faria, sem ordem), ativos e estratégias autorizados (o estudo passa a respeitar), capital máximo, operações por dia, intervalo, perda diária, meta de lucro, reiniciar ciclo.
- Cada mudança gera um evento de auditoria com o antes e o depois.
- **Modo de simulação por robô** não foi criado: todos os robôs já operam no modo da plataforma, que nunca é real. Um botão que não muda nada seria enganoso.

### Fase 4: histórico completo
- Prontuário por operação: ativo, par, data, preços de mercado e executado, direção, quantidade, capital, estratégia e versão, parâmetros, indicadores, justificativa, hipótese, stop e alvo, saída, resultado em US$ e %, custos (taxa e slippage separados), duração, motivo, regime na entrada e na saída, melhor e pior momento (MFE/MAE), análise e o que o preço fez 15 e 60 min depois (evento).
- Central de histórico com filtros, busca, ordenação, paginação no servidor, CSV e relatório em Markdown.
- **Direção VENDA**: o filtro existe, mas não há operações vendidas, porque a plataforma só compra à vista. Operar vendido exigiria derivativos ou margem.

### Fase 5: salas e laboratórios
- Painel por sala: robôs, resultado individual e consolidado, curva, estratégias, melhor e pior por **consistência**, menor drawdown, mais erros, abertas, cronologia e mudanças de estratégia. Robôs sem amostra mínima aparecem como "amostra insuficiente".
- Laboratórios: hipóteses em teste, histórico de experimentos (eventos `experimento`, com início × fim, trechos fora da amostra B e C e motivo da aprovação ou reprovação), comparação entre estratégias com **benchmark comprar e segurar** e custos.
- Os experimentos não interferem nas operações. Uma regra só substitui outra se passar no critério de walk-forward; cada troca vira o evento `versao-estrategia` com o antes e o depois.

### Fase 6: inteligência
- **Regime de mercado** (`src/regime.mjs`): tendência de alta, de baixa, consolidação ou indefinida (eficiência de Kaufman + médias), volatilidade (ATR 14 ÷ 240), liquidez reduzida (velas paradas ou preço sem atualizar) e condições anormais (choque de 5 min maior que 6 ATR).
- **Classificação do erro** (`src/analise.mjs`), com regras explícitas sobre o que foi medido: custos, slippage/execução, falso rompimento, mercado lateral, tendência mal identificada, volatilidade inesperada, stop mal dimensionado, entrada antecipada, entrada atrasada, risco/retorno inadequado, notícia/evento, ou "oscilação normal (sem causa clara)". A tela avisa que correlação não é causa.
- **Padrão recorrente** só com 8+ perdas, categoria em 40%+ delas e limite inferior de Wilson ≥ 25%.
- **Aprendizado controlado**: o robô evita um regime em que ele perde com evidência (12+ operações, expectativa negativa, t ≤ −1,5) e deixa 20% dos sinais passarem para continuar medindo. O filtro some sozinho se os dados mudarem. Cada decisão de não operar vira evento.
- **Calibração** da pontuação do cérebro (faixas e Brier score), por robô e geral. A interface chama de "pontuação", não de probabilidade.
- **Não implementado**: volume e liquidez do livro de ofertas (o feed usado só traz preço), correlação entre ativos como sinal de entrada, e dados macro além das notícias e do calendário que já existiam.

### Fase 7: gestão de risco
- Motor central (`src/risco.mjs`) com autoridade sobre toda compra: perda máxima por operação (reduz o tamanho), perda diária e semanal por robô e da plataforma, drawdown por robô (pausa automática), exposição por ativo e total, posições simultâneas, stop obrigatório e stop máximo, take profit mínimo, alavancagem 1× (só caixa), ordem duplicada no mesmo minuto, condições anormais e liquidez reduzida.
- Saídas nunca são bloqueadas.
- Botão de emergência (suspende novas ordens) e, **separado**, encerrar posições, que pede a confirmação "ENCERRAR".
- Os robôs não conseguem alterar estes limites: só a API com token, com auditoria.

### Fase 8: Ultra Max
- Ranking por **nota de consistência** (estatística t da expectativa − 5 × drawdown), mínimo de 10 operações, Sharpe e Sortino só com 30+.
- Destaques: melhor da semana, melhor do mês, mais consistente, maior drawdown, melhor por ativo, melhor por estratégia e "precisa de revisão". O tamanho da amostra aparece sempre.

### Fase 9: interface
- `site/central.html`, `site/css/central.css`, `site/js/central.js`, `site/js/graficos.js`. Menu: Dashboard, Robôs, Salas, Laboratórios, Histórico, Estratégias, Inteligência, Gestão de risco, Ultra Max e Configurações. Funciona no celular.
- O escritório 3D não foi alterado; só ganhou o botão "Central ▸".

### Fase 10: testes e validação
- `testes/central.test.mjs` (8 grupos, todos passando): cálculos financeiros, Wilson, ranking que não premia sorte, períodos, calibração, livro imutável e idempotente, filtros e paginação, classificação de erros, amostra mínima, filtro de regime, motor de risco (bloqueios, reduções, emergência, observação, estratégias autorizadas, pausa temporária, limites diários, validação de campos e auditoria).
- Simulação ponta a ponta: operações gravadas com prontuário; todas as rotas da API respondem 200; ações administrativas testadas (token ausente ou errado recusado, campo inválido recusado e auditado, emergência, encerramento com e sem confirmação).
- Migração de um `estado.json` antigo no modo paper: 7 operações importadas, e nenhuma duplicada depois de `kill -9` seguido de reinício. `MODO=real` é recusado.
- Interface: capturas no computador e no celular, sem erros no console. O escritório 3D continua carregando sem erros.
- **Não testado aqui**: o servidor da VPS (este ambiente não alcança o IP dela) e o modo paper com preços reais (sem acesso à Coinbase daqui). Sem estratégia nova declarada lucrativa: o backtest positivo de uma regra não prova que ela é lucrativa.

## 4. O que ainda falta (próximos passos sugeridos)

1. HTTPS (domínio + proxy) para o token não trafegar aberto.
2. Volume nas velas (a Coinbase entrega volume no histórico REST) para filtros de liquidez e confirmação de rompimento.
3. Avaliação dos sinais registrados no modo observação: medir o que teria acontecido.
4. Operação real: só com uma corretora integrada, execução validada, reconciliação de posições e autorização explícita. Fica fora do escopo de propósito.


## Central de Diagnóstico (06/12/2026)

**Achado principal sobre os prejuízos desde 05/12.** A atualização de 05/12 passou a descontar slippage simulado de 0,05% por lado (`SLIPPAGE`). Com isso, o custo de ida e volta subiu de 0,20% para 0,30%. As regras dos robôs tinham sido otimizadas com o custo menor.

O efeito é aritmético. Com alvo e stop fixos, o acerto mínimo para empatar sobe muito nos robôs de alvo pequeno:

| Robô | Alvo / stop | Acerto para empatar antes | Acerto para empatar agora |
|---|---|---|---|
| Bia | 0,35% / 0,25% | 75% | 92% |
| Otávio | 0,40% / 0,50% | 78% | 89% |
| Júlia | 0,40% / 0,35% | 73% | 87% |
| Igor | 0,15% / 0,10% | impossível | impossível |

Isso é fato do código. Que seja a principal causa das perdas ainda é **hipótese**, a confirmar com os dados reais do VPS na aba Diagnóstico:

- Pergunta "Há problemas de execução ou de custo?": quantas perdas virariam ganho sem o slippage.
- Laboratório, experimento "Cenários de custo".

O histórico antigo importado não tinha slippage, então comparar "antes e depois" exagera a piora.

**Módulos.** `src/diagnostico.mjs` reúne as funções puras e testadas. `src/central-diagnostico.mjs` faz a coleta, o laboratório, as versões, o relatório e a linha do tempo, e serve as rotas `/api/central/diagnostico*` e `/api/admin/diagnostico/*`. Os testes estão em `testes/diagnostico.test.mjs`.

**Limitações.** Não há corretora conectada, então ordens rejeitadas e falhas de API de execução não podem ser auditadas. Não há volume. A linha do tempo não guarda o preço de mercado de cada segundo.
