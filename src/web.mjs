// Site ao vivo: arquivos da pasta site/, estado em JSON e eventos em tempo real (SSE).
import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { CFG, DIR, MOEDAS, ANDARES, ROBOS, REPORTERES, FUNDADOR, NOME_MOEDA } from './config.mjs';
import { S, clientes } from './estado.mjs';
import { P, tickMoeda, fonte } from './mercado.mjs';
import { calendarioOk, eventoForte } from './calendario.mjs';
import { FAMILIAS, descreve } from './estrategias.mjs';
import { pesosNomeados, aprendizados } from './cerebro.mjs';
import { REFERENCIAS, AREAS, BASE_FAMILIA } from './biblioteca.mjs';
import { r2, agoraISO, hojeBR } from './util.mjs';
import { resumoPesquisa } from './pesquisa.mjs';
import { rotear } from './central.mjs';
import { ehTitular, registroAoVivo, resumoEscalacao, ESCALA } from './escalacao.mjs';
import { estadoPausa } from './pausa.mjs';
import { resultadosPorRobo, etapaDe, ETAPAS } from './painel.mjs';

const situacao = r => Date.now() - tickMoeda[r.moedaPos || r.genoma.moeda] > 120000 ? 'sem sinal' : r.qtd > 0 ? 'operando' : r.atividade === 'analisando' ? 'analisando' : r.atividade === 'noticias' ? 'noticias' : 'aguardando';
// Cargos pelo desempenho: quem fechou menos de 5 operações ainda é estagiário; os demais sobem pelo resultado acumulado.
const CARGOS = [['Diretor', 'Diretora'], ['Gerente', 'Gerente'], ['Analista Sênior', 'Analista Sênior'], ['Analista', 'Analista'], ['Estagiário', 'Estagiária']];
function cargos(robos) {
  const out = {}, vet = robos.filter(r => r.acertos + r.erros >= 5).sort((a, b) => b.patrimonio - a.patrimonio);
  vet.forEach((r, i) => { out[r.id] = i === 0 ? 0 : i < 3 ? 1 : i < 7 ? 2 : 3; });
  for (const r of robos) if (out[r.id] == null) out[r.id] = 4;
  return out;
}
const nomeFam = f => FAMILIAS[f]?.nome || f;

import { contaDe } from './risco.mjs';
export function resumo() {
  const agora = Date.now(), hoje = hojeBR(), res = resultadosPorRobo(agora), avs = S.escalacao?.avaliacao || [];
  const robos = S.robos.map(r => {
    const av = avs.find(a => a.id === r.id), titular = ehTitular(r.id), mp = r.moedaPos || r.genoma.moeda;
    const pm = P[r.moedaPos], aberto = r.qtd > 0 && pm ? r2(r.qtd * pm * (1 - CFG.taxa) - r.qtd * r.custo / (1 - CFG.taxa)) : 0;
    const total = r.acertos + r.erros, ganhoMedio = r.acertos ? r.ganhos / r.acertos : 0, perdaMedia = r.erros ? r.perdas / r.erros : 0;
    return {
      id: r.id, nome: r.nome, cor: r.cor, andar: r.andar, estilo: r.estilo, perfil: r.perfil,
      status: r.status, fala: r.fala, regras: r.regras, versao: r.versao, genoma: r.genoma,
      estrategia: nomeFam(r.genoma.estrategia), base: BASE_FAMILIA[r.genoma.estrategia] || [],
      caixa: r.caixa, qtd: r.qtd, moedaPos: r.moedaPos, custo: r.custo, aberto, abertoPct: r.qtd > 0 && pm ? (pm * (1 - CFG.taxa) ** 2 / r.custo - 1) : 0,
      patrimonio: r2(r.caixa + (r.qtd > 0 && pm ? r.qtd * pm : 0)),
      ganhos: r.ganhos, perdas: r.perdas, acertos: r.acertos, erros: r.erros, operacoes: r.operacoes,
      taxaAcerto: total ? r.acertos / total : null, expectativa: total ? r2((r.ganhos - r.perdas) / total) : null,
      ganhoMedio: r2(ganhoMedio), perdaMedia: r2(perdaMedia), payoff: ganhoMedio && perdaMedia ? Math.round(ganhoMedio / perdaMedia * 100) / 100 : null,
      ...(c => ({ fechadasHoje: c.fechadasDia || 0, acertoHoje: c.fechadasDia ? (c.acertosDia || 0) / c.fechadasDia : null, plHoje: r2(c.plDia || 0) }))(contaDe(r.id)),
      freio: S.controle?.[r.id]?.estado === 'pausado' ? (S.controle[r.id].motivoPausa || 'pausado') : '', situacao: situacao(r), atividade: r.qtd > 0 ? 'operando' : (r.atividade || 'aguardando'), atividadeDet: r.atividadeDet || '',
      licoes: r.licoes.slice(-10), ultimoEstudo: r.ultimoEstudo, historico: r.historico.slice(-15), ultimoResultado: r.ultimoResultado,
      entrada: r.entrada ? { t: r.entrada.t, chance: r.entrada.chance, valor: r.entrada.valor } : null,
      resultados: { ...(res[r.id] || { dia: 0, semana: 0, mes: 0, n30: 0, acerto30: null, piorQueda30: 0 }), desdeInicio: r2(r.caixa + (r.qtd > 0 && pm ? r.qtd * pm : 0) - CFG.inicial) },
      etapa: etapaDe({ titular, av, controle: S.controle?.[r.id], vagas: ESCALA.vagas }), faltaTitular: titular ? [] : (av?.motivos || ['aguardando a próxima escalação']).slice(0, 3),
      atividadeT: r.atividadeT || null, precoIdadeS: tickMoeda[mp] ? Math.round((agora - tickMoeda[mp]) / 1000) : null,
      porqueEntrou: r.qtd > 0 && r.entrada?.justificativa ? r.entrada.justificativa.slice(0, 4) : null,
      nota: r.notaEstudo || null, titular, aoVivo: registroAoVivo(r), treinoAberto: !!S.treino?.[r.id]?.pos,
      cerebro: { n: r.cerebro.n, acerto: r.cerebro.acerto, base: r.cerebro.base, reais: r.cerebro.reais, ultimaChance: r.cerebro.ultimaChance, pesos: pesosNomeados(r.cerebro), aprendizados: aprendizados(r.cerebro) },
    };
  });
  const nv = cargos(robos), gen = id => ROBOS.find(b => b.id === id)?.genero;
  for (const r of robos) { r.nivel = nv[r.id]; r.cargo = CARGOS[nv[r.id]][gen(r.id) === 'f' ? 1 : 0]; r.genero = gen(r.id); }
  const chefe = (S.reporteres || []).reduce((m, r) => (r.enviadas || 0) > (m?.enviadas || 0) ? r : m, null)?.id;
  const reporteres = (S.reporteres || []).map(r => {
    const ent = r.entrega && r.entrega.ate > agora ? r.entrega : null, sala = ent && ANDARES.find(a => a.n === ent.sala);
    return { id: r.id, nome: r.nome, cor: r.cor, genero: r.genero, temas: r.temas, perfil: r.perfil, andar: 8,
      cargo: r.id === chefe ? (r.genero === 'f' ? 'Editora-chefe' : 'Editor-chefe') : 'Repórter',
      atividade: ent ? 'entregando' : 'noticias', atividadeDet: ent ? `levando para a ${sala?.nome}: ${ent.titulo.slice(0, 80)}` : r.ultimaLida ? r.ultimaLida.titulo.slice(0, 90) : `lendo notícias de ${r.temas.map(t => NOME_MOEDA[t] || 'economia').join(', ')}`,
      entrega: ent ? { sala: ent.sala, nota: ent.nota, t: ent.t } : null, enviadas: r.enviadas || 0, lidas: r.lidas || 0, ultima: r.ultima || null };
  });
  const pesquisa = resumoPesquisa();
  const acertos = robos.reduce((s, r) => s + r.acertos, 0), erros = robos.reduce((s, r) => s + r.erros, 0);
  const d7 = Object.entries(S.dias).sort().slice(-7).reduce((o, [, v]) => ({ t: o.t + v.trades, g: o.g + (v.ganhos || 0) }), { t: 0, g: 0 });
  const meta = { objetivo: CFG.objetivo, alvo: CFG.metaAcerto, geral: acertos + erros ? acertos / (acertos + erros) : null, operacoes: acertos + erros, semana: d7.t ? d7.g / d7.t : null,
    hoje: S.dias[hoje]?.trades ? (S.dias[hoje].ganhos || 0) / S.dias[hoje].trades : null,
    naMeta: robos.filter(r => r.acertos + r.erros >= 5 && r.taxaAcerto >= CFG.metaAcerto).map(r => r.nome) };
  const andares = ANDARES.map(a => {
    const rs = robos.filter(r => r.andar === a.n), c = k => rs.filter(r => r.situacao === k).length;
    return { ...a, operando: c('operando'), analisando: c('analisando'), vendoNoticias: c('noticias'), aguardando: c('aguardando'), semSinal: c('sem sinal'), robos: rs.length, reporteres: a.noticias ? reporteres.length : 0, pesquisadores: a.pesquisa ? (pesquisa?.pessoas.length || 0) : 0,
      hoje: r2(S.dias[hoje]?.andares?.[a.n] || 0), aberto: r2(rs.reduce((s, r) => s + r.aberto, 0)), patrimonio: r2(rs.reduce((s, r) => s + r.patrimonio, 0)) };
  });
  const elite = Object.fromEntries(MOEDAS.map(m => [m, (S.elite[m] || []).slice(0, 6).map(e => ({ robo: e.robo, estrategia: nomeFam(e.g.estrategia), nota: e.nota, acerto: e.acerto, regra: descreve(e.g) }))]));
  const familias = Object.fromEntries(MOEDAS.map(m => [m, Object.entries(S.familias[m] || {}).map(([f, v]) => ({ f, nome: nomeFam(f), g: r2(v.g), p: r2(v.p) })).sort((a, b) => (b.g / (b.g + b.p + 1)) - (a.g / (a.g + a.p + 1)))]));
  return {
    atualizado: agoraISO(), modo: CFG.modo, emergencia: S.emergencia?.ativa || false, fonte: fonte.nome, precos: { ...P }, humor: S.humor, estudos: S.estudos, hoje,
    proximoEstudoMin: Math.max(0, Math.round((S.ultimoEstudo + CFG.estudoMin * 60000 - agora) / 60000)),
    velas: Object.fromEntries(MOEDAS.map(m => [m, S.velas[m].slice(-240).map(v => r2(v.c))])),
    robos, reporteres, andares, moedas: MOEDAS, pesquisa, meta,
    fundador: { ...FUNDADOR, hoje: r2(S.dias[hoje]?.pl || 0), aberto: r2(robos.reduce((s, r) => s + r.aberto, 0)), patrimonio: r2(robos.reduce((s, r) => s + r.patrimonio, 0)), equipe: robos.length + reporteres.length + (pesquisa?.pessoas.length || 0) },
    dias: Object.entries(S.dias).sort().slice(-21).map(([d, v]) => ({ d, pl: v.pl, trades: v.trades, ganhos: v.ganhos || 0 })),
    calendario: (S.calendario || []).filter(e => +new Date(e.t) > agora - 3 * 3600e3).slice(0, 16), calendarioOk, eventoAgora: eventoForte()?.titulo || '',
    diario: S.diario.slice(-60), noticias: S.noticias.slice(-30), ia: !!CFG.gemini, inicial: CFG.inicial,
    elite, familias, relatorio: S.ultimoRelatorio || null,
    escalacao: (({ robos, ...x }) => x)(resumoEscalacao()),
    pausaNoticia: estadoPausa(agora), etapas: ETAPAS,
    memoria: { operacoes: MOEDAS.reduce((s, m) => s + (S.memoria.mercados[m]?.length || 0), 0) },
  };
}

function biblioteca() {
  const usos = {};
  for (const r of S.robos) for (const id of BASE_FAMILIA[r.genoma.estrategia] || []) (usos[id] ||= []).push(r.nome);
  return { areas: AREAS, referencias: REFERENCIAS.map(x => ({ ...x, usadaPor: usos[x.id] || [] })), familias: Object.fromEntries(Object.entries(FAMILIAS).map(([k, f]) => [k, { nome: f.nome, base: f.base }])),
    estudosNovos: (S.estudosNovos || []).slice(0, 40), atualizada: S.bibliotecaAtualizada || null };
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const RAIZ = path.join(DIR, 'site');

export function criarServidor() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname === '/api/ao-vivo') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        res.write(`retry: 3000\nevent: estado\ndata: ${JSON.stringify(resumo())}\n\n`);
        clientes.add(res); req.on('close', () => clientes.delete(res)); return;
      }
      const json = (d) => { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' }); res.end(JSON.stringify(d)); };
      if (url.pathname.startsWith('/api/central/') || url.pathname.startsWith('/api/admin/')) { if (await rotear(req, res, url)) return; }
      if (url.pathname === '/api/estado') return json(resumo());
      if (url.pathname === '/api/biblioteca') return json(biblioteca());
      if (url.pathname === '/api/saude') return json({ ok: true, fonte: fonte.nome, ultimoTick: fonte.ultimoTick, clientes: clientes.size, robos: ROBOS.length });
      let rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
      const arq = path.join(RAIZ, path.normalize(rel).replace(/^([/\\])+/, ''));
      if (!arq.startsWith(RAIZ + path.sep) || !existsSync(arq) || (await fs.stat(arq)).isDirectory()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Não encontrado'); }
      const ext = path.extname(arq), cache = rel.startsWith('/vendor/') ? 'public, max-age=604800' : 'no-cache';
      res.writeHead(200, { 'Content-Type': TIPOS[ext] || 'application/octet-stream', 'Cache-Control': cache });
      res.end(await fs.readFile(arq));
    } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(500); res.end('Erro'); }
  });
}
