#!/bin/bash
# Não atualizar implicitamente nem substituir alterações de produção.
set -eu
cd "$(dirname "$0")"
test "$#" = 1 || { echo "Informe o SHA revisado para preparar uma versão."; exit 1; }
exec bash infra/versao.sh "$1"
