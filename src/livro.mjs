// Livro de registros: operações fechadas (prontuário completo) e eventos de auditoria.
// É a fonte de verdade de todo histórico e de todos os indicadores dos painéis.
// Imutável: o banco recusa UPDATE e DELETE (gatilhos). Correções e informações posteriores
// (ex.: o que o preço fez depois da saída) entram como NOVOS eventos ligados à operação.
// Usa o SQLite embutido no Node (node:sqlite, Node 22.13+). Em Node mais antigo cai para arquivos
// JSONL só de acréscimo, com índice em memória (funciona, mas não escala para milhões de registros).
import fs from 'node:fs';
import path from 'node:path';
import { CFG } from './config.mjs';
import { log } from './util.mjs';

let db = null, mem = null; // um dos dois
const st = {};              // comandos preparados

const COLS = ['id', 'modo', 'robo', 'robo_nome', 'sala', 'ativo', 'par', 'direcao', 'estrategia', 'versao', 'entrada_t', 'entrada_preco', 'saida_t', 'saida_preco', 'qtd', 'capital', 'resultado', 'resultado_pct', 'taxas', 'duracao_s', 'motivo', 'categoria', 'regime', 'importada'];

export async function abrirLivro(arquivo = CFG.banco) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  let sqlite = null;
  if (arquivo !== ':memoria-jsonl:') {
    const aviso = process.emitWarning; process.emitWarning = () => {}; // esconde o aviso "experimental" do node:sqlite
    try { sqlite = await import('node:sqlite'); } catch { sqlite = null; } finally { process.emitWarning = aviso; }
  }
  if (sqlite) {
    db = new sqlite.DatabaseSync(arquivo);
    db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
      CREATE TABLE IF NOT EXISTS operacoes (id TEXT PRIMARY KEY, modo TEXT NOT NULL, robo TEXT NOT NULL, robo_nome TEXT, sala INTEGER, ativo TEXT, par TEXT, direcao TEXT,
        estrategia TEXT, versao INTEGER, entrada_t INTEGER, entrada_preco REAL, saida_t INTEGER, saida_preco REAL, qtd REAL, capital REAL, resultado REAL, resultado_pct REAL,
        taxas REAL, duracao_s INTEGER, motivo TEXT, categoria TEXT, regime TEXT, importada INTEGER DEFAULT 0, dados TEXT);
      CREATE INDEX IF NOT EXISTS op_saida ON operacoes(saida_t);
      CREATE INDEX IF NOT EXISTS op_robo ON operacoes(robo, saida_t);
      CREATE INDEX IF NOT EXISTS op_sala ON operacoes(sala, saida_t);
      CREATE INDEX IF NOT EXISTS op_ativo ON operacoes(ativo, saida_t);
      CREATE INDEX IF NOT EXISTS op_estrategia ON operacoes(estrategia, saida_t);
      CREATE INDEX IF NOT EXISTS op_resultado ON operacoes(resultado);
      CREATE TABLE IF NOT EXISTS eventos (seq INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER NOT NULL, modo TEXT, tipo TEXT NOT NULL, ator TEXT, robo TEXT, op TEXT, resumo TEXT, dados TEXT);
      CREATE INDEX IF NOT EXISTS ev_t ON eventos(t);
      CREATE INDEX IF NOT EXISTS ev_robo ON eventos(robo, t);
      CREATE INDEX IF NOT EXISTS ev_op ON eventos(op);
      CREATE INDEX IF NOT EXISTS ev_tipo ON eventos(tipo, t);
      CREATE TRIGGER IF NOT EXISTS op_sem_update BEFORE UPDATE ON operacoes BEGIN SELECT RAISE(ABORT, 'livro imutável: registre uma correção como evento'); END;
      CREATE TRIGGER IF NOT EXISTS op_sem_delete BEFORE DELETE ON operacoes BEGIN SELECT RAISE(ABORT, 'livro imutável'); END;
      CREATE TRIGGER IF NOT EXISTS ev_sem_update BEFORE UPDATE ON eventos BEGIN SELECT RAISE(ABORT, 'livro imutável'); END;
      CREATE TRIGGER IF NOT EXISTS ev_sem_delete BEFORE DELETE ON eventos BEGIN SELECT RAISE(ABORT, 'livro imutável'); END;`);
    // memória de 6 meses: velas de 1 hora por moeda (só horas fechadas; nunca alteradas)
    db.exec(`CREATE TABLE IF NOT EXISTS velas_hora (moeda TEXT NOT NULL, t INTEGER NOT NULL, o REAL, a REAL, b REAL, c REAL, v REAL, PRIMARY KEY (moeda, t));`);
    st.insVh = db.prepare('INSERT OR IGNORE INTO velas_hora (moeda,t,o,a,b,c,v) VALUES (?,?,?,?,?,?,?)');
    st.lerVh = db.prepare('SELECT t,o,a,b,c,v FROM velas_hora WHERE moeda = ? AND t >= ? ORDER BY t');
    st.insOp = db.prepare(`INSERT OR IGNORE INTO operacoes (${COLS.join(',')},dados) VALUES (${COLS.map(() => '?').join(',')},?)`);
    st.insEv = db.prepare('INSERT INTO eventos (t,modo,tipo,ator,robo,op,resumo,dados) VALUES (?,?,?,?,?,?,?,?)');
    st.getOp = db.prepare('SELECT * FROM operacoes WHERE id = ?');
    st.evOp = db.prepare('SELECT * FROM eventos WHERE op = ? ORDER BY seq');
    st.temOp = db.prepare('SELECT 1 FROM operacoes WHERE id = ?');
    log(`Livro de registros: SQLite em ${arquivo}`);
  } else {
    const dir = arquivo === ':memoria-jsonl:' ? null : arquivo.replace(/\.db$/, '');
    mem = { ops: [], evs: [], ids: new Set(), dir, seq: 0 };
    if (dir) {
      fs.mkdirSync(dir, { recursive: true });
      for (const [k, f] of [['ops', 'operacoes.jsonl'], ['evs', 'eventos.jsonl']]) {
        const a = path.join(dir, f); if (!fs.existsSync(a)) continue;
        for (const l of fs.readFileSync(a, 'utf8').split('\n')) if (l) try { mem[k].push(JSON.parse(l)); } catch {}
      }
      mem.ops.forEach(o => mem.ids.add(o.id)); mem.seq = mem.evs.at(-1)?.seq || 0;
    }
    log(`Livro de registros: arquivos JSONL (atualize o Node para 22.13+ para usar o SQLite)${dir ? ' em ' + dir : ''}`);
  }
}
export const motorLivro = () => db ? 'sqlite' : mem ? 'jsonl' : 'fechado';
export function fecharLivro() { try { db?.close(); } catch {} db = null; mem = null; }

const anexar = (f, o) => { if (mem.dir) fs.appendFileSync(path.join(mem.dir, f), JSON.stringify(o) + '\n'); };

// Grava uma operação fechada. Idempotente: a mesma operação (mesmo id) nunca entra duas vezes.
export function registrarOperacao(op) {
  const linha = Object.fromEntries(COLS.map(c => [c, op[c] ?? null]));
  linha.importada = op.importada ? 1 : 0;
  if (db) return st.insOp.run(...COLS.map(c => linha[c]), JSON.stringify(op.dados || {})).changes > 0;
  if (mem.ids.has(op.id)) return false;
  const o = { ...linha, dados: op.dados || {} }; mem.ids.add(op.id); mem.ops.push(o); anexar('operacoes.jsonl', o); return true;
}
export const existeOperacao = id => db ? !!st.temOp.get(id) : mem.ids.has(id);

// Evento de auditoria: quem (ator), o quê (tipo), sobre qual robô/operação, com os parâmetros usados.
export function registrarEvento(tipo, { ator = 'sistema', robo = null, op = null, resumo = '', dados = null } = {}) {
  const t = Date.now();
  if (db) { st.insEv.run(t, CFG.modo, tipo, ator, robo, op, resumo, dados ? JSON.stringify(dados) : null); return; }
  if (!mem) return;
  const e = { seq: ++mem.seq, t, modo: CFG.modo, tipo, ator, robo, op, resumo, dados };
  mem.evs.push(e); anexar('eventos.jsonl', e);
}

const lerDados = o => o && ({ ...o, dados: typeof o.dados === 'string' ? JSON.parse(o.dados || '{}') : (o.dados || {}) });
export function obterOperacao(id) {
  if (db) { const o = st.getOp.get(id); if (!o) return null; return { ...lerDados(o), eventos: st.evOp.all(id).map(lerDados) }; }
  const o = mem.ops.find(x => x.id === id); if (!o) return null;
  return { ...o, eventos: mem.evs.filter(e => e.op === id) };
}

/* ---------- consultas com filtro, ordenação e paginação no servidor ---------- */
const ORDENS = { data: 'saida_t', resultado: 'resultado', pct: 'resultado_pct', duracao: 'duracao_s', robo: 'robo_nome', ativo: 'ativo', capital: 'capital' };
function filtro(f = {}) {
  const w = [], a = [];
  const add = (sql, ...v) => { w.push(sql); a.push(...v); };
  if (f.robo) add('robo = ?', f.robo);
  if (f.sala != null && f.sala !== '') add('sala = ?', +f.sala);
  if (f.ativo) add('ativo = ?', f.ativo);
  if (f.estrategia) add('estrategia = ?', f.estrategia);
  if (f.direcao) add('direcao = ?', f.direcao);
  if (f.categoria) add('categoria = ?', f.categoria);
  if (f.motivo) add('motivo = ?', f.motivo);
  if (f.resultado === 'pos') add('resultado > 0'); else if (f.resultado === 'neg') add('resultado <= 0');
  if (f.de) add('saida_t >= ?', +f.de);
  if (f.ate) add('saida_t < ?', +f.ate);
  if (f.q) { const q = '%' + String(f.q).toLowerCase().slice(0, 40) + '%'; add('(lower(robo_nome) LIKE ? OR lower(robo) LIKE ? OR lower(ativo) LIKE ? OR lower(estrategia) LIKE ?)', q, q, q, q); }
  return { w: w.length ? 'WHERE ' + w.join(' AND ') : '', a };
}
function filtroJS(f = {}) {
  const q = f.q ? String(f.q).toLowerCase() : '';
  return o => (!f.robo || o.robo === f.robo) && (f.sala == null || f.sala === '' || o.sala === +f.sala) && (!f.ativo || o.ativo === f.ativo) &&
    (!f.estrategia || o.estrategia === f.estrategia) && (!f.direcao || o.direcao === f.direcao) && (!f.categoria || o.categoria === f.categoria) && (!f.motivo || o.motivo === f.motivo) &&
    (f.resultado !== 'pos' || o.resultado > 0) && (f.resultado !== 'neg' || o.resultado <= 0) && (!f.de || o.saida_t >= +f.de) && (!f.ate || o.saida_t < +f.ate) &&
    (!q || [o.robo_nome, o.robo, o.ativo, o.estrategia].some(x => String(x || '').toLowerCase().includes(q)));
}
const RESUMO = COLS.filter(c => c !== 'modo');

export function consultarOperacoes(f = {}) {
  const por = Math.min(200, Math.max(1, +f.por || 50)), pagina = Math.max(1, +f.pagina || 1);
  const col = ORDENS[f.ordem] || 'saida_t', dir = f.dir === 'asc' ? 'ASC' : 'DESC';
  if (db) {
    const { w, a } = filtro(f);
    const total = db.prepare(`SELECT count(*) n, coalesce(sum(resultado),0) soma, coalesce(sum(resultado > 0),0) pos FROM operacoes ${w}`).get(...a);
    const itens = db.prepare(`SELECT ${RESUMO.join(',')} FROM operacoes ${w} ORDER BY ${col} ${dir}, id ${dir} LIMIT ? OFFSET ?`).all(...a, por, (pagina - 1) * por);
    return { total: total.n, soma: total.soma, positivas: total.pos, pagina, por, paginas: Math.max(1, Math.ceil(total.n / por)), itens };
  }
  const lista = mem.ops.filter(filtroJS(f)).sort((x, y) => { const d = (x[col] > y[col]) - (x[col] < y[col]); return dir === 'ASC' ? d : -d; });
  return { total: lista.length, soma: lista.reduce((s, o) => s + o.resultado, 0), positivas: lista.filter(o => o.resultado > 0).length, pagina, por, paginas: Math.max(1, Math.ceil(lista.length / por)),
    itens: lista.slice((pagina - 1) * por, pagina * por).map(o => Object.fromEntries(RESUMO.map(c => [c, o[c]]))) };
}

// Colunas numéricas leves de todas as operações do filtro (para métricas, rankings e gráficos).
const LEVES = ['id', 'robo', 'robo_nome', 'sala', 'ativo', 'estrategia', 'versao', 'entrada_t', 'saida_t', 'capital', 'resultado', 'resultado_pct', 'taxas', 'duracao_s', 'motivo', 'categoria', 'regime', 'importada'];
export function operacoesLeves(f = {}) {
  if (db) { const { w, a } = filtro(f); return db.prepare(`SELECT ${LEVES.join(',')} FROM operacoes ${w} ORDER BY saida_t ASC`).all(...a); }
  return mem.ops.filter(filtroJS(f)).sort((x, y) => x.saida_t - y.saida_t).map(o => Object.fromEntries(LEVES.map(c => [c, o[c]])));
}
// Prontuários completos (com dados) do filtro, do mais recente para trás: usado pela análise de erros.
export function operacoesCompletas(f = {}, limite = 400) {
  if (db) { const { w, a } = filtro(f); return db.prepare(`SELECT * FROM operacoes ${w} ORDER BY saida_t DESC LIMIT ?`).all(...a, limite).map(lerDados); }
  return mem.ops.filter(filtroJS(f)).sort((x, y) => y.saida_t - x.saida_t).slice(0, limite);
}
// Exportação: itera em blocos para não carregar tudo de uma vez.
export function* iterarOperacoes(f = {}, maximo = 200000) {
  const bloco = 2000;
  for (let p = 1; (p - 1) * bloco < maximo; p++) {
    let itens;
    if (db) { const { w, a } = filtro(f); itens = db.prepare(`SELECT ${RESUMO.join(',')} FROM operacoes ${w} ORDER BY saida_t DESC, id DESC LIMIT ? OFFSET ?`).all(...a, bloco, (p - 1) * bloco); }
    else itens = mem.ops.filter(filtroJS(f)).sort((x, y) => y.saida_t - x.saida_t).slice((p - 1) * bloco, p * bloco);
    for (const o of itens) yield o;
    if (itens.length < bloco) return;
  }
}

export function consultarEventos(f = {}) {
  const por = Math.min(200, Math.max(1, +f.por || 50)), pagina = Math.max(1, +f.pagina || 1);
  if (db) {
    const w = [], a = [];
    if (f.robo) { w.push('robo = ?'); a.push(f.robo); }
    if (f.tipo) { w.push('tipo = ?'); a.push(f.tipo); }
    if (f.op) { w.push('op = ?'); a.push(f.op); }
    if (f.de) { w.push('t >= ?'); a.push(+f.de); }
    if (f.ate) { w.push('t < ?'); a.push(+f.ate); }
    const W = w.length ? 'WHERE ' + w.join(' AND ') : '';
    const total = db.prepare(`SELECT count(*) n FROM eventos ${W}`).get(...a).n;
    return { total, pagina, por, paginas: Math.max(1, Math.ceil(total / por)), itens: db.prepare(`SELECT * FROM eventos ${W} ORDER BY seq DESC LIMIT ? OFFSET ?`).all(...a, por, (pagina - 1) * por).map(lerDados) };
  }
  const l = mem.evs.filter(e => (!f.robo || e.robo === f.robo) && (!f.tipo || e.tipo === f.tipo) && (!f.op || e.op === f.op) && (!f.de || e.t >= +f.de) && (!f.ate || e.t < +f.ate)).reverse();
  return { total: l.length, pagina, por, paginas: Math.max(1, Math.ceil(l.length / por)), itens: l.slice((pagina - 1) * por, pagina * por) };
}
// Eventos de um intervalo (vários tipos), em ordem cronológica, sem paginação (limitado). Usado pelo diagnóstico.
export function eventosEntre({ de = 0, ate = Date.now() + 1, tipos = null, robo = null } = {}, limite = 20000) {
  if (db) {
    const w = ['t >= ?', 't < ?'], a = [+de, +ate];
    if (tipos?.length) { w.push(`tipo IN (${tipos.map(() => '?').join(',')})`); a.push(...tipos); }
    if (robo) { w.push('robo = ?'); a.push(robo); }
    return db.prepare(`SELECT * FROM (SELECT * FROM eventos WHERE ${w.join(' AND ')} ORDER BY seq DESC LIMIT ?) ORDER BY seq ASC`).all(...a, limite).map(lerDados);
  }
  return mem.evs.filter(e => e.t >= de && e.t < ate && (!tipos?.length || tipos.includes(e.tipo)) && (!robo || e.robo === robo)).slice(-limite);
}
export function contarOperacoes() { return db ? db.prepare('SELECT count(*) n FROM operacoes').get().n : mem?.ops.length || 0; }

// ---- velas de 1 hora (memória de 6 meses) ----
export function gravarVelasHora(m, lista) {
  let n = 0;
  if (db) { db.exec('BEGIN'); try { for (const x of lista) n += st.insVh.run(m, x.t, x.o, x.a, x.b, x.c, x.v ?? null).changes; db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return n; }
  if (!mem) return 0;
  const vh = (mem.vh ||= {}), ex = (vh[m] ||= new Map());
  for (const x of lista) if (!ex.has(x.t)) { ex.set(x.t, x); n++; }
  return n;
}
export function lerVelasHora(m, de = 0) {
  if (db) return st.lerVh.all(m, +de);
  return [...(mem?.vh?.[m]?.values() || [])].filter(x => x.t >= de).sort((a, b) => a.t - b.t);
}
