#!/bin/bash
cd "$(dirname "$0")"
echo "Ligando a Sala dos Robôs... (deixe esta janela aberta)"
(sleep 3; open http://localhost:3000) &
PORTA=3000 node servidor.mjs
