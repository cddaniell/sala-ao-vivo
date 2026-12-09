# Prompt: Painel operacional (pausa por notícia, ficha completa, linha do dia, etapas e descanso)

## Contexto
A Sala de Operações (Node 22, ESM, sem dependências, SSE, livro imutável em node:sqlite, só paper trading) já tem:
- o prédio 3D com as salas por mercado;
- a ficha do robô;
- a pausa por calendário, mas só como gene de cada robô (`g.pausa`);
- a escalação: até 10 titulares, os demais em treino virtual, com o rigor de aprovação;
- a barra lateral com as salas e os valores.

Um painel público de robôs no Instagram mostrou cinco recursos que valem a pena. Este prompt implementa a ideia de cada um com nomes e visual próprios, sem copiar marca, personagens ou o layout dele, e melhora cada um.

## Regras que não mudam
1. Nada de dinheiro real nem de integração com corretora. Não simular contas reais nem "mesas proprietárias" que não existem.
2. Não criar dados fictícios para preencher painel. Se um dado não existe, mostrar "sem dado" e dizer por quê.
3. Não alterar estratégias, genes nem o rigor. Sair de uma posição nunca é bloqueado.
4. Toda liberação manual exige o token de administração, um motivo, e vira evento no livro.
5. Não quebrar o que existe: SSE, Central, escalação, treino, testes atuais (37) e o histórico salvo.
6. Toda proteção nova pode ser desligada por variável de ambiente e fica ligada por padrão.

## 1. Pausa por notícia para a sala inteira (src/pausa.mjs)

**Objetivo**
Hoje só os robôs com o gene `pausa ≥ 0,5` respeitam evento forte. O pedido é uma proteção central: um agente que lê o calendário, pausa as **entradas novas** dos mercados afetados e solta sozinho no horário.

**Regras**
- `CFG.pausaNoticia` vem de `PAUSA_NOTICIA` (padrão ligado; `0` desliga). A janela vai de `PAUSA_ANTES_MIN` (10) antes até `PAUSA_DEPOIS_MIN` (20) depois do evento, a mesma de `eventoForte`.
- Só evento de impacto **alto** dos **EUA** dispara a pausa. Ela vale para todos os mercados, porque todos são cotados em dólar (BTC, ETH, SOL, DOGE, BNB e ouro via PAXG).
- Eventos altos de outros países aparecem como "atenção" e **não pausam**: não há evidência de efeito neles.
- O estado é calculado por `estadoPausa(agora)`. Campos:
  - `ligada`, `ativa`, `evento {titulo, pais, t}`, `inicio`, `ate`, `mercados`;
  - `proxima {titulo, t, emMin}` (próximo evento alto dos EUA em até 6 h);
  - `calendario {ok, idadeMin}`;
  - `liberada {ate, ator, motivo}`.
- **Efeito no motor (`operar.decidir`)**, enquanto `ativa` e não `liberada`:
  - nenhuma entrada nova. Isso vale para titular, treino virtual e sinal de observação. O treino precisa espelhar o titular, senão o registro ao vivo fica desigual;
  - a atividade vira `noticias` com o texto "pausado pela notícia: TÍTULO até HH:MM";
  - posição aberta segue com as próprias regras de saída, inclusive o gene `pausa`.
- **Calendário velho ou indisponível**: nunca pausar às cegas. O estado mostra "sem calendário: a proteção não consegue agir" e grava um alerta uma vez. `S.calendarioT` guarda a hora da última busca boa; acima de 26 h conta como velho.
- **Livro**: o evento `pausa-noticia` registra o início (com evento, janela e mercados) e o evento `pausa-noticia-fim` registra o fim. No diário: "Pausa por notícia: X. Entradas novas paradas até HH:MM; posições abertas seguem."
- **Liberação manual (equivalente honesto ao "estou operando à mão")**:
  - `POST /api/admin/pausa-noticia` com `{liberar: true, motivo}` exige o token e um motivo de pelo menos 5 caracteres;
  - a liberação vale só até o fim da pausa atual;
  - `{liberar: false}` desfaz a liberação;
  - as duas viram evento `pausa-noticia-liberada` / `pausa-noticia-reativada`.
- **Leitura**: o estado vai no `resumo()` como `pausaNoticia` e em `GET /api/central/pausa-noticia`.

**Melhorias sobre o original**
- Aviso prévio: o banner mostra "próxima pausa em N min" quando faltam até 60 min.
- Idade do calendário sempre visível.
- Contagem regressiva até o fim da pausa.
- Lista de quem tem posição aberta durante a pausa.

## 2. Ficha completa do robô

**Servidor (`src/painel.mjs`)**
`resultadosPorRobo()` lê o livro com cache de 60 s. Usa operações dos últimos 31 dias, só as não importadas, por robô:
- `dia`: data de saída no fuso de Brasília = hoje;
- `semana`: últimos 7 dias corridos;
- `mes`: últimos 30 dias;
- `n30`, `acerto30`;
- `piorQueda30`: maior queda do resultado acumulado, em US$ (função pura `piorQueda(lista)`).

`desdeInicio` = patrimônio − capital inicial (inclui o que está em aberto).

**No `resumo()` de cada robô**
- `resultados`;
- `etapa` (item 4);
- `faltaTitular`: os motivos de `avaliarRobo`;
- `vivo`: já existe;
- `atividadeT`: hora da última mudança de atividade;
- `precoIdadeS`: segundos desde o último preço do mercado do robô;
- `porqueEntrou`: a justificativa da posição aberta.

**Na ficha (site)**
- Bloco "Resultado": Hoje, 7 dias, 30 dias, Desde o início, Operações (30 d), Acerto (30 d), Pior queda (30 d).
- "Última decisão" com a idade ("há 12 s").
- "Preço de N s atrás". Acima de 120 s, mostrar em vermelho "sem sinal".
- "Por que entrou", quando há posição.
- "Etapa" com o que falta para virar titular, com barra de progresso das operações ao vivo (n / 10).

**Honestidade**
Abaixo de 30 operações, a ficha avisa "amostra pequena: o resultado ainda não prova nada", porque 2 operações com 100% de acerto não provam nada.

## 3. Linha do dia por sala
Tabela "Linha do dia" no topo da seção Salas. Colunas:
- Sala;
- Fechado hoje (o `a.hoje` que já existe);
- Em aberto;
- Operações hoje e acerto hoje (somados dos robôs da sala);
- Titulares/robôs.

A última linha mostra o total do escritório. Os valores são os mesmos da barra lateral, sem cálculo paralelo. A tabela atualiza a cada estado SSE. As cores verde e vermelho seguem as classes `up`/`dn` que já existem.

## 4. Etapas do robô
Pipeline explícito, calculado no servidor por `etapaDe(robo, avaliacao, controle)`:

| Etapa | Condição |
|---|---|
| `laboratorio` | ainda sem estudo da versão ou backtest reprovado no rigor |
| `reserva` | backtest aprovado; provando ao vivo em treino virtual |
| `titular` | escalado; opera com o dinheiro simulado da conta |
| `observacao` | estado administrativo |
| `pausado` | estado administrativo ou freio |
| `desativado` | estado administrativo |

Com `TITULARES=0`, todos são `titular`.

**Painel "Etapas"** (seção nova "Etapas" na página principal, com link no menu de seções):
- uma coluna por etapa, na ordem Laboratório → Reserva → Titulares, e uma coluna "Fora" para observação, pausado e desativado;
- em cada robô: nome, sala, motivo principal que falta e progresso ao vivo.

**No 3D**: o selo do balão passa de 2 estados (★ / treino) para 4 (★ titular / reserva / lab / fora).

**Por que os robôs não mudam de sala**: no 3D, a sala é o mercado. Trocar o robô de andar quebraria a leitura do prédio e o histórico por sala. A etapa aparece como selo e no painel. Mudança de etapa para titular já vira evento `escalacao` no livro.

## 5. Descanso e TV quando não há o que fazer
Os mercados daqui são 24/7, então "mercado fechado" não se aplica. O equivalente honesto:
- Durante a pausa por notícia, os robôs sem posição ficam com a atividade `noticias`. O 3D já os leva ao lounge, para a TV.
- A TV do lounge mostra a faixa da pausa (título e "até HH:MM") acima das manchetes.
- O balão mostra "pausado pela notícia" no lugar de "vendo notícias".
- Banner no palco 3D (`#pausaBanner`), com 3 estados:
  - laranja e listrado: pausa ativa;
  - amarelo discreto: aviso prévio;
  - cinza: sem calendário.
- Botão "Liberar (admin)" leva à Central. O token nunca é pedido na página pública.

## Testes (`testes/painel.test.mjs`, sem internet)
- `estadoPausa`:
  - ativa dentro da janela de um evento alto dos EUA;
  - inativa fora da janela;
  - evento alto de outro país não pausa;
  - `PAUSA_NOTICIA=0` desliga;
  - calendário vazio devolve `calendario.ok=false` e não pausa;
  - `proxima` em minutos.
- Liberação: sem motivo dá erro; com motivo fica liberada até `ate`; a liberação expira quando a pausa acaba.
- `piorQueda([+5, -3, -4, +2, -6])` = 11; lista vazia = 0.
- `etapaDe`: os 6 casos e `TITULARES=0`.
- Os 37 testes atuais continuam passando.

## Entrega
1. `node --check` em todos os arquivos.
2. `node --test testes/*.test.mjs`.
3. Rodar local (`SIMULAR=1 PORTA=8099`) e conferir `/api/estado` (`pausaNoticia`, `etapa`, `resultados`) e `/api/central/pausa-noticia`.
4. Screenshot do painel.
5. README: seção "Painel operacional".
6. Commit, `git fetch origin main`, merge, push no branch de trabalho e no main (a VPS atualiza sozinha).
7. Conferir a VPS depois de 2 a 3 min.
8. Relatório: o que foi feito, o que não foi feito e por quê, e como desligar cada recurso.
