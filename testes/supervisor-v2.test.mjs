import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapshot, comparar, resumirEventos, laboratorio, html, autenticar } from '../ferramentas/supervisor-v2.mjs';
const now=Date.UTC(2026,11,12,18);
function fixture(t=now,modo='paper'){
 const ticks=Object.fromEntries(['BTC','ETH','SOL','DOGE','BNB','XAU'].map(x=>[x,t]));
 const precos=Object.fromEntries(Object.keys(ticks).map(x=>[x,100]));
 return snapshot([{id:'a',nome:'<script>bad</script>',moeda:'BTC',versao:1,metricas:{n:2,liquido:1}}],{modo,ticks,robos:1,operacoesNoLivro:2},{ok:true,robos:1,fonte:'mock'},{modo,precos},{taxa:.001,slippage:.0005},t);
}
test('modo paper obrigatório',()=>assert.throws(()=>fixture(now,'real'),/recusada/));
test('timestamp e cotações numéricas',()=>{const a=fixture();assert.equal(a.ticks.BTC.fresco,true);assert.equal(a.ticks.XAU.idadeSeg,0);});
test('evolução histórica não inventa operações após reset',()=>{const a=fixture(),b=fixture(now+1000);b.opsLivro=1;b.robos[0].n=1;assert.equal(comparar(a,b).opsNovas,null);assert.equal(comparar(a,b).robos[0].deltaUsd,null);});
test('laboratório registra uma vez e inclui custos',()=>{const a=fixture(),e=[{itens:[{id:'e1',t:now,ativo:'BTC',tipo:'ordem-bloqueada',robo:'a'}]}];const s={vistos:[],pendentes:[],resultados:[]};const b=laboratorio(s,a,e);assert.equal(b.pendentes.length,2);const c=laboratorio(b,fixture(now+900000),e);assert.equal(c.pendentes.length,1);assert.ok(c.resultados[0].retorno<0);assert.equal(c.resultados[0].status,'medido');});
test('laboratório não inventa fechamento se perdeu a janela',()=>{const a=fixture(),e=[{itens:[{id:'e1',t:now,ativo:'BTC',tipo:'ordem-bloqueada',robo:'a'}]}];const b=laboratorio({vistos:[],pendentes:[],resultados:[]},a,e);const c=laboratorio(b,fixture(now+7200000),[]);assert.equal(c.resultados.length,2);assert.ok(c.resultados.every(x=>x.retorno===null));});
test('eventos filtrados por modo e tempo, truncamento explícito',()=>{const out=resumirEventos([{tipo:'ordem-bloqueada',resposta:{total:3,itens:[{seq:1,t:now,modo:'paper',tipo:'ordem-bloqueada',dados:{moeda:'BTC'}},{seq:2,t:now,modo:'real',tipo:'ordem-bloqueada'}]}}],now);assert.equal(out[0].itens.length,1);assert.equal(out[0].truncado,true);});
test('painel escapa HTML e exige credencial exclusiva',()=>{const h=html({ultima:fixture(),memoria:[],pendentes:[],resultados:[]});assert.ok(h.includes('&lt;script&gt;'));assert.ok(!h.includes('<script>'));const s='senha-exclusiva-123456789';assert.equal(autenticar('Basic '+Buffer.from('admin:'+s).toString('base64'),s),true);assert.equal(autenticar('Basic '+Buffer.from('admin:errado').toString('base64'),s),false);});
