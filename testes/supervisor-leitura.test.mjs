import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
const exec = promisify(execFile);
const script = fileURLToPath(new URL('../ferramentas/supervisor-leitura.mjs', import.meta.url));
async function fixture(t, modo = 'paper', status = 200) {
  const dir = await mkdtemp(join(tmpdir(), 'supervisor-test-'));
  const requests = [];
  const server = createServer((req, res) => {
    requests.push([req.method, req.url]);
    const data = {
      '/api/central/robos': [{id:'a',estado:'ativo',posicao:{}, atividade:'segurando'}, {id:'b',estado:'observacao',atividade:'treino: posição virtual em BTC'}],
      '/api/central/sistema': {modo, ticks:{BTC:Date.now(), XAU:Date.now()-180000}},
      '/api/saude': {ok:true,fonte:'mock'}
    }[req.url];
    res.writeHead(data ? status : 404, {'Content-Type':'application/json'});
    res.end(JSON.stringify(data || {}));
  });
  await new Promise((r) => server.listen(0,'127.0.0.1',r));
  t.after(async () => { await new Promise(r=>server.close(r)); await rm(dir,{recursive:true,force:true}); });
  const env = {...process.env, SUPERVISOR_URL:'http://127.0.0.1:'+server.address().port, DADOS_DIR:dir, OPENAI_API_KEY:'', OPENAI_MODEL:''};
  return {dir, requests, run:(...args)=>exec(process.execPath,[script,...args],{env,timeout:10000})};
}
test('coleta paper somente GET, identifica treino e tick atrasado, grava JSONL', async t => {
  const f=await fixture(t); await f.run();
  const d=JSON.parse(await readFile(join(f.dir,'supervisor','telemetria.jsonl'),'utf8'));
  assert.equal(d.total,2); assert.equal(d.abertasPaper,1); assert.equal(d.treinosVisiveis,1);
  assert.equal(d.alertas.length,1); assert.equal(d.alertas[0].ativo,'XAU');
  assert.equal(f.requests.length,3); assert.ok(f.requests.every(([m])=>m==='GET'));
});
test('recusa ambiente diferente de paper', async t => {
  const f=await fixture(t,'real'); await assert.rejects(f.run(),e=>e.code===1&&e.stderr.includes('coleta recusada'));
  await assert.rejects(readFile(join(f.dir,'supervisor','telemetria.jsonl')),{code:'ENOENT'});
});
test('falha HTTP não cria telemetria enganosa', async t => {
  const f=await fixture(t,'paper',503); await assert.rejects(f.run(),e=>e.code===1&&e.stderr.includes('HTTP 503'));
  await assert.rejects(readFile(join(f.dir,'supervisor','telemetria.jsonl')),{code:'ENOENT'});
});
test('IA exige credenciais locais e não inicia coleta sem elas', async t => {
  const f=await fixture(t); await assert.rejects(f.run('--ia'),e=>e.code===1&&e.stderr.includes('Defina OPENAI_API_KEY')); assert.equal(f.requests.length,0);
});
