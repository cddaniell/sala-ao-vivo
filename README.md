# Sala dos Robôs ao Vivo

Seis robôs operam Bitcoin e Ethereum com **dinheiro fictício** (US$ 1.000 cada). Eles:

- **Veem o preço em tempo real**: recebem cada negócio da Coinbase na hora e decidem a cada 2 segundos.
- **Leem notícias** a cada 3 minutos (Cointelegraph, Decrypt e Google Notícias em inglês e português) sobre Bitcoin, Ethereum, Fed, juros, inflação, regulação, ETFs e ataques hacker. Cada notícia ganha uma nota de -1 (ruim) a +1 (boa), e isso forma o "humor" de cada moeda. Notícia boa deixa o robô mais disposto a comprar. Notícia muito ruim faz ele vender e ficar de fora.
- **Estudam sem parar**: a cada hora, cada um testa 40 versões da própria regra no histórico de preço e notícias que eles mesmos foram juntando, e pega ideias do colega que está indo melhor. Só troca de regra se a nova for melhor em dois trechos diferentes do histórico, para não aprender sorte. Quanto mais tempo ligado, mais histórico eles têm para estudar.

O site mostra a sala 3D com os robôs digitando, o placar de ganho e perda em cima de cada um, balões quando compram ou vendem, o humor das notícias, as notícias com a nota de cada uma, as regras atuais, as lições e o diário.

Nenhuma ordem vai para corretora. É treino e estudo.

## Os robôs

| Robô | Perfil | Notícias que acompanha |
|---|---|---|
| Turbo | Segue a tendência | Bitcoin |
| Zen | Paciente, longo prazo | Bitcoin, Ethereum e economia |
| Faísca | Caça quedas do Ethereum | Ethereum |
| Escudo | Gestor de risco, foge de notícia ruim | Economia e Bitcoin |
| Nova | Exploradora, testa ideias ousadas | Tudo |
| Rocha | Lento e firme | Economia e Ethereum |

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
