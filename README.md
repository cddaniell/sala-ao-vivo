# Escritório dos Robôs — ao vivo

15 robôs operam **Bitcoin, Ethereum e ouro (XAUUSD)** com **dinheiro fictício** (US$ 1.000 cada), divididos em 4 andares de um prédio:

| Andar | Mesa | Robôs |
|---|---|---|
| 01 | Bitcoin | Turbo (tendência), Zen (paciente), Escudo (defesa), Pulso (scalper) |
| 02 | Ethereum | Faísca (caça quedas), Rocha (lento), Vela (scalper), Âncora (defesa) |
| 03 | Ouro (XAUUSD) | Midas (tendência), Garimpo (caça quedas), Cofre (defesa), Lingote (scalper) |
| 04 | Laboratório | Nova, Atlas e Eco: podem trocar de mercado conforme o que funcionar |

O que eles fazem:

- **Preço em tempo real** da Coinbase, decisão a cada 2 segundos. O ouro vem do PAXG, moeda lastreada em ouro físico que acompanha o XAUUSD.
- **Notícias** a cada 3 minutos (cripto, ouro, Fed, juros, inflação, regulação). Cada notícia ganha nota de −1 a +1 e forma o "humor" de cada mercado.
- **Calendário econômico** (Forex Factory): robôs com "pausa no calendário" saem e ficam de fora de 10 min antes até 20 min depois de eventos fortes dos EUA (Fed, inflação, payroll). O Cofre, o Escudo e o Âncora sempre respeitam.
- **Estudo a cada hora**: cada robô testa 40 variações da própria regra no histórico de preço, notícias e eventos que foi juntando, e pega ideias do melhor do próprio andar. O Laboratório aprende com o melhor do prédio.

O site tem duas visões, como uma sala de operações:

- **Escritório**: um andar em 3D isométrico com neon, os robôs digitando nas mesas, telões com o resultado do andar, placar flutuando sobre cada robô e balões quando compram ou vendem.
- **Prédio**: os 4 andares com a cobertura, cidade ao fundo e a lista de andares com quantos robôs estão operando ou aguardando. Toque num andar para entrar.

E mais: resultado do dia (fechado, aberto ou ambos), mensagem do tipo "Ontem fechou em…", gráfico de resultado por dia, placar completo, ficha e lições de cada robô, calendário, humor das notícias e diário.

Nenhuma ordem vai para corretora. É treino e estudo.

## Onde deixar rodando

O programa precisa ficar ligado 24 horas. Hospedagem comum de site não serve: precisa de uma **VPS** (servidor virtual).

| Opção | Custo | Observação |
|---|---|---|
| Hostinger VPS KVM 1 | cerca de R$ 30/mês no plano de 24 meses | Mais fácil. Tem servidor em São Paulo e terminal no próprio navegador. Sobra muita capacidade. |
| Oracle Cloud "Always Free" | grátis | Pede cartão no cadastro e a configuração é mais chata (liberar a porta 80 na "Security List" e no firewall do Ubuntu). Às vezes falta vaga para criar a máquina. |
| Seu computador | grátis | Só funciona enquanto ele estiver ligado e sem hibernar. |

Qualquer VPS com Ubuntu e 1 GB de memória ou mais dá conta.

## Instalar numa VPS (Hostinger ou outra)

1. Contrate a VPS com **Ubuntu 24.04**.
2. Este projeto fica num repositório do GitHub. É de lá que a VPS baixa as atualizações.
3. Abra o terminal da VPS (na Hostinger: painel da VPS → **Terminal do navegador**) e cole:
   ```
   git clone https://github.com/SEU-USUARIO/sala-ao-vivo.git
   cd sala-ao-vivo
   sudo bash instalar.sh
   ```
4. No fim aparece o endereço, algo como `http://123.45.67.89`. Abra no celular. Pronto.

O serviço volta sozinho se a VPS reiniciar ou se o programa travar.

## Atualização automática

A VPS confere o GitHub **a cada 2 minutos**. Quando aparece uma versão nova, ela baixa, testa se o código não tem erro e reinicia os robôs. O histórico, as carteiras e as lições ficam na pasta `dados/` e nunca são apagados por uma atualização, assim como o `config.env` (onde fica a chave do Gemini).

Comandos úteis no terminal da VPS:

- Ver os robôs trabalhando: `journalctl -u sala-dos-robos -f`
- Ver as últimas atualizações: `journalctl -u sala-dos-robos-atualizar -n 20`
- Reiniciar na mão: `sudo systemctl restart sala-dos-robos`
- Recomeçar os robôs do zero: `sudo rm ~/sala-ao-vivo/dados/estado.json && sudo systemctl restart sala-dos-robos`

## Ligar a IA para ler as notícias (opcional, grátis)

Sem IA, as notícias são avaliadas por palavras-chave (ex.: "plunge", "hack" e "queda" pesam para baixo; "rally", "approval" e "alta" pesam para cima). Funciona, mas erra ironia e contexto.

Com uma chave do Google Gemini, a IA lê cada manchete, dá a nota e escreve um resumo em português:

1. Crie a chave em https://aistudio.google.com/apikey **sem ativar faturamento**. Assim o Google nunca cobra: se passar do limite grátis, ele só recusa e o sistema usa palavras-chave até o limite voltar. A IA lê as notícias em lote a cada 30 minutos (umas 48 leituras por dia), o que cabe no plano grátis. Entre uma leitura e outra, as notícias novas são avaliadas por palavras-chave.
2. Na VPS: `nano ~/sala-ao-vivo/config.env`, cole a chave em `GEMINI_API_KEY=`, salve (Ctrl+O, Enter, Ctrl+X).
3. `sudo systemctl restart sala-dos-robos`

Se a chave falhar, o sistema volta sozinho para as palavras-chave.

## Rodar no seu computador

1. Instale o Node.js 22 ou mais novo: https://nodejs.org
2. Windows: dê dois cliques em `iniciar-windows.bat`. Mac: dê dois cliques em `iniciar-mac.command`.
3. Abre em http://localhost:3000. Para ver no celular na mesma rede Wi-Fi, use `http://IP-DO-COMPUTADOR:3000`.

## Ajustes

No início de `servidor.mjs`, no bloco `CFG`, dá para mudar o dinheiro inicial, a taxa, o tempo entre decisões, a frequência das notícias e do estudo. Os robôs e os limites de cada um ficam logo abaixo, em `ROBOS`.

## Avisos

- O site fica aberto para quem tiver o endereço. Ele só mostra informações, ninguém consegue mexer nos robôs por ele.
- Resultado em simulação não garante resultado real, e regras que funcionaram no passado podem parar de funcionar. Não ligue isso a dinheiro de verdade sem entender os riscos.
