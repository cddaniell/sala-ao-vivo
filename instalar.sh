#!/usr/bin/env bash
# Instala a Sala de Operações numa VPS Ubuntu/Debian, deixa rodando 24 h
# e liga a atualização automática pelo GitHub (confere a cada 2 minutos).
# Uso, de dentro da pasta clonada do GitHub:  sudo bash instalar.sh
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
echo ">> Conferindo o Node.js e o git..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y >/dev/null && apt-get install -y curl ca-certificates git xz-utils >/dev/null
versao_node() { command -v node >/dev/null && node -p 'process.versions.node.split(".")[0]' || echo 0; }
# 1º tenta o Node.js do próprio Ubuntu; 2º o NodeSource; 3º o binário oficial do nodejs.org
if [ "$(versao_node)" -lt 22 ]; then apt-get install -y nodejs >/dev/null 2>&1 || true; fi
if [ "$(versao_node)" -lt 22 ]; then (curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs) >/dev/null 2>&1 || true; fi
if [ "$(versao_node)" -lt 22 ]; then
  echo ">> Baixando o Node.js 22 oficial..."
  case "$(uname -m)" in aarch64|arm64) ARQ=arm64 ;; *) ARQ=x64 ;; esac
  V=$(curl -fsSL https://nodejs.org/dist/latest-v22.x/ | grep -o "node-v22[0-9.]*-linux-$ARQ.tar.xz" | head -1)
  curl -fsSL "https://nodejs.org/dist/latest-v22.x/$V" | tar -xJ -C /usr/local --strip-components=1
  hash -r
fi
echo "   Node.js $(node -v)"
# VPS pequena (1 GB): cria 1 GB de swap como reserva contra picos de memória
if [ ! -f /swapfile ] && [ "$(free -m | awk '/Swap/{print $2}')" -lt 512 ]; then
  echo ">> Criando 1 GB de swap..."
  (fallocate -l 1G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=1024) 2>/dev/null && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab || true
fi
[ -f "$DIR/config.env" ] || cp "$DIR/config.exemplo.env" "$DIR/config.env"
git config --global --add safe.directory "$DIR"

echo ">> Criando o serviço dos robôs..."
cat > /etc/systemd/system/sala-dos-robos.service <<SVC
[Unit]
Description=Sala de Operacoes (operadores virtuais)
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=$DIR
EnvironmentFile=$DIR/config.env
ExecStart=$(command -v node) --max-old-space-size=512 $DIR/servidor.mjs
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
SVC

echo ">> Ligando a atualização automática pelo GitHub..."
cat > /etc/systemd/system/sala-dos-robos-atualizar.service <<SVC
[Unit]
Description=Atualiza a Sala dos Robos pelo GitHub

[Service]
Type=oneshot
ExecStart=/bin/bash $DIR/atualizar.sh
SVC
cat > /etc/systemd/system/sala-dos-robos-atualizar.timer <<SVC
[Unit]
Description=Confere atualizacoes da Sala dos Robos a cada 2 minutos

[Timer]
OnBootSec=1min
OnUnitActiveSec=2min

[Install]
WantedBy=timers.target
SVC

systemctl daemon-reload
systemctl enable sala-dos-robos sala-dos-robos-atualizar.timer >/dev/null
systemctl restart sala-dos-robos
systemctl start sala-dos-robos-atualizar.timer
if command -v ufw >/dev/null; then ufw allow 80/tcp >/dev/null || true; fi
sleep 3
IP=$(curl -s --max-time 5 https://api.ipify.org || hostname -I | awk '{print $1}')
echo
echo "Pronto! A sala está no ar em: http://$IP"
echo "Atualização automática: ligada (confere o GitHub a cada 2 minutos)."
echo "Ver os robôs:           journalctl -u sala-dos-robos -f"
echo "Ver as atualizações:    journalctl -u sala-dos-robos-atualizar -n 20"
