// Supervisor para rodar a sala no Docker com uma imagem pública (node:22-alpine), sem build.
// 1) baixa o código do GitHub, 2) confere a sintaxe, 3) liga o servidor,
// 4) a cada 2 min confere se há versão nova; se houver, baixa, testa e reinicia.
// Os dados ficam em /app/dados (volume do Docker) e nunca são apagados por uma atualização.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const REPO = process.env.REPO || 'cddaniell/sala-ao-vivo';
const RAMO = process.env.RAMO || 'main';
const BASE = process.env.BASE_DIR || '/app', ATUAL = path.join(BASE, 'codigo');
const MINUTOS = +process.env.ATUALIZAR_MIN || 2;
const log = (...a) => console.log(new Date().toISOString(), '[supervisor]', ...a);
const UA = { 'User-Agent': 'sala-ao-vivo-supervisor' };
const hashArq = f => { try { return crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex'); } catch { return ''; } };
const EU = hashArq(fileURLToPath(import.meta.url));

async function ultimoCommit() {
  const r = await fetch(`https://api.github.com/repos/${REPO}/commits/${RAMO}`, { headers: { ...UA, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('GitHub respondeu ' + r.status);
  return (await r.json()).sha;
}

// baixa o código de um commit, confere a sintaxe e devolve a pasta pronta
async function baixar(ref) {
  const tmp = fs.mkdtempSync(path.join(BASE, 'novo-'));
  const r = await fetch(`https://codeload.github.com/${REPO}/tar.gz/${ref}`, { headers: UA, signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error('download respondeu ' + r.status);
  const tgz = path.join(tmp, 'codigo.tar.gz');
  fs.writeFileSync(tgz, Buffer.from(await r.arrayBuffer()));
  execFileSync('tar', ['-xzf', tgz, '-C', tmp]); fs.rmSync(tgz);
  const raiz = path.join(tmp, fs.readdirSync(tmp)[0]);
  const arquivos = [path.join(raiz, 'servidor.mjs'), ...fs.readdirSync(path.join(raiz, 'src')).filter(f => f.endsWith('.mjs')).map(f => path.join(raiz, 'src', f))];
  for (const f of arquivos) {
    try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
    catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw new Error(`erro de sintaxe em ${path.basename(f)}: ${String(e.stderr).slice(0, 300)}`); }
  }
  return { tmp, raiz };
}
function instalar({ tmp, raiz }, sha) {
  fs.rmSync(ATUAL, { recursive: true, force: true });
  fs.renameSync(raiz, ATUAL); fs.rmSync(tmp, { recursive: true, force: true });
  fs.writeFileSync(path.join(BASE, 'versao.txt'), sha);
}

let filho = null, parando = false;
function ligar() {
  log('Ligando o servidor...');
  filho = spawn(process.execPath, ['--max-old-space-size=512', 'servidor.mjs'], { cwd: ATUAL, stdio: 'inherit', env: { ...process.env, DADOS_DIR: path.join(BASE, 'dados'), PORTA: process.env.PORTA || '80' } });
  filho.on('exit', (c, s) => { filho = null; if (!parando) { log(`Servidor saiu (${c ?? s}). Religando em 5 s.`); setTimeout(ligar, 5000); } });
}
function desligar() {
  return new Promise(res => {
    if (!filho) return res();
    parando = true; const f = filho;
    const t = setTimeout(() => f.kill('SIGKILL'), 20000);
    f.once('exit', () => { clearTimeout(t); parando = false; res(); });
    f.kill('SIGTERM'); // o servidor salva o estado antes de sair
  });
}

let versao = fs.existsSync(path.join(BASE, 'versao.txt')) ? fs.readFileSync(path.join(BASE, 'versao.txt'), 'utf8').trim() : '';
async function conferir(primeira = false) {
  try {
    let sha; try { sha = await ultimoCommit(); } catch (e) { if (primeira && !fs.existsSync(ATUAL)) sha = RAMO; else throw e; }
    if (sha === versao && fs.existsSync(ATUAL)) return;
    log(`Versão nova: ${sha.slice(0, 7)}. Baixando...`);
    const novo = await baixar(sha);
    await desligar(); instalar(novo, sha); versao = sha;
    // se o próprio supervisor mudou, sai para o Docker religar com a versão nova
    if (hashArq(path.join(ATUAL, 'docker', 'supervisor.mjs')) && hashArq(path.join(ATUAL, 'docker', 'supervisor.mjs')) !== EU && !primeira) { log('Supervisor atualizado: reiniciando o contêiner.'); process.exit(0); }
    ligar(); log(`Rodando a versão ${sha.slice(0, 7)}.`);
  } catch (e) {
    log('Não atualizei:', e.message);
    if (!filho && fs.existsSync(ATUAL)) ligar();
  }
}

fs.mkdirSync(path.join(BASE, 'dados'), { recursive: true });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { log('Desligando...'); await desligar(); process.exit(0); });
await conferir(true);
if (!filho && fs.existsSync(ATUAL)) ligar();
setInterval(conferir, MINUTOS * 60000);
