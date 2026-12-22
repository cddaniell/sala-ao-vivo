# Rodar o robô de cripto no seu VPS Linux (demo/testnet)

Este robô roda **24h num Linux**, sem Windows e sem o seu PC. A "conta demo" é a
**Binance Spot Testnet** (API real, saldo fake). Dinheiro real só depois, com trava.

> Importante: a demo (testnet) usa **chaves próprias de testnet**, diferentes da
> sua conta real. São dois conjuntos de chave; trocar de demo para real é só mudar
> a configuração (e destravar o modo live de propósito).

## 1. Criar a conta demo (testnet) — grátis

1. Abra **https://testnet.binance.vision** e entre (login com GitHub).
2. Em **Generate HMAC_SHA256 Key**, gere uma **API Key** e uma **Secret Key**.
3. Guarde as duas. A testnet já vem com saldo fake (USDT) para operar.

> A secret aparece **uma vez**. Não cole essas chaves no chat — elas vão como
> variáveis de ambiente no servidor (passos abaixo).

## 2. No VPS: baixar o código e preparar o Python

```bash
# requer git e python3 (3.10+). Sem dependências externas — só a biblioteca padrão.
git clone https://github.com/cddaniell/sala-ao-vivo.git
cd sala-ao-vivo/engine
git checkout reconstrucao/ai-trading-engine-v3
python3 -m pytest -q        # opcional: confirma que tudo passa (53 testes)
```

## 3. Configurar as chaves (sem expor no chat)

```bash
export SALA_MODE=testnet
export BINANCE_API_KEY="...sua api key de TESTNET..."
export BINANCE_API_SECRET="...sua secret de TESTNET..."
export SALA_RISK_PCT=1.0        # risco por operação (%)
export SALA_EQUITY=1000         # saldo virtual: opera/mede como US$ 1.000 (testnet dá moedas de brinde)
export SALA_INTERVAL=60         # segundos entre leituras
```

## 4. Testar um ciclo e depois rodar contínuo

```bash
SALA_RUN_ONCE=1 python3 run_bot.py     # roda UM ciclo e sai (teste)
python3 run_bot.py                      # roda 24h (Ctrl+C para parar)
```

## 5. Deixar rodando 24h (serviço systemd)

Crie `/etc/systemd/system/sala-robo.service` (ajuste caminho/usuário):

```ini
[Unit]
Description=Sala ao Vivo - robo cripto (testnet)
After=network-online.target

[Service]
WorkingDirectory=/home/SEU_USUARIO/sala-ao-vivo/engine
Environment=SALA_MODE=testnet
Environment=BINANCE_API_KEY=...
Environment=BINANCE_API_SECRET=...
Environment=SALA_RISK_PCT=1.0
Environment=SALA_EQUITY=1000
Environment=SALA_INTERVAL=60
ExecStart=/usr/bin/python3 -u run_bot.py
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now sala-robo
journalctl -u sala-robo -f     # acompanhar os logs ao vivo
```

## Painel web (acompanhar pelo navegador)

Defina a porta e o robô serve uma página só-leitura (patrimônio, retorno, trades,
posições). Acesse em `http://SEU_IP:8080`.

```bash
echo 'SALA_PANEL=8080' >> /root/sala-robo.env
systemctl restart sala-robo
hostname -I | awk '{print $1}'        # mostra o IP do VPS p/ montar o link
# se não abrir e o firewall estiver ativo: ufw allow 8080
```

A página não expõe chaves nem comanda o robô. É pública (quem tiver o link vê os
números da demo) — para restringir depois, use firewall por IP ou um proxy com senha.

## Memória permanente e limpeza

- O robô salva o estado (posições abertas, stops/alvos, resultado acumulado) em
  `~/sala-robo-estado.json` a cada ciclo. Ao reiniciar, **retoma de onde parou** —
  não esquece posições abertas. Mude o caminho com `SALA_STATE` se quiser.
- Para começar o teste do zero (vender tudo para USDT e limpar posições soltas):
  ```bash
  systemctl stop sala-robo
  set -a; . /root/sala-robo.env; set +a
  python3 flatten.py          # vende todo saldo != USDT de volta para USDT
  rm -f ~/sala-robo-estado.json
  systemctl start sala-robo
  ```

## Segurança / limites (reforço das regras do projeto)

- **Demo por padrão.** Dinheiro real exige DOIS gestos deliberados:
  `SALA_MODE=live` **e** `SALA_LIVE_OK=EU_AUTORIZO`. Sem os dois, o robô recusa.
- **Kill switch:** `SALA_KILL=1` bloqueia novas entradas; saídas nunca são bloqueadas.
- O **Motor de Risco** corta a operação quando a perda do dia/semana estoura, exige
  stop, relação ganho:risco mínima, limite de posições e tamanho pelo risco.
- `min_notional` da Binance: ordens muito pequenas podem ser recusadas pela própria
  corretora — isso aparece no log como recusa honesta, não é travamento.
- Nada de martingale: o robô não aumenta risco para recuperar prejuízo.
```
