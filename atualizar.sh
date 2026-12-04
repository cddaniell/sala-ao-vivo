#!/usr/bin/env bash
# Chamado pela VPS a cada 2 minutos: se houver versão nova no GitHub, baixa e reinicia.
# Os dados dos robôs (pasta dados/) e o config.env nunca são apagados.
set -e
cd "$(dirname "$0")"
git fetch --quiet origin
RAMO=$(git rev-parse --abbrev-ref HEAD)
if [ "$(git rev-parse HEAD)" = "$(git rev-parse "origin/$RAMO")" ]; then exit 0; fi
echo "Versão nova encontrada: $(git log -1 --format=%s "origin/$RAMO")"
git show "origin/$RAMO:servidor.mjs" > /tmp/sala-teste.mjs
if ! node --check /tmp/sala-teste.mjs; then echo "Código novo com erro de sintaxe: mantive a versão atual."; exit 1; fi
git reset --hard --quiet "origin/$RAMO"
systemctl restart sala-dos-robos
echo "Atualizado e reiniciado."
