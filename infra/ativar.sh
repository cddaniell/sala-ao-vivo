#!/bin/bash
# Usar após instalar units V2 e testar o candidato em staging.
set -Eeuo pipefail
exec 9>/run/lock/sala-versao
flock -n 9
cd /opt/sala
rev=${1:?informe SHA revisado}
[[ $rev =~ ^[0-9a-f]{40}$ ]]
test -f "$rev/servidor.mjs"
(cd "$rev"; sha256sum -c --quiet "../$rev.sha256")
old=$(readlink atual)
[[ $old =~ ^[0-9a-f]{40}$ ]]
test "$old" != "$rev"
test -f "$old/servidor.mjs"
curl -fsS --max-time 5 http://127.0.0.1/api/central/robos | node -e 'const r=JSON.parse(require("fs").readFileSync(0));if(r.length!==27||r.some(x=>x.posicao))process.exit(1)'
systemctl is-active --quiet sala-v2.timer
systemctl stop sala-v2.timer
if systemctl is-active --quiet sala-v2.service; then systemctl start sala-v2.timer; exit 1; fi
trocar(){
 ln -s "$1" "proxima-$$"
 mv -T "proxima-$$" atual
 systemctl restart sala-dos-robos sala-painel.service
}
reverter(){
 trap - ERR
 echo "Revertendo para $old"
 trocar "$old"
 systemctl start sala-v2.timer
 exit 1
}
trap reverter ERR
trocar "$rev"
for i in {1..60}; do
 if curl -fsS --max-time 2 http://127.0.0.1/interno/auditoria 2>/dev/null | node -e 'const d=JSON.parse(require("fs").readFileSync(0));process.exit(d.robos.length===27&&d.rev===process.argv[1]&&d.robos.every(x=>x.auditoria)?0:1)' "$rev" 2>/dev/null; then break; fi
 sleep 2
done
curl -fsS --max-time 5 http://127.0.0.1/interno/auditoria | node -e 'const d=JSON.parse(require("fs").readFileSync(0));if(d.rev!==process.argv[1]||d.robos.length!==27||!d.robos.every(x=>x.auditoria))process.exit(1)' "$rev"
systemctl start sala-coleta.service
node -e 'const d=JSON.parse(require("fs").readFileSync("/var/lib/sala-v2/estado.json"));if(d.ultima.rev!==process.argv[1]||d.ultima.modo!=="paper"||d.ultima.total!==27)process.exit(1)' "$rev"
test "$(curl --max-time 10 -sS -o /dev/null -w '%{http_code}' https://salaaovivo.duckdns.org/supervisor/)" = 401
systemctl start sala-v2.timer
trap - ERR
echo "Ativo $rev (anterior $old)"
