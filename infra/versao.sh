#!/bin/bash
# Executar da cópia já revisada, passando SHA completo aprovado, nunca HEAD remoto implícito.
set -Eeuo pipefail
umask 022
exec 9>/run/lock/sala-versao
flock -n 9
base=/opt/sala
rev=${1:?informe SHA revisado}
[[ $rev =~ ^[0-9a-f]{40}$ ]]
cd /root/sala-ao-vivo
git fetch -q https://github.com/cddaniell/sala-ao-vivo.git refs/heads/auditoria/supervisor-v2
git merge-base --is-ancestor "$rev" FETCH_HEAD
mkdir -p "$base"
stage=$(mktemp -d "$base/teste-XXXXXXXX")
git archive "$rev" | tar -x -C "$stage"
cd "$stage"
chmod 755 .
test ! -e config.env && test ! -e dados || exit 1
test -z "$(find . -type l -print -quit)"
systemd-run --quiet --wait --pipe --collect -p DynamicUser=yes -p PrivateNetwork=yes -p PrivateTmp=yes -p ProtectHome=yes -p ProtectSystem=strict -p NoNewPrivileges=yes -p MemoryMax=768M -p RuntimeMaxSec=180 -p WorkingDirectory="$stage" /bin/bash -ec '
for f in servidor.mjs src/*.mjs ferramentas/*.mjs site/js/*.js; do node --check "$f"; done
node --test --test-concurrency=1 testes/*.test.mjs'
test ! -e "$base/$rev"
find . -type f -print0 | sort -z | xargs -0 sha256sum > "$base/$rev.sha256"
mv -T "$stage" "$base/$rev"
echo "Testado $rev"
