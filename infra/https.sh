#!/usr/bin/env bash
# HTTPS (cadeado) para a sala: instala o Caddy uma única vez e o deixa na frente do servidor Node.
# Chamado pelo atualizar.sh a cada execução; se já estiver tudo certo, sai na hora.
# Domínio: variável HTTPS_DOMINIO no config.env (padrão salaaovivo.duckdns.org). HTTPS_DOMINIO=nao desliga.
# O endereço http:// atual continua funcionando como antes. Resultado em dados/https-status.txt.
cd "$(dirname "$0")/.."
DIR=$(pwd)
DOMINIO=$(grep -E '^HTTPS_DOMINIO=' config.env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"'"'"' ')
DOMINIO=${DOMINIO:-salaaovivo.duckdns.org}
[ "$DOMINIO" = "nao" ] && exit 0
PORTA=$(grep -E '^PORTA=' config.env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"'"'"' ')
PORTA=${PORTA:-3000}
STATUS="$DIR/dados/https-status.txt"; mkdir -p "$DIR/dados"
MARCA="/etc/caddy-sala/configurado-$DOMINIO-$PORTA"
if [ -f "$MARCA" ] && systemctl is-active --quiet caddy-sala; then exit 0; fi
registrar() { echo "$(date -u +%FT%TZ) $*" >> "$STATUS"; echo "HTTPS: $*"; }
registrar "configurando HTTPS para $DOMINIO -> 127.0.0.1:$PORTA"
if ! command -v caddy >/dev/null && [ ! -x /usr/local/bin/caddy ]; then
  case "$(uname -m)" in aarch64|arm64) ARQ=arm64 ;; *) ARQ=amd64 ;; esac
  if ! curl -fsSL --max-time 180 -o /tmp/caddy.novo "https://caddyserver.com/api/download?os=linux&arch=$ARQ"; then registrar "ERRO: não consegui baixar o Caddy"; exit 0; fi
  chmod +x /tmp/caddy.novo
  if ! /tmp/caddy.novo version >/dev/null 2>&1; then registrar "ERRO: binário do Caddy inválido"; rm -f /tmp/caddy.novo; exit 0; fi
  mv /tmp/caddy.novo /usr/local/bin/caddy
fi
CADDY=$(command -v caddy || echo /usr/local/bin/caddy)
mkdir -p /etc/caddy-sala /var/lib/caddy-sala
# a porta 80 é do servidor Node; o certificado é emitido pelo desafio TLS-ALPN na porta 443
cat > /etc/caddy-sala/Caddyfile <<CFG
{
	http_port 8089
	https_port 443
}
$DOMINIO {
	tls {
		issuer acme {
			disable_http_challenge
		}
	}
	reverse_proxy 127.0.0.1:$PORTA
}
CFG
if ! "$CADDY" validate --config /etc/caddy-sala/Caddyfile --adapter caddyfile >/dev/null 2>&1; then registrar "ERRO: configuração do Caddy inválida"; exit 0; fi
cat > /etc/systemd/system/caddy-sala.service <<SVC
[Unit]
Description=HTTPS da Sala de Operacoes (Caddy)
After=network-online.target
Wants=network-online.target

[Service]
Environment=HOME=/var/lib/caddy-sala XDG_DATA_HOME=/var/lib/caddy-sala XDG_CONFIG_HOME=/var/lib/caddy-sala
ExecStart=$CADDY run --config /etc/caddy-sala/Caddyfile --adapter caddyfile
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
SVC
if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q "Status: active"; then ufw allow 443/tcp >/dev/null 2>&1 || true; fi
systemctl daemon-reload
systemctl enable caddy-sala >/dev/null 2>&1
systemctl restart caddy-sala
sleep 3
if systemctl is-active --quiet caddy-sala; then touch "$MARCA"; registrar "OK: Caddy ativo em https://$DOMINIO (certificado pode levar 1-2 min na primeira vez)"
else registrar "ERRO: Caddy não iniciou: $(journalctl -u caddy-sala -n 3 --no-pager 2>/dev/null | tr '\n' ' ' | cut -c1-400)"; fi
exit 0
