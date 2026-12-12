import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {observar, valido, separar, acompanhar} from '../src/auditoria.mjs';
import {reservar,coletar,html} from '../ferramentas/supervisor-v2.mjs';

test('100 mil rodadas, contagem exata e memória limitada',()=>{
 const r={versao:1,genoma:{moeda:'ETH'}};
 for(let i=0;i<100000;i++)observar(r,'tendência',i*2000);
 assert.equal(r.auditoria.total,100000);
 assert.equal(r.auditoria.motivos.tendência,100000);
 assert.equal(r.auditoria.recentes.length,12);
 assert.ok(r.auditoria.recentes.at(-1).n>1);
});
test('preço ausente, vencido ou futuro',()=>{
 assert.ok(valido(1,120001));
 for(const x of [null,0,1,120003,NaN])assert.ok(!valido(x,120002));
});
test('corte temporal sem empates ou posições cruzando o corte',()=>{
 const {treino,teste}=separar([1,2,3,4,5,6,8,8,9,10].map(t=>({t,abriu:t-1})));
 assert.equal(treino.at(-1).t,6);assert.deepEqual(teste.map(a=>a.t),[9,10]);
});
test('ensaio congela versão, não reutiliza janela e recusa lacunas',()=>{
 for(const n of [2880,2879]) {
 const r={genoma:{moeda:'BTC'},versao:3},g={moeda:'BTC',stop:1};
 acompanhar(r,g,{},42,null,'cfg',648);g.stop=2;
 const e=r.experimento;assert.equal(e.candidata.stop,1);
 const v=Array.from({length:n},(_,i)=>({t:e.inicio+i*60000,c:1}));let calls=0;
 const sim=(_,a)=>{calls++;assert.equal(a.length,1440);return {trades:1,ret:0,queda:0,exp:0}};
 for(let i=0;i<2;i++)acompanhar(r,null,{BTC:v},e.inicio+2*86400000,sim,'cfg',648);
 assert.equal(calls,n===2880?4:0);assert.equal(r.versao,3);assert.equal(e.status,n===2880?'medido':'inconclusivo');
 }
});
test('limite sobrevive a reinício e virada UTC',()=>{
 const c=reservar(null,23*3600000);
 assert.equal(reservar(structuredClone(c),86400000),null);
 assert.equal(reservar(c,29*3600000).tentativas,1);
 assert.equal(reservar({...c,tentativas:4,ultima:0},23*3600000),null);
});
test('motor isolado, 27 canais, persistência, falha HTTP e estado inválido',async t=>{
 const d=await mkdtemp(join(tmpdir(),'v2-'));
 process.env.DADOS_DIR=d;process.env.SUPERVISOR_V2_DIR=join(d,'supervisor');
 process.env.AUDITORIA_MOTOR='1';process.env.TENTATIVAS='1';
 const livro=await import('../src/livro.mjs'), estado=await import('../src/estado.mjs');
 const {criarServidor}=await import('../src/web.mjs');
 const {decidir}=await import('../src/operar.mjs');
 const {estudar}=await import('../src/estudo.mjs');
 const {registrarPreco}=await import('../src/mercado.mjs');
 await livro.abrirLivro();await estado.carregar();
 const s=estado.S, inicio=Math.floor(Date.now()/60000)*60000;
 for(const m of Object.keys(s.velas))for(let j=800;j>=0;j--)registrarPreco(m,100+Math.sin(j/30),inicio-j*60000);
 const {abrirTreino,gerirTreino}=await import('../src/escalacao.mjs');
 const r=s.robos[0],g=structuredClone(r.genoma);
 assert.ok(abrirTreino(r,g.moeda,100,inicio));
 r.genoma.stop=99;
 const op=gerirTreino(r,50,0,inicio+2000);
 assert.equal(op.motivo,'stop');assert.deepEqual(op.genoma,g);
 assert.ok(Math.abs(op.pct-(50*(1-.0005)*(1-.001)**2/(100*1.0005)-1))<1e-6);
 r.genoma=g;
 const versoes=s.robos.map(r=>r.versao);
 decidir();await estudar();await estado.salvar();
 assert.deepEqual(s.robos.map(r=>r.versao),versoes);
 const server=criarServidor();
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 t.after(async()=>{server.close();await rm(d,{recursive:true,force:true})});
 const url=process.env.SUPERVISOR_URL='http://127.0.0.1:'+server.address().port;
 assert.equal((await fetch(url+'/interno/auditoria',{headers:{'X-Forwarded-For':'127.0.0.1'}})).status,404);
 await coletar(false);await coletar(false);
 const file=join(process.env.SUPERVISOR_V2_DIR,'estado.json'), saved=await readFile(file,'utf8'), data=JSON.parse(saved);
 assert.equal(data.fatos.length,2);assert.equal(data.ultima.total,27);
 assert.ok(data.ultima.robos.every(r=>r.auditoria.total===1));
 assert.equal(html(data).match(/<details>/g).length,27);
 if(process.env.FIXTURE_HTML)await writeFile(process.env.FIXTURE_HTML,html(data));
 const falha=createServer((q,res)=>{res.writeHead(503);res.end()});
 await new Promise(ok=>falha.listen(0,'127.0.0.1',ok));t.after(()=>falha.close());
 process.env.SUPERVISOR_URL='http://127.0.0.1:'+falha.address().port;
 await assert.rejects(coletar(false),/503/);
 falha.close();await assert.rejects(coletar(false));
 assert.equal(await readFile(file,'utf8'),saved);
 await writeFile(file,'{');await assert.rejects(coletar(false));assert.equal(await readFile(file,'utf8'),'{');
 await writeFile(join(d,'estado.json'),'{');await assert.rejects(estado.carregar());
});

test('IA simulada preserva análise válida ao receber resposta incompleta ou timeout',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ia-teste-'));
 process.env.SUPERVISOR_V2_DIR=dir;process.env.SUPERVISOR_URL='http://127.0.0.1';
 process.env.OPENAI_API_KEY='somente-fixture';process.env.OPENAI_MODEL='fixture';
 process.env.AUDITORIA_MOTOR='0';
 const file=join(dir,'estado.json'), original=globalThis.fetch;
 t.after(async()=>{globalThis.fetch=original;await rm(dir,{recursive:true,force:true})});
 let calls=0;
 globalThis.fetch=async(url,opt)=>{
   const path=new URL(url).pathname;
   if(path==='/v1/responses'){
     assert.equal(JSON.parse(opt.body).store,false);
     assert.ok(!opt.body.includes('somente-fixture'));
     calls++;
     if(calls===3)throw new Error('timeout');
     return Response.json({status:calls===1?'completed':'incomplete',output:[{type:'message',content:[{type:'output_text',text:calls===1?'válido':'truncado'}]}],usage:{total_tokens:120}});
   }
   assert.equal(opt.method,'GET');
   const base={modo:'paper',robos:27,ok:true,livro:'sqlite',operacoesNoLivro:2,itens:[],total:0};
   return Response.json(path.endsWith('/robos')?Array.from({length:27},(_,i)=>({id:'r'+i})):base);
 };
 const pausa=()=>new Promise(ok=>setTimeout(ok,8));
 await assert.rejects(coletar(true),/sem IA/);
 await coletar(false);await pausa();await coletar(true);await pausa();await coletar(true);assert.equal(calls,1);
 for(const motivo of [/incompleto/,/indisponível/]) {
  const d=JSON.parse(await readFile(file));d.consumo.ultima-=21600001;
  await writeFile(file,JSON.stringify(d));await pausa();
  await assert.rejects(coletar(true),motivo);
  const out=JSON.parse(await readFile(file));assert.equal(out.relatorio.texto,'válido');assert.equal(out.memoria.length,1);assert.ok(out.consumo.alerta);
 }
 assert.equal(calls,3);
});
