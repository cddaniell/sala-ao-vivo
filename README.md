# Sala de Operações — ao vivo

27 operadores virtuais (pessoas de terno num escritório 3D) negociam **Bitcoin, Ethereum, Solana, Dogecoin, BNB e ouro (XAUUSD)** com **dinheiro fictício** (US$ 1.000 cada). O escritório tem **2 andares ligados por escada rolante**: em cima ficam os operadores, com uma sala grande para cada mercado, e a sala do fundador; no térreo ficam a pesquisa, a redação e as áreas comuns:

| Sala | Operadores |
|---|---|
| ₿ Bitcoin | Léo, Manel, Lucas, Bia |
| Ξ Ethereum | Carla, Bruno, Júlia, Diego |
| ◎ Solana | Larissa, Caio, Nina |
| Ð Dogecoin | Marcos, Duda, Enzo |
| ◆ BNB | Paula, Gabriel, Yasmin |
| Au Ouro (XAUUSD) | Helena, Otávio, Fernanda, Igor |
| ⚗ Laboratório | Sofia, Rafael, Tiago, Camila, Pedro, Lara: podem trocar de mercado e de estratégia |
| ✉ Redação de Notícias | Vitória, Wesley, Kauã, Marina: leem as notícias e levam as importantes para a sala certa |
| ⚛ Centro de Pesquisa | Beatriz, Henrique, Luana, Mateus, Renata, Arthur, Clara, Vinícius: não operam, só testam ideias novas |

No térreo ficam também a **Biblioteca** (onde os pesquisadores vão ler), o **lounge de descanso**, grande e espaçoso (TV com o jornal, sofás, poltronas, sinuca e um café com mesinhas), e a **Sala de Reunião**, com o painel da meta de 90% de acerto. No andar de cima fica a **sala do Dan**, o fundador, com o telão de todas as salas. As pessoas sobem e descem pela escada rolante.

**Cargos** pelo desempenho: quem fechou menos de 5 operações é estagiário. Os outros são ordenados pelo patrimônio: diretor, gerentes, analistas sêniores e analistas. Na Redação, quem mais entregou notícias é o editor-chefe; no Centro de Pesquisa, quem mais teve ideias aprovadas é o pesquisador-chefe. Todos respondem ao Dan.

Nenhuma ordem vai para corretora. É treino e estudo.

## Central Ultra Max (`/central.html`)

Painel administrativo e analítico, ligado ao **livro de registros imutável** (SQLite em `dados/livro.db`). O escritório 3D continua igual; o botão **Central ▸** no topo leva para cá.

- **Dashboard**: resultado líquido, lucro, prejuízo, rentabilidade, capital alocado e disponível, acerto com intervalo de confiança, profit factor, payoff, drawdown e custos; gráficos de resultado acumulado, drawdown, resultado por dia/semana/mês, distribuição e resultado por sala, estratégia, ativo e robô. Sem dados, a tela diz que ainda não há dados.
- **Robôs**: página de cada robô com todos os números e os **controles** (ativo, pausado, pausa de 60 min, desativado, observação; ativos e estratégias autorizados; capital máximo; operações por dia; intervalo; perda diária; meta de lucro; reiniciar ciclo). Os controles mudam o comportamento de verdade e ficam na auditoria.
- **Histórico**: todas as operações com filtros (robô, sala, ativo, estratégia, resultado, direção, período), busca, ordenação, paginação no servidor, **CSV** e relatório. Cada linha abre o **prontuário**: entrada, hipótese, justificativa, indicadores, regime, stop e alvo, melhor e pior momento, saída, custos, análise do erro (ou do acerto), aprendizado, sugestão e o que o preço fez 15 e 60 min depois.
- **Salas** e **Laboratórios**: resultado consolidado, comparação dos robôs por consistência, operações abertas, mudanças de estratégia, experimentos com resultados fora da amostra e comparação com "comprar e segurar".
- **Inteligência**: calibração da pontuação do cérebro, erros recorrentes (só com amostra suficiente), estratégia × regime de mercado, decisões de não operar.
- **Gestão de risco**: limites globais, exposição, **botão de emergência** (suspende novas ordens) e, separado, **encerrar posições**.
- **Ultra Max**: ranking por consistência (não por lucro pontual), com o tamanho da amostra sempre visível.

Ações administrativas exigem o token (Configurações). Ele fica em `ADMIN_TOKEN` no config.env ou, se vazio, em `dados/admin-token.txt`. A auditoria completa e o diagnóstico técnico estão em [`docs/AUDITORIA.md`](docs/AUDITORIA.md). Testes: `node --test testes/*.test.mjs`.

## Central de Diagnóstico (`/central.html#/diagnostico`)

Departamento que investiga por que os robôs estão perdendo. Lê o livro de registros, as velas de preço e a auditoria; não altera nada sozinho.

- **Visão geral**: robôs monitorados, lucrativos, no prejuízo, pausados e em piora; operações, acerto, resultado, drawdown, maior sequência de perdas, custos, estratégias em piora e problemas técnicos. Mostra também o acerto mínimo para empatar de cada robô com o custo atual.
- **Diagnóstico por robô**: responde 9 perguntas com evidência e operações citadas.
  - Cada resposta é marcada como *fato comprovado*, *evidência observada*, *hipótese* ou *informação insuficiente*.
  - O início da piora é localizado com teste de permutação. A sequência de perdas é comparada com a chance de acontecer por acaso.
  - Mostra o resultado por hora, ativo, estratégia, regime, motivo de saída e versão, e os custos (taxa e slippage).
- **Correlação**: mapa de correlação do resultado horário entre os robôs, o que os robôs em piora têm em comum, início simultâneo, e se a falha é generalizada ou individual.
- **Auditoria técnica**: velas duplicadas ou com buracos, cotação parada, operações duplicadas, resultado registrado comparado com o recalculado, custos ausentes, reinícios sem desligamento limpo e mudança do modelo de custo. Cada achado tem gravidade: Informativo, Atenção, Importante ou Crítico.
- **Mercado**: tendência, lateralidade, volatilidade e choques, rompimentos falsos e correlação entre ativos, comparando as últimas 24 h com o período anterior. Não há volume, porque a fonte só fornece preço, e a tela diz isso.
- **Laboratório**: experimentos isolados com versão identificável.
  - Tipos: cenários de custo, alvo maior, menos operações e versão anterior.
  - Cada um roda backtest com dois trechos fora da amostra e acompanhamento em dados novos (sombra).
  - Para ir à produção, a versão precisa estar aprovada e a promoção exige token, motivo e a palavra `PROMOVER`.
- **Versões**: comparador de rentabilidade, drawdown, acerto, profit factor, consistência, custos, fora da amostra e estabilidade. Restaurar cria uma nova versão com a regra antiga e exige token, motivo e a palavra `RESTAURAR`.
- **Supervisor**: confronta as conclusões dos módulos. Exemplos: o regime não explica a perda se outros robôs lucram nele; uma causa comum vem antes de vários defeitos independentes; o histórico antigo sem slippage distorce a comparação.
- **Relatório diário**: o Analista Executivo de Desempenho gera, uma vez por dia, o relatório do dia anterior e guarda no livro imutável.
- **Linha do tempo**: escolha data e hora para reconstruir o estado do escritório naquele momento.
- **Proteção nova**: `perdasSeguidasMax` (padrão 8) pausa o robô, e ele só volta com autorização. Alertas aparecem na central. Para recebê-los também por POST em outro serviço, defina `ALERTA_WEBHOOK`.

Nenhuma recomendação aumenta risco, tamanho de posição ou frequência para recuperar prejuízo.

## Gerenciador (`/central.html#/gerenciador`)

Onde você **configura** a sala, não só olha. Precisa do token de administração (está no `config.env` ou em `dados/admin-token.txt` na VPS); dá para informar direto na página. Toda mudança vai para a auditoria e vale na hora, inclusive nos estudos.

- **Perfis prontos**: Conservador, Equilibrado (padrão) e Agressivo, num toque.
- **Qualidade das entradas**: filtro de tendência maior, alvo e stop mínimos em múltiplos do custo, operações por dia, observação automática, peso do acerto no estudo, frequência do estudo e espera entre operações.
- **Limites de risco**: todos os limites do motor de risco (por operação, por dia, perdas seguidas, semana, mês, queda do pico, exposição, posições).
- **Cada robô**: estado (ativo, pausado, observação, desativado), capital máximo por ordem, operações por dia, perda máxima e meta de lucro do dia.

## Gestão de risco e qualidade das entradas

Em dezembro de 2026 a sala tinha 28% de acerto e −US$ 194 em 263 operações, dos quais **US$ 177 eram custos** (taxa + slippage). Antes dos custos estava quase no zero. As causas: alvos menores que o custo de ida e volta (0,30%), operar demais e comprar em mercado de queda (os robôs só compram). As regras abaixo atacam isso; todas valem igual no estudo (backtest) e no ao vivo:

| Regra | Padrão | De onde vem |
|---|---|---|
| Só compra a favor da tendência maior (preço acima da média de 4 h e a média subindo) | ligado | filtro de tendência clássico; evita "comprar faca caindo" |
| Alvo mínimo = 3× o custo da operação; stop mínimo = 1,5× | 0,90% / 0,45% | alvo menor que o custo perde mesmo acertando |
| Stop pelo ATR (gene que o estudo pode ligar): stop = N × ATR de 15 min, alvo = R × stop | escolhido pelo estudo | J. Welles Wilder (ATR); alvo ≥ 2× o risco |
| Perda máxima por operação | 1,5% do patrimônio | regra dos 1–2% (Alexander Elder) |
| 3 perdas seguidas no dia → para até amanhã | 3 | freio de perdas seguidas das mesas proprietárias |
| Perda diária / semanal por robô | 3% / 6% | limites diários das mesas proprietárias |
| Perdas do mês + risco da nova ordem até 6% | 6% | regra dos 6% de Alexander Elder |
| Operações por dia por robô | 12 | operar demais só paga taxa |
| Observação automática: perde de forma consistente (t ≤ −1,5 em 20+ operações) → só observa e estuda; volta quando a regra ganha nos dois trechos de validação | ligado | — |

**Memória longa**: cada mercado guarda 7 dias de velas de 1 minuto, completados sozinhos ao ligar (e os buracos de quando o servidor ficou desligado, a cada 6 h). O estudo usa os 7 dias.

Teste com 7 dias de preços reais (as regras atuais dos 27 robôs, depois de uma rodada de estudo com as regras novas, medido nos trechos de validação): acerto de 36% → 66% e resultado médio de −0,87% → +0,25%, com 342 → 59 operações. É um teste do passado, não uma garantia: o mercado muda e as regras precisam continuar provando que funcionam.

## O site

- **Escritório**: os 2 andares em 3D isométrico (arraste para mover, Shift + arrastar para girar, roda ou pinça para zoom, toque numa sala para entrar nela; os botões **2º** e **T** mostram só o andar de cima ou o térreo). Cada sala tem o tapete com o símbolo da moeda e o painel na parede com o lucro e a perda do dia. Em cima de cada pessoa fica um balão pequeno com o nome, o cargo e o resultado da operação aberta. Os balões somem quando você afasta o zoom. Toque numa pessoa para selecionar; toque fora (ou nela de novo, ou aperte Esc) para tirar a seleção.
- Quando chega notícia, o repórter leva o jornal até a sala, e quem está sem operação aberta vai para o lounge ver a TV, jogar sinuca ou tomar café, e depois volta para a mesa.
- Móveis do lounge e da sala do Dan: [Kenney Furniture Kit](https://kenney.nl/assets/furniture-kit) (CC0).
- Resumo da sala, andares, placar, ficha de cada operador (regra atual, carteira, obras em que a regra se baseia), **cérebro** (o peso que ele dá a cada situação e o que aprendeu), últimas operações, lições, hall da fama, estratégias que vêm funcionando, calendário econômico, humor das notícias, **biblioteca** e diário.

## Como os operadores aprendem

1. **8 famílias de estratégia**, cada uma tirada da literatura: tendência (média móvel), reversão à média, cruzamento de médias (MACD), RSI de Wilder, Bandas de Bollinger, rompimento de Donchian (Tartarugas), momentum de série temporal e canal de Keltner. Cada operador tem um estilo que limita quais famílias e quanto risco ele pode usar.
2. **Estudo de hora em hora** (algoritmo genético, Holland 1975): cada operador testa 48 variações da própria regra em até ~3 dias de velas de 1 minuto. Mistura ideias do líder do andar e do **hall da fama**, que guarda as melhores regras já encontradas em cada mercado e é reavaliado a cada estudo.
3. **Validação fora da amostra** (walk-forward, Pardo 2008): o histórico é dividido em 3 trechos, e uma regra nova só é aceita se melhorar nos trechos que ela não viu. Taxa de 0,1% e slippage de 0,05% em cada lado em todos os testes, e penalidade para queda do patrimônio e para regras com poucas operações.
4. **Cérebro** (meta-labeling, López de Prado 2018): uma regressão logística por operador estima a chance de cada sinal dar lucro, olhando RSI, distância da média, tendência, volatilidade, humor das notícias, horário, alta recente e calendário. Ele é treinado com as operações simuladas, com as reais do próprio operador (pesam 3x) e com as dos colegas do mesmo mercado. Abaixo da confiança mínima, ele **veta a entrada**.
5. **Aprende na hora com cada operação real**: ao fechar uma operação, o cérebro corrige os pesos com o resultado. A operação vai para a memória (até 600 por operador e 3.000 por mercado) e vira lição.
6. **Sorteio de Thompson** (1933): as famílias que vêm acertando mais são testadas com mais frequência. O placar antigo vai sendo esquecido aos poucos, porque o mercado muda (Lo 2017).
7. **Biblioteca**: 64 obras clássicas e modernas (de Dow e Livermore a López de Prado), cada uma ligada a uma regra ou a um cuidado concreto no código. A cada 6 horas os operadores leem os artigos mais novos de finanças quantitativas do **arXiv** (acesso aberto). As estratégias com mais estudos recentes ganham mais chances de serem testadas.

8. **Meta do escritório: 90% de acerto, sem perder dinheiro no total.** A nota de cada regra soma o resultado (menos a queda máxima) e um bônus pela taxa de acerto. O filtro do cérebro pode exigir até 80% de chance antes de liberar uma entrada. A meta é um alvo, não uma garantia: o site mostra o acerto real de hoje, da semana e desde o início.
9. **Aprende com cada erro**: ao fechar no prejuízo, o operador anota o que mais pesou contra (pelo cérebro) e manda o erro para o Centro de Pesquisa, onde a Beatriz procura o conserto.
10. **Centro de Pesquisa** (`src/pesquisa.mjs`): 8 pesquisadores, cada um com até 2 ideias ao mesmo tempo, a cada 12 s. Cada ideia nasce de um erro, de um livro, de um artigo do arXiv, de uma dica da internet, das notícias, do hall da fama, das moedas novas ou da mistura de duas salas. Ela passa por 14 testes de melhoria, todos anotados no caderno, e só é aprovada se ganhar nos dois trechos de validação que nunca viu. Aprovada, vai para o quadro de ideias e para o hall da fama, e os operadores a testam no estudo seguinte. Terminou uma, começa outra.
11. **Dicas da internet** (`src/internet.mjs`): manchetes e redações especializadas (CoinDesk, The Block, Cointelegraph, Decrypt, Bitcoin Magazine, Federal Reserve) viram hipóteses quando sugerem uma estratégia ("RSI sobrevendido", "rompeu a resistência"...). Posts públicos do Instagram também entram, se configurados (abaixo). Nenhuma dica é usada sem passar no teste.

Notícias (a cada 3 min) e calendário econômico (Forex Factory) continuam como antes: humor de −1 a +1 por mercado, veto com notícia ruim e pausa em evento forte dos EUA.

## Estrutura

```
servidor.mjs          liga tudo (é o arquivo que a VPS executa)
src/config.mjs        dinheiro inicial, taxa, tempos, andares, operadores e estilos
src/mercado.mjs       preços da Coinbase (WebSocket + reserva) e velas de 1 min
src/noticias.mjs      RSS, nota das manchetes (palavras-chave ou Gemini) e humor
src/calendario.mjs    calendário econômico e eventos fortes
src/indicadores.mjs   médias, RSI, ATR, Donchian e as características do cérebro
src/estrategias.mjs   as 8 famílias, mutação, cruzamento e descrição das regras
src/cerebro.mjs       regressão logística, treino e aprendizado online
src/estudo.mjs        backtest, walk-forward, evolução e hall da fama
src/operar.mjs        decisões ao vivo, compra, venda, memória e lições
src/biblioteca.mjs    obras de referência e leitura do arXiv
src/pesquisa.mjs      Centro de Pesquisa: hipóteses, testes, caderno e ideias aprovadas
src/internet.mjs      dicas das manchetes e do Instagram (opcional) para a pesquisa testar
src/livro.mjs         livro imutável (SQLite): operações com prontuário e eventos de auditoria
src/risco.mjs         motor central de risco, controles dos robôs e emergência
src/regime.mjs        regime de mercado e fotografia dos indicadores
src/analise.mjs       análise de cada operação, padrões de erro e filtro de regime aprendido
src/metricas.mjs      acerto (Wilson), profit factor, drawdown, Sharpe, ranking por consistência
src/central.mjs       API da Central e ações administrativas com token
src/web.mjs           site, estado em JSON e eventos ao vivo
testes/               testes automáticos (node --test testes/*.test.mjs)
site/                 página (index.html, css/, js/ com a cena 3D) e three.js local
```

Sem dependências para instalar: só Node.js 22 ou mais novo. O three.js (licença MIT) fica em `site/vendor/`, e as pessoas e os móveis são modelados no próprio código.

## Onde deixar rodando

O programa precisa ficar ligado 24 horas, então precisa de uma **VPS** (servidor virtual). Hospedagem comum de site não serve.

Qualquer VPS com Ubuntu, **1 núcleo e 1 GB de RAM** dá conta. O processo usa uns 100–150 MB de memória, e o estudo de hora em hora ocupa a CPU por poucos segundos. Prefira um servidor em São Paulo. O instalador cria 1 GB de swap como reserva.

| Opção | Observação |
|---|---|
| ServerSpace, Hostinger ou outra VPS com Ubuntu 24.04 (1 núcleo, 1 GB, 25 GB) | Mais fácil, com terminal no navegador. |
| Oracle Cloud "Always Free" | Grátis, mas a configuração é mais chata (liberar a porta 80 na "Security List" e no firewall). |
| Seu computador | Só funciona enquanto ele estiver ligado. |

## Instalar na Hostinger (Docker, com o Agente ou o Gerenciador Docker)

O repositório tem um `Dockerfile` e um `docker-compose.yml`. A imagem é construída com o próprio código do repositório (base pública `node:22-alpine`), sem baixar nada de fora ao ligar. Carteiras, memória e cérebros ficam no volume `dados` e sobrevivem a novas implantações.

1. No painel da Hostinger: **VPS → Gerenciador Docker → Compose → implantar a partir da URL** `https://github.com/cddaniell/sala-ao-vivo`, ou peça ao Agente para implantar o `docker-compose.yml` deste repositório.
2. Abra `http://IP-DA-VPS`.
3. **Para atualizar** depois de subir uma versão nova no GitHub, clique em **Reimplantar/Atualizar** no projeto do Gerenciador Docker (ou peça ao Agente "reimplante o projeto sala-ao-vivo"). Os dados são mantidos.

Para ligar a IA das notícias, preencha `GEMINI_API_KEY` no `docker-compose.yml` (ou nas variáveis do projeto no painel). Ver os logs: `docker logs -f sala-de-operacoes`.

## Instalar numa VPS sem Docker

1. Contrate a VPS com **Ubuntu 24.04**.
2. Abra o terminal da VPS e cole:
   ```
   git clone https://github.com/SEU-USUARIO/sala-ao-vivo.git
   cd sala-ao-vivo
   sudo bash instalar.sh
   ```
3. No fim aparece o endereço, algo como `http://123.45.67.89`. Abra no celular.

O serviço volta sozinho se a VPS reiniciar ou se o programa travar.

## Atualização automática

HTTPS: a cada execução, o `atualizar.sh` chama `infra/https.sh`. Na primeira vez, ele instala o Caddy na frente do servidor e ativa `https://` para o domínio em `HTTPS_DOMINIO` (padrão `salaaovivo.duckdns.org`), com certificado grátis que se renova sozinho. Nas execuções seguintes, só confere se está ativo e sai. O endereço `http://` continua funcionando. O andamento fica em `dados/https-status.txt` e aparece em `/api/central/sistema`.

A VPS confere o GitHub **a cada 2 minutos**. Quando aparece uma versão nova, ela baixa, confere se nenhum arquivo do servidor tem erro de sintaxe e reinicia. O histórico, as carteiras, a memória e os cérebros ficam em `dados/` e nunca são apagados por uma atualização, assim como o `config.env`. Estados da versão anterior são convertidos automaticamente, sem perder o que já foi aprendido.

Comandos úteis no terminal da VPS:

- Ver os operadores trabalhando: `journalctl -u sala-dos-robos -f`
- Ver as últimas atualizações: `journalctl -u sala-dos-robos-atualizar -n 20`
- Reiniciar na mão: `sudo systemctl restart sala-dos-robos`
- Recomeçar do zero: `sudo rm ~/sala-ao-vivo/dados/estado.json && sudo systemctl restart sala-dos-robos`

## IA para ler as notícias (opcional, grátis)

Sem IA, as manchetes são avaliadas por palavras-chave. Com uma chave do Google Gemini, a IA lê cada manchete, dá a nota e escreve um resumo em português:

1. Crie a chave em https://aistudio.google.com/apikey **sem ativar faturamento**. Assim o Google nunca cobra: se passar do limite grátis, ele só recusa, e o sistema volta para as palavras-chave.
2. Na VPS: `nano ~/sala-ao-vivo/config.env`, cole a chave em `GEMINI_API_KEY=` e salve.
3. `sudo systemctl restart sala-dos-robos`

## Dicas do Instagram (opcional)

O Instagram não deixa ler posts sem login, então o sistema usa o [Apify](https://apify.com) (tem plano grátis com crédito mensal) para ler só os **posts públicos** das páginas que você escolher, a cada 6 horas:

1. Crie uma conta no Apify e copie o token em Settings → API & Integrations.
2. Na VPS: `nano ~/sala-ao-vivo/config.env` e acrescente:
   ```
   APIFY_TOKEN=seu_token
   INSTAGRAM_PERFIS=pagina1,pagina2,pagina3
   ```
3. `sudo systemctl restart sala-dos-robos`

Cada legenda que fala de uma estratégia vira uma dica na fila da Luana, que testa antes de qualquer operador usar. As dicas aparecem no site com o resultado (aprovada ou reprovada e por quê).

## Rodar no seu computador

1. Instale o Node.js 22 ou mais novo: https://nodejs.org
2. Windows: dois cliques em `iniciar-windows.bat`. Mac: dois cliques em `iniciar-mac.command`.
3. Abre em http://localhost:3000.

Para testar sem internet, use preços simulados: `SIMULAR=1 node servidor.mjs`.

## Ajustes

Em `src/config.mjs` ficam o dinheiro inicial, a taxa, os tempos de decisão, notícias e estudo, o tamanho da memória, os operadores e os limites de cada estilo.

## Avisos

- O site fica aberto para quem tiver o endereço. Qualquer um pode ver os números; só quem tem o token de administração consegue mexer nos robôs pela Central. O site usa http (sem cadeado), então o token viaja sem criptografia: para proteger de verdade, coloque um domínio com HTTPS na frente.
- Resultado em simulação não garante resultado real, e regras que funcionaram no passado podem parar de funcionar. Não ligue isso a dinheiro de verdade sem entender os riscos.

## Rigor, escalação e treino (dezembro/2026)

Auditoria com os dados reais mostrou sobreajuste: 200 trocas de versão em 19 h, cada uma apoiada em ~6 operações (3 fora da amostra), backtest acertando 70% e o ao vivo 38%. Mudanças:

- **Rigor de aprovação** (`src/rigor.mjs`), igual para versões do estudo e ideias da pesquisa: 30+ operações no histórico, 12+ fora da amostra, lucro nos 2 trechos de validação, acerto fora da amostra acima de 50%, fator de lucro fora da amostra ≥ 1,2, melhora de nota ≥ 0,2 p.p. e no máximo 1 troca de versão a cada 6 h por robô (`RIGOR_MIN_TRADES`, `RIGOR_MIN_FORA`, `RIGOR_ESPERA_H`).
- **Revisão das ideias aprovadas**: a cada hora toda ideia do quadro é reavaliada nos dados novos; a que deixou de passar é revogada (evento `ideia-revisada`).
- **Escalação** (`src/escalacao.mjs`): só até 10 titulares (`TITULARES`, 0 desliga) operam com o dinheiro simulado. Titular = backtest aprovado no rigor + registro ao vivo da versão atual (reais + treino) com 10+ operações, acerto > 50% e expectativa positiva; ranking pela estatística t. Os demais fazem **treino** (operações virtuais com os mesmos sinais, saídas e custos, sem dinheiro; evento `treino-op`) até provar. Reavaliada a cada 10 min (evento `escalacao`). Posições abertas nunca são abandonadas.
- **Provisórios** (autorizado em 10/12/2026): enquanto **ninguém** passa no rigor, as vagas vão para os melhores do último semestre (182 dias; reais + treino, qualquer versão; o treino guarda até 400 operações por robô) com 3+ operações e resultado médio positivo, em ordem de resultado. Operam com o dinheiro simulado da conta pelo mesmo controle de risco, aparecem como "☆ provisório" e saem assim que alguém passa no rigor ou o resultado deles fica negativo (`PROVISORIOS=0` desliga).
  - **Caminho extra — backtest de 6 meses** (autorizado em 16/12/2026): também vira provisório quem tem **backtest de 6 meses positivo** (padrão: `ret6m > 0`, `20+` operações no teste de 6 meses e `33%+` de acerto), mesmo sem operações recentes positivas. Serve para colocar para operar os robôs com bom histórico de 6 meses que estavam parados no laboratório só por falta de operações recentes, **sem baixar a qualidade** (continua exigindo histórico positivo). Ajustável em `ESCALA` (`provBt6m`, `provTrades6mMin`, `provRet6mMin`, `provAcerto6mMin`).
- **Treino mais ativo**: se a regra atual entra menos de 1 vez por dia no histórico (`MIN_OPS_DIA_TREINO`) e nenhuma variação passa no rigor, o estudo troca pela variação que opera pelo menos 1×/dia, 2× mais que a atual, com expectativa positiva fora da amostra e sem perder nos 2 trechos de validação. Continua sem virar titular até passar no rigor; respeita as 6 h entre trocas; evento `versao-estrategia` com `porFrequencia: true`.
- APIs: `/api/central/diagnostico/escalacao`, `/api/central/diagnostico/aprovacoes`; o `diagnostico.txt` traz as duas seções.
- 3D: barra lateral com todas as salas e valores; ★ titular / "treino" no balão; detalhe fino das pessoas quando a câmera chega perto (zoom até 9×).

## Estrutura: objetivo, tempo gráfico e saída por sinal (dezembro/2026)

Hipóteses em teste (não são fatos): H1 a nota que premia acerto favorece alvo curto e stop largo; H2 em velas de 1 min o movimento é menor que o custo de ida e volta (~0,3%); H3 a saída por sinal fecha cedo demais (79 operações, −US$ 87,69); H4 testes demais geram sobreajuste.

- `OBJETIVO=lucro` (padrão `acerto`, o original): a nota deixa de dar bônus por acerto; o rigor troca "acerto fora > 50%" por "expectativa líquida fora da amostra > 0 e fator de lucro ≥ 1,3"; a escalação passa a exigir fator de lucro ≥ 1,2 ao vivo.
- Gene `tf` (1, 15 ou 60 min; padrão 1): a regra roda em velas agregadas só de períodos fechados (`src/velas.mjs`); ao vivo a entrada só é decidida no fechamento de cada vela; alvo e stop seguem o preço ao vivo. O estudo só muda o tf com `TF_LIVRE=1`; fora isso, só pelo Laboratório (experimento "Tempo gráfico maior" + PROMOVER).
- Gene `saiSinal` (padrão 1): com 0, só alvo, stop e stop móvel fecham a posição (estudo, ao vivo e treino). O estudo só muda com `SAI_SINAL_LIVRE=1`; fora isso, Laboratório ("Sem saída por sinal" + PROMOVER).
- Menos teste múltiplo: `ESTUDO_MIN` (padrão 60) e `TENTATIVAS` (padrão 24); cada troca de versão registra quantas variações foram testadas desde a anterior.
- Central → Diagnóstico → **Estrutura e escalação**; APIs `/api/central/diagnostico/experimentos-estrutura` (calculado em segundo plano, cache de 30 min; `?forcar=1` recalcula) e `/api/central/diagnostico/candidatas-corte` (20+ operações e t < −2; só sugestão).
- Limitação: com 7 dias de velas guardadas, 15 min dá ~670 velas e 1 h só ~168 por mercado; regras de 1 h fazem poucas operações e o rigor (30+) quase nunca é alcançável sem mais histórico.

## Painel operacional: pausa por notícia, ficha completa, linha do dia e etapas (dezembro/2026)

Especificação completa em `docs/PROMPT-PAINEL-OPERACIONAL.md`.

- **Pausa por notícia (sala inteira, `src/pausa.mjs`)**: em evento de impacto alto dos EUA no calendário, nenhuma entrada nova (titular, treino ou observação) de 10 min antes até 20 min depois. Posições abertas seguem as próprias regras; sair nunca é bloqueado. Eventos fortes de outros países só aparecem como atenção. Com calendário indisponível ou com mais de 26 h, a pausa não age às cegas e avisa. Início, fim e liberações vão para o livro (`pausa-noticia`, `pausa-noticia-fim`, `pausa-noticia-liberada`, `pausa-noticia-reativada`).
  - Desligar: `PAUSA_NOTICIA=0`. Janela: `PAUSA_ANTES_MIN` e `PAUSA_DEPOIS_MIN`.
  - Liberar durante uma pausa: Central → Gestão de risco (token + motivo obrigatório; vale só até o fim daquela pausa). API: `POST /api/admin/pausa-noticia {liberar, motivo}`; leitura: `GET /api/central/pausa-noticia`.
- **Ficha do robô**: resultado de hoje, 7 dias, 30 dias e desde o início, operações e acerto em 30 dias e pior queda. Tudo vem do livro, sem operações importadas. Abaixo de 30 operações aparece um aviso de amostra pequena. Também mostra a etapa com o que falta para virar titular, há quanto tempo está na situação atual, a idade do preço e por que entrou na posição aberta.
- **Linha do dia**: tabela por sala com o fechado hoje, o em aberto, as operações e o acerto de hoje, os titulares e o total do escritório.
- **Etapas**: Laboratório (sem backtest aprovado) → Reserva (provando ao vivo em treino) → Titular, além de Observação, Pausado e Desativado. No 3D, o selo do balão mostra a etapa. Os robôs continuam na sala do mercado deles.
- **3D**: banner da pausa no palco (ativa, aviso prévio de até 60 min ou sem calendário). Os robôs pausados vão para a TV do lounge, e a TV mostra a faixa da pausa.

## Cena 3D em torre (dezembro/2026)

A cena virou uma torre noturna com 8 andares, vista de fora com a fachada aberta:

| Andar | Salas |
|---|---|
| 01 | Sala de Reunião · Redação de Notícias |
| 02 | Centro de Pesquisa |
| 03 | Biblioteca · Laboratório |
| 04 | Sala do Ouro · Sala BNB |
| 05 | Sala Dogecoin · Sala Solana |
| 06 | Sala Ethereum · Sala Bitcoin |
| 07 | Sala do Fundador · Sala de Resultados (telão com a linha do dia de cada sala) |
| 08 | Terraço · Descanso: piscina, bar, sinuca, pingue-pongue, pôquer, fliperamas, telão de notícias |

- **Elevador:** fica no núcleo escuro à esquerda; quem muda de andar entra nele, em vez de usar a antiga escada rolante.
- **Operadores:** pessoas 3D (`pessoa()` em `site/js/pessoas.js`), com a gravata na cor de cada um. Cada pessoa vira uma única malha com esqueleto (`fundirPessoa`), então a placa de vídeo desenha a pessoa de uma vez.
- **Rodízio:** no máximo 3 pessoas andando no prédio, uma saída a cada ~4 s, e no máximo 1 a cada 3 de uma sala fora da mesa; nenhuma sala fica vazia. Quem vai ao terraço volta em 40 a 90 s para outro ir.
- **Mesas:** cada mesa tem um monitor virado para a câmera com o realizado do dia (ou "sem posição aberta") e uma plaquinha de madeira com nome, estratégia e ativo.
- **Navegação:**
  - Na visão geral, a legenda dos andares à direita leva a cada sala.
  - Passar o mouse sobre uma sala mostra o contorno ciano e uma etiqueta.
  - Ao focar uma sala, os andares de cima somem.
- **Em volta:** rua com carros, jardim com palmeiras e a cidade iluminada.
- **Modelos de terceiros:** carros e árvores são CC0, dos kits Kenney e Quaternius (créditos em `site/modelos/LICENSE.txt`).
- **Nada copiado:** nome, logotipo, personagens e marcas de terceiros não foram usados. O emblema do prédio é próprio.

## Leveza (dezembro/2026)

- **Arquivos do site:** saem comprimidos (brotli ou gzip, guardados na memória) e com ETag, então uma visita repetida não baixa de novo. O motor 3D caiu de 691 KB para 139 KB.
- **Dados ao vivo:** vão por SSE com gzip. O pacote completo sai a cada minuto; nos outros 5 s sai um pacote leve, sem histórico, lições e cérebro, e a página junta os dois. Sem ninguém conectado, o servidor nem monta o pacote. Os robôs continuam trabalhando 24 h na VPS de qualquer forma.
- **Cena 3D:**
  - até 30 quadros por segundo, e nada é desenhado com a aba escondida ou o 3D fora da tela;
  - resolução limitada a 1,5x e sombras refeitas poucas vezes por segundo;
  - prédios da cidade desenhados juntos, num só grupo;
  - telas das mesas redesenhadas só no andar à vista.
- **Tabela "Operando × Treinando"** (em Salas): quem usa o dinheiro da conta e quanto o pessoal em treino faz sem dinheiro. É o valor virtual que cada operação de treino teria movimentado.

## Inteligência de 6 meses (dezembro/2026)

`src/inteligencia.mjs`. Ao ligar (45 s depois) e de hora em hora, sem atrapalhar o ao vivo:

- **Semestre de cada moeda**: baixa e completa os últimos 182 dias em velas de 1 hora (Coinbase; Binance de reserva) e guarda no livro (tabela `velas_hora`, ~4.400 por moeda). O arquivo de estado e o site não ficam mais pesados.
- **Estudo de altas e quedas**: pernas de alta e queda (zigue-zague com limiar de 2× a variação diária típica da moeda), maiores altas e quedas com datas, a perna atual, o que veio nas 24 h seguintes a uma queda/alta forte (com aviso quando a amostra não tem significância), volatilidade de hoje contra o semestre, horários e dias da semana (só chama de padrão com |t| ≥ 3), correlação com as outras moedas e quem costuma puxar quem com 1 h de atraso.
- **Notícias**: cada manchete, 4 h depois, vira um evento `noticia-efeito` com o que cada moeda fez em 1 h e 4 h. O estudo junta o semestre por tema e sinal (positiva/negativa) e só afirma efeito com 20+ manchetes e |t| ≥ 2.
- **Cérebro**: 3 fatores novos — horário que costuma subir no semestre, posição na faixa de 6 meses e a última hora da moeda que costuma puxar. Horário e "quem puxa" são estimados só com dados anteriores aos 7 dias do backtest (sem olhar o futuro). Os pesos antigos foram mantidos; os fatores novos começam em 0 e são aprendidos no próximo estudo.
- **Memória dos estudos**: cada estudo de cada robô vira evento `estudo-robo` e o estudo do semestre de cada moeda vira `estudo-mercado` a cada 6 h (com lição para os robôs daquela moeda). O livro não apaga nada; a consulta padrão mostra 6 meses.
- APIs: `/api/inteligencia` (todas) e `/api/inteligencia?m=BTC`; `/api/estudos?robo=leo&tipo=estudo-robo|estudo-mercado|noticia-efeito|versao-estrategia&dias=182`.
- Site: na ficha do robô, "Semestre de <moeda>" e quantos estudos dele estão guardados.

## Teste de 6 meses no estudo (dezembro/2026)

A maior diferença medida entre backtest e ao vivo (70% contra 38%) vinha de regras ajustadas a só 7 dias. Agora, além do walk-forward de 7 dias em velas de 1 min, cada regra também é testada nos **últimos 6 meses em velas de 1 hora** (`src/inteligencia.mjs` → `indicadoresHora`, usados por `avaliar` em `src/estudo.mjs`). É um teste mais duro e mais longo: a mesma lógica da regra rodando sobre o semestre inteiro. O resultado (`ret6m`, `trades6m`, `acerto6m`) entra no livro (evento `estudo-robo`), aparece na ficha do robô e dá um empurrão pequeno na nota (`PESO_6M`, padrão 0,12), premiando a regra que aguenta o semestre, não só a semana. Não é gate rígido: regra sem 6 meses de dados (mercado novo) não é penalizada.

## Confluência de ouro: Túnel de Vegas e Supertrend (dezembro/2026)

Estudando um robô-modelo de XAUUSD (um Expert Advisor de MT5, compilado e protegido — **não** foi descompilado nem copiado; a proteção dele não foi violada e **nada de martingale/grid foi importado**, por ser justamente o que as regras do projeto proíbem), aproveitamos só as ideias **públicas** de indicadores que ele usa, testadas no nosso sistema com o rigor normal:

- **Túnel de Vegas** (`vegas`): duas EMAs formam um túnel; compra com o preço acima do túnel e o túnel subindo, sai quando perde a EMA lenta. Método clássico em ouro.
- **Supertrend** (`supertrend`): banda de ATR que acompanha a tendência e inverte quando o preço fecha do outro lado (cobre o Half Trend / HiLo "escada" do modelo). Estado calculado uma vez por série e guardado em cache.

Liberadas para os estilos tendência, lento e livre. Continuam valendo o filtro de tendência maior (não compra contra a tendência), o alvo/stop por volatilidade e o teste de 6 meses. Só viram titular passando no rigor, como qualquer outra regra.


## 3D mais bonito, sem pesar (dezembro/2026)

Mantendo a leveza pedida: mapa de ambiente (reflexos) gerado uma vez a partir do próprio céu noturno (PMREM), então vidro, metal, ouro e telas ganham brilho real sem nenhuma textura pesada; sombras suaves (PCFSoft) e exposição um pouco maior. Tudo isso é **pulado em aparelhos fracos** (poucos núcleos ou tela pequena), que continuam com o modo leve de antes.

## Confluência na entrada: acertar mais operando menos (dezembro/2026)

Para elevar a taxa de acerto do que usa o dinheiro da conta, uma entrada **titular/provisória** só acontece quando várias confirmações independentes concordam (`QUAL.confluenciaMin`, padrão 2; `src/operar.mjs` → `confluencia`):

1. **Tendência maior a favor** (preço acima da média longa e subindo);
2. **Contexto de 6 meses** favorável (não comprar no topo da faixa do semestre nem em horário historicamente ruim — usa `inteligencia.contexto`);
3. **Cérebro acima de 50%**;
4. **Última hora em alta**.

Conta só as confirmações aplicáveis (cérebro sem treino não conta). Quando faltam confirmações, o robô **não gasta** o dinheiro da conta e registra o motivo no livro (`decisao-nao-operar`). O **treino continua operando à vontade** (não passa por este filtro), para não parar de juntar evidência. Ajustável no Gerenciador; `confluenciaMin=0` desliga.

## Estratégia institucional: varredura de liquidez (dezembro/2026)

Família nova `liquidez` (`src/estrategias.mjs`), do conceito público de "dinheiro institucional" (smart money): o preço **fura a mínima das últimas velas** (varre os stops de quem estava protegido embaixo) e **fecha de volta acima dela** — sinal de que os grandes compraram na ponta vendedora. Compra na recuperação e sai se perder a mínima recente. Só compra (à vista), sem martingale. Liberada nos estilos reversão, defesa e livre. Passa pelo mesmo rigor, teste de 6 meses e confluência das outras — só vira titular se provar que funciona. Não é promessa de ganho: é mais uma hipótese que o estudo testa e adota só se aguentar fora da amostra.
