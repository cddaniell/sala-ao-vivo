# Sala de Operações — ao vivo

15 operadores virtuais (pessoas de terno num escritório 3D) negociam **Bitcoin, Ethereum e ouro (XAUUSD)** com **dinheiro fictício** (US$ 1.000 cada). Eles ficam em 4 andares de um prédio:

| Andar | Mesa | Operadores |
|---|---|---|
| 01 | Bitcoin | Turbo (tendência), Zen (paciente), Escudo (defesa), Pulso (scalper) |
| 02 | Ethereum | Faísca (caça quedas), Rocha (lento), Vela (scalper), Âncora (defesa) |
| 03 | Ouro (XAUUSD) | Midas (tendência), Garimpo (caça quedas), Cofre (defesa), Lingote (scalper) |
| 04 | Laboratório | Nova, Atlas e Eco: podem trocar de mercado e de estratégia |

Nenhuma ordem vai para corretora. É treino e estudo.

## O site

- **Escritório**: o andar em 3D isométrico, com cada operador sentado à mesa (notebook e monitor com o gráfico do mercado dele). Em cima da cabeça de cada um fica um **balão com o lucro ou a perda da operação em aberto** (em US$ e %). Quando ele compra, o balão pisca em dourado. Quando fecha, mostra o resultado e a pessoa comemora ou lamenta. Também tem o telão do andar, o painel de mercado, a estante e a cidade pela janela.
- **Prédio**: os 4 andares de vidro com a cobertura e a cidade em volta. Toque num andar para entrar.
- Resumo da sala, andares, placar, ficha de cada operador (regra atual, carteira, obras em que a regra se baseia), **cérebro** (o peso que ele dá a cada situação e o que aprendeu), últimas operações, lições, hall da fama, estratégias que vêm funcionando, calendário econômico, humor das notícias, **biblioteca** e diário.

## Como os operadores aprendem

1. **8 famílias de estratégia**, cada uma tirada da literatura: tendência (média móvel), reversão à média, cruzamento de médias (MACD), RSI de Wilder, Bandas de Bollinger, rompimento de Donchian (Tartarugas), momentum de série temporal e canal de Keltner. Cada operador tem um estilo que limita quais famílias e quanto risco ele pode usar.
2. **Estudo de hora em hora** (algoritmo genético, Holland 1975): cada operador testa 48 variações da própria regra em até ~3 dias de velas de 1 minuto. Mistura ideias do líder do andar e do **hall da fama**, que guarda as melhores regras já encontradas em cada mercado e é reavaliado a cada estudo.
3. **Validação fora da amostra** (walk-forward, Pardo 2008): o histórico é dividido em 3 trechos, e uma regra nova só é aceita se melhorar nos trechos que ela não viu. Taxa de 0,1% em todos os testes, e penalidade para queda do patrimônio e para regras com poucas operações.
4. **Cérebro** (meta-labeling, López de Prado 2018): uma regressão logística por operador estima a chance de cada sinal dar lucro, olhando RSI, distância da média, tendência, volatilidade, humor das notícias, horário, alta recente e calendário. Ele é treinado com as operações simuladas, com as reais do próprio operador (pesam 3x) e com as dos colegas do mesmo mercado. Abaixo da confiança mínima, ele **veta a entrada**.
5. **Aprende na hora com cada operação real**: ao fechar uma operação, o cérebro corrige os pesos com o resultado. A operação vai para a memória (até 600 por operador e 3.000 por mercado) e vira lição.
6. **Sorteio de Thompson** (1933): as famílias que vêm acertando mais são testadas com mais frequência. O placar antigo vai sendo esquecido aos poucos, porque o mercado muda (Lo 2017).
7. **Biblioteca**: 64 obras clássicas e modernas (de Dow e Livermore a López de Prado), cada uma ligada a uma regra ou a um cuidado concreto no código. A cada 12 horas os operadores leem os artigos mais novos de finanças quantitativas do **arXiv** (acesso aberto). As estratégias com mais estudos recentes ganham mais chances de serem testadas.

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
src/web.mjs           site, estado em JSON e eventos ao vivo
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

A ferramenta de implantação da Hostinger só aceita projetos **Docker Compose com imagens públicas**. O `docker-compose.yml` deste repositório usa só a imagem pública `node:22-alpine`, sem build:

1. Ao ligar, o contêiner baixa o código deste repositório do GitHub (ramo `main`), confere se não há erro e liga a sala na porta 80.
2. A cada 2 minutos ele confere o GitHub. Se houver versão nova, baixa, testa e reinicia sozinho.
3. Carteiras, memória e cérebros ficam no volume `dados` e sobrevivem às atualizações.

No painel da Hostinger: **VPS → Gerenciador Docker → Compose → Implantar a partir de URL** com `https://github.com/cddaniell/sala-ao-vivo` (ou peça ao Agente para implantar o `docker-compose.yml` deste repositório). Depois abra `http://IP-DA-VPS`. Para ligar a IA das notícias, preencha `GEMINI_API_KEY` no `docker-compose.yml` (ou nas variáveis do projeto no painel).

Ver os logs: `docker logs -f sala-de-operacoes`.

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

## Rodar no seu computador

1. Instale o Node.js 22 ou mais novo: https://nodejs.org
2. Windows: dois cliques em `iniciar-windows.bat`. Mac: dois cliques em `iniciar-mac.command`.
3. Abre em http://localhost:3000.

Para testar sem internet, use preços simulados: `SIMULAR=1 node servidor.mjs`.

## Ajustes

Em `src/config.mjs` ficam o dinheiro inicial, a taxa, os tempos de decisão, notícias e estudo, o tamanho da memória, os operadores e os limites de cada estilo.

## Avisos

- O site fica aberto para quem tiver o endereço. Ele só mostra informações: ninguém consegue mexer nos operadores por ele.
- Resultado em simulação não garante resultado real, e regras que funcionaram no passado podem parar de funcionar. Não ligue isso a dinheiro de verdade sem entender os riscos.
