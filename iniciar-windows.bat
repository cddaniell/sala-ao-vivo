@echo off
echo Ligando a Sala dos Robos... (deixe esta janela aberta)
start "" http://localhost:3000
set PORTA=3000
node servidor.mjs
pause
