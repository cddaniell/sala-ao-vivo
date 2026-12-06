#!/usr/bin/env bash
# Chamado pela VPS a cada 2 minutos: se houver versão nova no GitHub, baixa e reinicia.
# Os dados dos robôs (pasta dados/) e o config.env nunca são apagados.
set -e
cd "$(dirname "$0")"
# HTTPS: instala/confere o Caddy (sai na hora se já estiver configurado; nunca impede a atualização)
[ -f infra/https.sh ] && bash infra/https.sh || true
git fetch --quiet origin
RAMO=$(git rev-parse --abbrev-ref HEAD)
if [ "$(git rev-parse HEAD)" = "$(git rev-parse "origin/$RAMO")" ]; then exit 0; fi
echo "Versão nova encontrada: $(git log -1 --format=%s "origin/$RAMO")"
# confere a sintaxe de todos os arquivos .mjs da versão nova antes de trocar
TESTE=$(mktemp -d)
git archive "origin/$RAMO" | tar -x -C "$TESTE"
for f in "$TESTE"/servidor.mjs "$TESTE"/src/*.mjs; do
  [ -f "$f" ] || continue
  if ! node --check "$f"; then echo "Código novo com erro em $(basename "$f"): mantive a versão atual."; rm -rf "$TESTE"; exit 1; fi
done
rm -rf "$TESTE"
git reset --hard --quiet "origin/$RAMO"
systemctl restart sala-dos-robos
echo "Atualizado e reiniciado."
