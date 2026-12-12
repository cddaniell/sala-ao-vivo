// Inteligência de 6 meses: cada moeda tem o histórico do último semestre em velas de 1 hora (guardado no livro),
// estudado de hora em hora: altas e quedas (pernas de zigue-zague), o que costuma vir depois de uma queda ou alta forte,
// horários e dias da semana, volatilidade, correlação com as outras moedas, quem costuma "puxar" quem (defasagem de 1 h)
// e a reação de cada moeda às notícias (medida 1 h e 4 h depois de cada manchete e acumulada no livro).
//
// Os robôs usam isso de dois jeitos:
//  1) três fatores novos no cérebro (horário bom/ruim no semestre, posição na faixa de 6 meses e a última hora da moeda que costuma puxar);
//     horário e "quem puxa" são estimados SÓ com dados anteriores aos 7 dias do backtest (sem olhar o futuro);
//  2) o resumo do semestre entra no estudo, nas lições e no livro (evento `estudo-mercado` a cada 6 h; `estudo-robo` a cada estudo).
// Padrão só é chamado de padrão com |t| ≥ 3 (24 horários testados ao mesmo tempo: com |t| ≥ 2 sairia ~1 falso positivo por moeda).
import { CFG, MOEDAS, NOME_MOEDA, PRODUTO, BINANCE } from './config.mjs';
import { S, licao } from './estado.mjs';
import { pegar, log, num, lim } from './util.mjs';
import { gravarVelasHora, lerVelasHora, registrarEvento, eventosEntre } from './livro.mjs';
import { Indicadores } from './indicadores.mjs';

export const SEMESTRE = 182 * 864e5;
const H = 3600e3, D = 864e5;
const VH = {};            // moeda -> velas de 1 h do semestre
export const INT = {};    // moeda -> relatório do semestre
const CTX = {};           // moeda -> tabelas para os fatores do cérebro
let ultimoRegistro = 0, ultimoEstudo = 0;

const espera = ms => new Promise(r => setTimeout(r, ms));
const iso = t => new Date(t).toISOString();
async function binance(c) { let e; for (const u of ['https://data-api.binance.vision', 'https://api.binance.com']) { try { return await pegar(u + c); } catch (x) { e = x; } } throw e; }

/* ---------- histórico de 6 meses (velas de 1 h) ---------- */
async function baixar(m, ini, fim) {
  const out = [];
  for (let a = ini; a < fim; a += 300 * H) {
    const b = Math.min(fim - H, a + 299 * H); let lote = null;
    try { const d = await pegar(`https://api.exchange.coinbase.com/products/${PRODUTO[m]}/candles?granularity=3600&start=${iso(a)}&end=${iso(b)}`); if (Array.isArray(d) && d.length) lote = d.map(x => ({ t: x[0] * 1000, b: +x[1], a: +x[2], o: +x[3], c: +x[4], v: +x[5] })); } catch {}
    if (!lote) try { lote = (await binance(`/api/v3/klines?symbol=${BINANCE[m]}&interval=1h&startTime=${a}&endTime=${b}&limit=1000`)).map(x => ({ t: x[0], o: +x[1], a: +x[2], b: +x[3], c: +x[4], v: +x[5] })); } catch (e) { log(`Semestre ${m}: ${e.message}`); }
    if (lote) out.push(...lote);
    await espera(250); // respeita o limite de consultas
  }
  return out;
}
function simularHoras(m, fimH) { // só no modo SIMULAR (tudo é simulado nele)
  const n = Math.floor(SEMESTRE / H), sd = m === 'XAU' ? 0.0015 : m === 'BTC' ? 0.005 : 0.008, out = [];
  let c = S.velas[m]?.at(-1)?.c || 100;
  for (let i = n; i >= 1; i--) { const o = c / (1 + (Math.random() - 0.5) * 2 * sd * 1.7); out.push({ t: fimH - i * H, o, a: Math.max(o, c) * 1.002, b: Math.min(o, c) * 0.998, c, v: 0 }); c = o; }
  return out.reverse().map((x, i, l) => ({ ...x, t: fimH - (l.length - i) * H }));
}
const tentados = new Set();
export async function atualizarSemestre(agora = Date.now()) {
  const fimH = Math.floor(agora / H) * H, ini = Math.floor((agora - SEMESTRE) / H) * H;
  for (const m of MOEDAS) {
    if (CFG.simular) { if (!VH[m]?.length) VH[m] = simularHoras(m, fimH); continue; }
    let v = lerVelasHora(m, ini), novas = 0;
    const faltas = []; let esperado = ini;
    for (const x of v) { if (x.t > esperado) faltas.push([esperado, x.t]); esperado = Math.max(esperado, x.t + H); }
    if (fimH > esperado) faltas.push([esperado, fimH]);
    for (const [a, b] of faltas) {
      const k = `${m}:${a}:${b}`; if (tentados.has(k)) continue; tentados.add(k); // buraco que a corretora não tem não é pedido de novo
      novas += gravarVelasHora(m, (await baixar(m, a, b)).filter(x => x.t >= a && x.t < b && x.t + H <= agora && x.c > 0));
    }
    if (novas) { v = lerVelasHora(m, ini); log(`Semestre ${m}: +${novas} velas de 1 h (agora ${v.length}, ~${Math.round(v.length / 24)} dias).`); }
    VH[m] = v;
  }
}

/* ---------- estatística ---------- */
const media = l => l.length ? l.reduce((s, x) => s + x, 0) / l.length : 0;
const desvio = l => { if (l.length < 2) return 0; const m = media(l); return Math.sqrt(l.reduce((s, x) => s + (x - m) ** 2, 0) / (l.length - 1)); };
const tStat = l => { const d = desvio(l); return d > 0 ? media(l) / (d / Math.sqrt(l.length)) : 0; };
const mediana = l => { if (!l.length) return 0; const o = [...l].sort((a, b) => a - b); return o[Math.floor(o.length / 2)]; };
const p = x => (x >= 0 ? '+' : '') + num(x * 100, 1) + '%';
const horaBR = h => (h + 21) % 24; // UTC → Brasília
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const dataBR = t => new Date(t - 3 * H).toISOString().slice(0, 10).split('-').reverse().slice(0, 2).join('/');

export function retornosHora(v) { const r = []; for (let i = 1; i < v.length; i++) if (v[i].t - v[i - 1].t === H) r.push({ t: v[i].t, r: v[i].c / v[i - 1].c - 1 }); return r; }

// pernas de alta e queda (zigue-zague): uma perna termina quando o preço volta L a partir do extremo
export function zigzag(v, L) {
  const pernas = []; if (v.length < 2) return { pernas, atual: null };
  let piv = 0, ext = 0, dir = 0;
  for (let i = 1; i < v.length; i++) {
    const c = v[i].c;
    if (dir === 0) { if (c > v[ext].c && c / v[piv].c - 1 >= L) { dir = 1; ext = i; } else if (c < v[ext].c && c / v[piv].c - 1 <= -L) { dir = -1; ext = i; } else if (Math.abs(c / v[piv].c - 1) < L) { if ((c > v[piv].c) === (v[ext].c > v[piv].c) && Math.abs(c - v[piv].c) > Math.abs(v[ext].c - v[piv].c)) ext = i; } }
    else if (dir === 1) { if (c >= v[ext].c) ext = i; else if (c / v[ext].c - 1 <= -L) { pernas.push(perna(v, 'alta', piv, ext)); piv = ext; ext = i; dir = -1; } }
    else { if (c <= v[ext].c) ext = i; else if (c / v[ext].c - 1 >= L) { pernas.push(perna(v, 'queda', piv, ext)); piv = ext; ext = i; dir = 1; } }
  }
  const atual = dir ? { ...perna(v, dir === 1 ? 'alta' : 'queda', piv, ext), desdeExtremo: v.at(-1).c / v[ext].c - 1 } : null;
  return { pernas, atual };
}
const perna = (v, tipo, i0, i1) => ({ tipo, pct: v[i1].c / v[i0].c - 1, ini: v[i0].t, fim: v[i1].t, horas: (v[i1].t - v[i0].t) / H });

function sazonalidade(rets) {
  const por = Array.from({ length: 24 }, () => []), dia = Array.from({ length: 7 }, () => []);
  for (const x of rets) por[new Date(x.t).getUTCHours()].push(x.r); // retorno da vela de 1 h que abriu em t
  const diario = new Map(); for (const x of rets) { const k = Math.floor((x.t - 3 * H) / D); diario.set(k, (diario.get(k) || 0) + x.r); }
  for (const [k, r] of diario) dia[new Date(k * D).getUTCDay()].push(r); // dia no horário de Brasília
  return { horas: por.map((l, h) => ({ h, n: l.length, media: media(l), t: tStat(l) })), dias: dia.map((l, d) => ({ d, n: l.length, media: media(l), t: tStat(l) })) };
}

// quem puxa quem: correlação entre o retorno da outra moeda na hora anterior e o desta moeda na hora seguinte
function lideres(m, base) {
  const meu = new Map(retornosHora(base[m] || []).map(x => [x.t, x.r])), out = [], corr = {};
  for (const o of MOEDAS) {
    if (o === m || !base[o]) continue;
    const dele = new Map(retornosHora(base[o]).map(x => [x.t, x.r])), a = [], b = [], a0 = [], b0 = [];
    for (const [t, r] of meu) { const x = dele.get(t - H); if (x != null) { a.push(x); b.push(r); } const y = dele.get(t); if (y != null) { a0.push(y); b0.push(r); } }
    const c = correl(a, b), c0 = correl(a0, b0);
    corr[o] = Math.round(c0 * 100) / 100;
    out.push({ m: o, corr: c, t: c * Math.sqrt(a.length), n: a.length });
  }
  return { corr, lideres: out.filter(x => Math.abs(x.t) >= 3 && x.n >= 500).sort((x, y) => Math.abs(y.t) - Math.abs(x.t)) };
}
function correl(a, b) {
  if (a.length < 30) return 0; const ma = media(a), mb = media(b); let s = 0, sa = 0, sb = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; s += x * y; sa += x * x; sb += y * y; }
  return sa > 0 && sb > 0 ? s / Math.sqrt(sa * sb) : 0;
}

// depois de uma queda (ou alta) de pelo menos L em 24 h, o que veio nas 24 h seguintes (eventos sem sobreposição)
function depoisDe(v, L, sinal) {
  const idx = new Map(v.map((x, i) => [x.t, i])), out = [];
  for (let i = 24; i < v.length - 24; i++) {
    const a = idx.get(v[i].t - 24 * H); if (a == null) continue;
    const r = v[i].c / v[a].c - 1; if (sinal * r < L) continue;
    const j = idx.get(v[i].t + 24 * H); if (j == null) continue;
    out.push(v[j].c / v[i].c - 1); i += 24;
  }
  return { n: out.length, sobe: out.length ? out.filter(x => x > 0).length / out.length : null, media: media(out), t: tStat(out) };
}

// reação às notícias: média do retorno 4 h depois, por tema e sinal da manchete (evento `noticia-efeito` no livro)
function reacaoNoticias(m, evs) {
  const g = {};
  for (const e of evs) {
    const d = e.dados || {}, r = d.ret?.[m]; if (!r || r[1] == null) continue;
    const s = d.nota >= 0.3 ? 'positiva' : d.nota <= -0.3 ? 'negativa' : null; if (!s) continue;
    for (const tema of d.temas || []) (g[tema + '|' + s] ||= []).push(r[1]);
  }
  return Object.entries(g).map(([k, l]) => { const [tema, sinal] = k.split('|'); return { tema, sinal, n: l.length, media: media(l), sobe: l.filter(x => x > 0).length / l.length, t: tStat(l) }; })
    .filter(x => x.n >= 5).sort((a, b) => Math.abs(b.t) - Math.abs(a.t));
}

/* ---------- relatório de uma moeda ---------- */
export function estudarMoeda(m, todas, evsNoticias = [], agora = Date.now()) {
  const v = todas[m] || []; if (v.length < 24 * 14) return null;
  const rets = retornosHora(v), r24 = []; for (let i = 24; i < v.length; i += 24) r24.push(Math.abs(v[i].c / v[i - 24].c - 1));
  const L = Math.min(0.15, Math.max(0.02, Math.round(2 * mediana(r24) * 200) / 200));
  const { pernas, atual } = zigzag(v, L), altas = pernas.filter(x => x.tipo === 'alta'), quedas = pernas.filter(x => x.tipo === 'queda');
  const resumo = l => ({ n: l.length, media: media(l.map(x => x.pct)), horasMedia: media(l.map(x => x.horas)), maiores: [...l].sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, 3) });
  const max = Math.max(...v.map(x => x.a ?? x.c)), min = Math.min(...v.map(x => x.b ?? x.c)), preco = S.velas[m]?.at(-1)?.c || v.at(-1).c;
  const volDia = l => desvio(l) * Math.sqrt(24), vols = []; for (let i = 24; i <= rets.length; i += 6) vols.push(volDia(rets.slice(i - 24, i).map(x => x.r)));
  const volAgora = volDia(rets.slice(-24).map(x => x.r)), volPct = vols.length ? vols.filter(x => x <= volAgora).length / vols.length : null;
  const saz = sazonalidade(rets), ld = lideres(m, todas);
  const aposQueda = depoisDe(v, L, -1), aposAlta = depoisDe(v, L, 1), noticias = reacaoNoticias(m, evsNoticias);
  const rel = { m, t: agora, de: v[0].t, ate: v.at(-1).t, velas: v.length, dias: Math.round(v.length / 24), preco, max, min, quedaDoTopo: preco / max - 1, sobeDoFundo: preco / min - 1,
    posFaixa: max > min ? (preco - min) / (max - min) : 0.5, limiar: L, altas: resumo(altas), quedas: resumo(quedas), atual, aposQueda, aposAlta, volDia: volAgora, volPercentil: volPct,
    horas: saz.horas, diasSemana: saz.dias, correlacoes: ld.corr, lideres: ld.lideres.slice(0, 3), noticias: noticias.slice(0, 8) };
  rel.frases = frases(rel);
  return rel;
}

function frases(r) {
  const N = NOME_MOEDA[r.m] || r.m, f = [];
  f.push(`${N} nos últimos ${r.dias} dias: entre ${num(r.min, 2)} e ${num(r.max, 2)}; agora está ${p(r.quedaDoTopo)} da máxima e ${p(r.sobeDoFundo)} acima da mínima (${Math.round(r.posFaixa * 100)}% da faixa).`);
  f.push(`Movimentos de pelo menos ${p(r.limiar).slice(1)}: ${r.altas.n} altas (média ${p(r.altas.media)}, ${num(r.altas.horasMedia / 24, 1)} dias) e ${r.quedas.n} quedas (média ${p(r.quedas.media)}, ${num(r.quedas.horasMedia / 24, 1)} dias).`);
  const mq = r.quedas.maiores[0], ma = r.altas.maiores[0];
  if (mq) f.push(`Maior queda do semestre: ${p(mq.pct)} de ${dataBR(mq.ini)} a ${dataBR(mq.fim)}.${ma ? ` Maior alta: ${p(ma.pct)} de ${dataBR(ma.ini)} a ${dataBR(ma.fim)}.` : ''}`);
  if (r.atual) f.push(`Agora: em ${r.atual.tipo} de ${p(r.atual.pct)} desde ${dataBR(r.atual.ini)} (${p(r.atual.desdeExtremo)} desde o ${r.atual.tipo === 'alta' ? 'topo' : 'fundo'} da perna).`);
  const dq = r.aposQueda, da = r.aposAlta;
  if (dq.n >= 3) f.push(`Depois de cair ${p(r.limiar).slice(1)} ou mais em 24 h (${dq.n} vezes), nas 24 h seguintes subiu em ${Math.round(dq.sobe * 100)}% dos casos (média ${p(dq.media)})${Math.abs(dq.t) < 2 ? '; amostra sem significância, é só observação' : ''}.`);
  if (da.n >= 3) f.push(`Depois de subir ${p(r.limiar).slice(1)} ou mais em 24 h (${da.n} vezes), nas 24 h seguintes subiu em ${Math.round(da.sobe * 100)}% dos casos (média ${p(da.media)})${Math.abs(da.t) < 2 ? '; amostra sem significância, é só observação' : ''}.`);
  if (r.volPercentil != null) f.push(`Volatilidade das últimas 24 h: ${p(r.volDia).slice(1)} ao dia, maior que em ${Math.round(r.volPercentil * 100)}% dos dias do semestre.`);
  const hs = r.horas.filter(x => Math.abs(x.t) >= 3).sort((a, b) => b.t - a.t);
  f.push(hs.length ? `Horários com padrão forte (|t| ≥ 3): ${hs.slice(0, 3).map(x => `${horaBR(x.h)}h (Brasília) ${x.media > 0 ? 'sobe' : 'cai'} em média ${p(x.media)}`).join('; ')}.` : 'Nenhum horário com padrão forte no semestre (|t| ≥ 3).');
  const ds = r.diasSemana.filter(x => Math.abs(x.t) >= 3);
  if (ds.length) f.push(`Dia da semana com padrão forte: ${ds.map(x => `${DIAS[x.d]} ${p(x.media)}`).join('; ')}.`);
  const cs = Object.entries(r.correlacoes).sort((a, b) => b[1] - a[1]);
  if (cs.length) f.push(`Anda junto com: ${cs.slice(0, 3).map(([o, c]) => `${NOME_MOEDA[o] || o} (${num(c, 2)})`).join(', ')} (correlação por hora).`);
  if (r.lideres.length) f.push(`Costuma reagir 1 h depois de: ${r.lideres.map(x => `${NOME_MOEDA[x.m] || x.m} (${x.corr > 0 ? 'mesma direção' : 'direção contrária'}, t ${num(x.t, 1)})`).join(', ')}.`);
  const nt = r.noticias.filter(x => x.n >= 20 && Math.abs(x.t) >= 2);
  if (nt.length) f.push(`Notícias: ${nt.slice(0, 3).map(x => `${x.sinal} sobre ${x.tema} → ${p(x.media)} em 4 h (${x.n} manchetes)`).join('; ')}.`);
  else if (r.noticias.length) f.push(`Reação às notícias ainda em observação (${r.noticias.reduce((s, x) => s + x.n, 0)} manchetes medidas; precisa de 20+ por tema e |t| ≥ 2).`);
  return f;
}

/* ---------- notícias: o que cada moeda fez 1 h e 4 h depois ---------- */
function precoEm(m, t) {
  const v = S.velas[m]; if (!v?.length || t < v[0].t || t > v.at(-1).t + 60000) return null;
  let a = 0, b = v.length - 1; while (a < b) { const k = (a + b + 1) >> 1; if (v[k].t <= t) a = k; else b = k - 1; }
  return v[a].t <= t && t - v[a].t < 5 * 60000 ? v[a].c : null;
}
export function medirNoticias(agora = Date.now()) {
  let n = 0;
  for (const x of S.noticias || []) {
    if (x.efeito) continue; const t = new Date(x.t).getTime();
    if (agora - t < 4 * H + 5 * 60000) continue;
    x.efeito = 1;
    const ret = {};
    for (const m of MOEDAS) { const p0 = precoEm(m, t), p1 = precoEm(m, t + H), p4 = precoEm(m, t + 4 * H); if (p0) ret[m] = [p1 ? Math.round((p1 / p0 - 1) * 1e5) / 1e5 : null, p4 ? Math.round((p4 / p0 - 1) * 1e5) / 1e5 : null]; }
    if (!Object.keys(ret).length) continue;
    registrarEvento('noticia-efeito', { ator: 'inteligência', resumo: `${x.titulo.slice(0, 90)} → ${Object.entries(ret).map(([m, r]) => `${m} ${r[1] == null ? '—' : p(r[1])}`).join(' ')}`, dados: { t, titulo: x.titulo, fonte: x.fonte, temas: x.temas, nota: x.nota, ret } });
    n++;
  }
  return n;
}

/* ---------- fatores do cérebro (sem olhar o futuro) ---------- */
function prepararContexto(agora) {
  const corte = agora - CFG.velasEstudo * 60000, base = {};
  for (const m of MOEDAS) base[m] = (VH[m] || []).filter(x => x.t + H <= corte);
  for (const m of MOEDAS) {
    const v = VH[m] || []; if (v.length < 24 * 14) { delete CTX[m]; continue; }
    const saz = sazonalidade(retornosHora(base[m])).horas.map(x => lim(x.t / 4));
    const l = lideres(m, base).lideres[0];
    const pmax = [], pmin = []; let a = -Infinity, b = Infinity; for (const x of v) { a = Math.max(a, x.a ?? x.c); b = Math.min(b, x.b ?? x.c); pmax.push(a); pmin.push(b); }
    CTX[m] = { corte, saz, lider: l ? { m: l.m, s: Math.sign(l.corr) } : null, t: v.map(x => x.t), pmax, pmin };
  }
}
function fixarZ(x, z) { if (Object.prototype.hasOwnProperty.call(x, 'z')) x.z = z; else Object.defineProperty(x, 'z', { value: z, writable: true, enumerable: false, configurable: true }); } // fora do arquivo de estado
export function contexto(m, t, c) {
  const k = CTX[m]; if (!k || t<k.corte) return null;
  const zs = k.saz[new Date(t).getUTCHours()] || 0;
  let a = 0, b = k.t.length - 1, i = -1; while (a <= b) { const j = (a + b) >> 1; if (k.t[j] + H <= t) { i = j; a = j + 1; } else b = j - 1; }
  let zf = 0; if (i >= 0) { const mx = Math.max(k.pmax[i], c), mn = Math.min(k.pmin[i], c); zf = mx > mn ? Math.round(((c - mn) / (mx - mn) * 2 - 1) * 100) / 100 : 0; }
  let zl = 0; if (k.lider) { const p1 = precoEm(k.lider.m, t-60000), p0 = precoEm(k.lider.m, t-H-60000); if (p1 && p0) zl = Math.round(lim(k.lider.s * (p1 / p0 - 1) * 50) * 100) / 100; }
  return [Math.round(zs * 100) / 100, zf, zl];
}
export function marcarVela(m, x) { const z = contexto(m, x.t, x.c); if (z) fixarZ(x, z); }
function enriquecer() { for (const m of MOEDAS) if (CTX[m]) for (const x of S.velas[m]) marcarVela(m, x); }

/* ---------- ciclo: roda ao ligar e de hora em hora ---------- */
export async function estudarSemestre(agora = Date.now()) {
  await atualizarSemestre(agora);
  medirNoticias(agora);
  let evs = []; try { evs = eventosEntre({ de: agora - SEMESTRE, tipos: ['noticia-efeito'] }, 60000); } catch {}
  for (const m of MOEDAS) { const r = estudarMoeda(m, VH, evs, agora); if (r) INT[m] = r; }
  prepararContexto(agora); enriquecer();
  ultimoEstudo = agora;
  // a cada 6 h: o estudo do semestre vai para o livro (fica guardado) e vira lição dos robôs daquela moeda
  if (agora - ultimoRegistro >= 6 * H && Object.keys(INT).length) {
    ultimoRegistro = agora;
    for (const m of Object.keys(INT)) { const r = INT[m]; registrarEvento('estudo-mercado', { ator: 'inteligência', resumo: `${NOME_MOEDA[m] || m}: ${r.frases[0]}`, dados: { m, dias: r.dias, frases: r.frases, limiar: r.limiar, posFaixa: r.posFaixa, quedaDoTopo: r.quedaDoTopo, volPercentil: r.volPercentil, atual: r.atual, lideres: r.lideres, correlacoes: r.correlacoes } }); }
    for (const rb of S.robos) { const r = INT[rb.genoma.moeda]; if (r) licao(rb, `Estudo do semestre de ${NOME_MOEDA[rb.genoma.moeda]}: ${r.frases.slice(3, 6).join(' ')}`); }
  }
  log(`Inteligência de 6 meses: ${Object.values(INT).map(r => `${r.m} ${r.dias} d`).join(', ') || 'sem dados ainda'}.`);
}

// Indicadores do semestre em velas de 1 h (para o teste longo do estudo). Reaproveitados entre robôs; refeitos quando chegam velas novas.
const IH = {};
export function indicadoresHora(m) {
  const v = VH[m]; if (!v || v.length < 200) return null;
  const c = IH[m]; if (c && c.n === v.length) return c.I;
  const I = new Indicadores(v); IH[m] = { n: v.length, I }; return I;
}

export const resumoInteligencia = m => m ? INT[m] || null : { t: ultimoEstudo, moedas: Object.fromEntries(Object.entries(INT).map(([k, r]) => [k, { dias: r.dias, frases: r.frases, posFaixa: r.posFaixa, quedaDoTopo: r.quedaDoTopo, volPercentil: r.volPercentil, atual: r.atual, correlacoes: r.correlacoes, lideres: r.lideres }])) };
// frase curta para o estudo de cada robô
export const fraseRobo = m => { const r = INT[m]; return r ? `Semestre de ${NOME_MOEDA[m] || m}: ${r.frases[3] || r.frases[0]}` : ''; };
