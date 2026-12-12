#!/bin/bash
set -eu
export SALA_REV=$(basename "$(readlink -f /opt/sala/atual)")
export DADOS_DIR=/root/sala-ao-vivo/dados EXIGIR_ESTADO=1
exec /usr/bin/node --max-old-space-size=512 /opt/sala/atual/servidor.mjs
