// Sala dos Operadores — AO VIVO
// 27 operadores virtuais negociam BTC, ETH, SOL, DOGE, BNB e ouro com dinheiro FICTÍCIO (modo paper ou simulação; não existe modo real),
// numa sala por mercado, com uma Redação de Notícias e a sala do fundador, Dan.
// Recebem o preço da Coinbase (ou da Binance) a cada segundo, leem notícias e o calendário econômico, decidem na hora,
// estudam de hora em hora (algoritmo genético + validação fora da amostra) e aprendem com cada operação
// (cérebro de regressão logística, meta-labeling). Nenhuma ordem vai para corretora.
// Requer Node.js 22 ou mais novo. Sem dependências: só rodar `node servidor.mjs`.
// O código fica em src/: config, mercado, noticias, calendario, indicadores, estrategias, cerebro, estudo, operar, biblioteca, web.

import { CFG } from './src/config.mjs';
import { S, carregar, salvar, emitir, clientes } from './src/estado.mjs';
import { aquecer, conectar, completarHistorico, P } from './src/mercado.mjs';
import { buscarNoticias } from './src/noticias.mjs';
import { buscarCalendario, vigiarCalendario } from './src/calendario.mjs';
import { buscarEstudosNovos } from './src/biblioteca.mjs';
import { decidir } from './src/operar.mjs';
import { estudar } from './src/estudo.mjs';
import { criarServidor, resumo, resumoLeve } from './src/web.mjs';
import { pesquisar } from './src/pesquisa.mjs';
import { buscarDicas } from './src/internet.mjs';
import { log } from './src/util.mjs';
import { abrirLivro, registrarEvento } from './src/livro.mjs';
import { garantirRelatorio } from './src/central-diagnostico.mjs';
import { aoAlertar } from './src/risco.mjs';
import fs from 'node:fs';
import { prepararToken } from './src/central.mjs';
import { estudarSemestre } from './src/inteligencia.mjs';

const seguro = (nome, f) => async () => { try { await f(); } catch (e) { log(`Erro em ${nome}:`, e.stack || e.message); } };

if(process.env.EXIGIR_ESTADO==='1' && (CFG.modo!=='paper'||!fs.existsSync(CFG.banco))) throw Error('Ambiente paper ou livro ausente');
await abrirLivro();
// commit em produção (para a auditoria saber qual código rodava em cada período)
function versaoCodigo() {
  try { const h = fs.readFileSync(new URL('./.git/HEAD', import.meta.url), 'utf8').trim(); return h.startsWith('ref:') ? fs.readFileSync(new URL('./.git/' + h.slice(5).trim(), import.meta.url), 'utf8').trim().slice(0, 10) : h.slice(0, 10); } catch { return null; }
}
await carregar();
prepararToken();
registrarEvento('servidor-iniciado', { resumo: `Servidor iniciado no modo ${CFG.modo}`, dados: { modo: CFG.modo, node: process.version, taxa: CFG.taxa, slippage: CFG.slippage, versaoCodigo: process.env.SALA_REV || versaoCodigo() } });
await aquecer();
conectar();
setTimeout(seguro('memória longa', completarHistorico), 20000);           // completa 7 dias de histórico em segundo plano
setInterval(seguro('memória longa', completarHistorico), 6 * 3600e3);  // e preenche buracos a cada 6 h
seguro('notícias', buscarNoticias)(); seguro('calendário', buscarCalendario)();
// inteligência de 6 meses: baixa/completa o semestre em velas de 1 h e estuda altas, quedas, horários, correlações e notícias (de hora em hora)
setTimeout(seguro('semestre', () => estudarSemestre()), 45000);
setInterval(seguro('semestre', () => estudarSemestre()), 3600e3);
if (Date.now() - new Date(S.bibliotecaAtualizada || 0) > CFG.bibliotecaHoras * 3600e3) seguro('biblioteca', () => buscarEstudosNovos(S))();

let estudando = false;
setInterval(seguro('notícias', buscarNoticias), CFG.noticiasMin * 60000);
setInterval(seguro('calendário', buscarCalendario), 30 * 60000);
setInterval(seguro('biblioteca', () => buscarEstudosNovos(S)), CFG.bibliotecaHoras * 3600e3);
setInterval(seguro('calendário', vigiarCalendario), 30000);
setInterval(seguro('decisão', decidir), CFG.decisaoSeg * 1000);
setInterval(seguro('pesquisa', () => estudando ? null : pesquisar()), CFG.pesquisaSeg * 1000);
setInterval(seguro('dicas', buscarDicas), 15 * 60000); setTimeout(seguro('dicas', buscarDicas), 60000);
setInterval(seguro('estudo', async () => {
  if (estudando || Date.now() - S.ultimoEstudo < CFG.estudoMin * 60000) return;
  estudando = true; try { await estudar(); } finally { estudando = false; }
}), 60000);
setInterval(() => emitir('precos', { ...P, t: Date.now() }), 1000);
let voltaEstado = 0; // completo a cada minuto, leve nas outras vezes (a página junta os dois)
setInterval(seguro('estado', () => { if (clientes.size) emitir('estado', voltaEstado++ % 12 === 0 ? resumo() : resumoLeve(resumo())); }), 5000);
setInterval(salvar, 30000);
aoAlertar(a => emitir('alerta', a));
setInterval(seguro('relatorio', () => garantirRelatorio()), 15 * 60000); // relatório diário do dia anterior (uma vez por dia)
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { log('Salvando e desligando...'); registrarEvento('servidor-parado', { resumo: 'Servidor desligado (' + sig + ')' }); await salvar(); process.exit(0); });

criarServidor().listen(CFG.porta, () => log(`Sala no ar: http://localhost:${CFG.porta}  (IA nas notícias: ${CFG.gemini ? 'ligada' : 'desligada, usando palavras-chave'}${CFG.simular ? ' · PREÇOS SIMULADOS' : ''})`));
