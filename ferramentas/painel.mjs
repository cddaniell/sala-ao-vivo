const esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=2)=>Number.isFinite(n)?n.toLocaleString('pt-BR',{maximumFractionDigits:d}):'—';
const data=t=>t?new Date(t).toLocaleString('pt-BR',{timeZone:'America/Araguaina'}):'—';
const bloco=(label,n)=>'<div><small>'+esc(label)+'</small><strong>'+esc(n)+'</strong></div>';
export function html(s) {
 const a=s.ultima,r=s.relatorio,b=s.consumo, atrasada=!a||Date.now()-a.ms>420000;
 const cards=(a?.robos||[]).map(x=>{
   const c=x.auditoria;
   return `<details><summary>${esc(x.nome)} · ${esc(x.ativo)} <b>v${esc(x.versao)}</b>
   <span>${esc(x.estado)} · ${fmt(x.n)} operações · US$ ${fmt(x.liquido)}</span></summary>
   <p>${esc(x.atividade)}</p><p>${esc(x.regra)}</p>
   <p>Expectativa US$ ${fmt(x.expectativaUsd,4)} · Custos US$ ${fmt(x.taxas)} · Queda máxima ${fmt(x.dd==null?null:x.dd*100)}% · Stop ${fmt(x.stop,6)}</p>
   <p>Última saída · ${esc(x.saida?.motivo)} · ${data(x.saida?.fechou)} · US$ ${fmt(x.saida?.res)}</p>
   <p>Ensaio · ${esc(x.ensaio?.status)} · Início ${data(x.ensaio?.inicio)}</p>
   ${x.ensaio?.janelas?.map((j,i)=>'<p>Dia '+(i+1)+' · Base / candidata<br>'+j.map(v=>fmt(v.trades)+' ops · retorno '+fmt(v.ret*100,3)+'% · queda '+fmt(v.queda*100,3)+'%').join('<br>')+'</p>').join('')||''}
   <h3>${fmt(c?.total)} rodadas desde ${data(c?.desde)}</h3>
   ${Object.entries(c?.motivos||{}).sort((a,b)=>b[1]-a[1]).map(([k,n])=>'<div class="row">'+esc(k)+'<b>'+fmt(n)+'</b></div>').join('')}
   <ol>${(c?.recentes||[]).slice(-5).reverse().map(e=>'<li>'+data(e.ate)+' · '+esc(e.motivo)+' × '+fmt(e.n)+' '+esc(e.detalhes?.join(' · '))+'</li>').join('')}</ol></details>`;
 }).join('');
 return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <title>Inteligência | Sala ao Vivo</title><style>
 *{box-sizing:border-box}body{margin:auto;padding:clamp(16px,4vw,52px);max-width:1220px;background:#091219;color:#edf5f8;font:15px/1.55 system-ui;overflow-wrap:anywhere}
 nav,.row{display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px}a,b{color:#61debf}a{text-underline-offset:4px}h1{font-size:clamp(29px,5vw,52px);letter-spacing:-.04em;margin:20px 0 0}h2{font-size:21px;margin:28px 0 12px}h3,small,summary span{display:block;color:#a9bfcf;font-size:14px}
 .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:10px;align-items:start}
 .stats{grid-template-columns:repeat(auto-fit,minmax(132px,1fr));margin-top:22px}section,details,.stats div{padding:16px;background:#11222e;border:1px solid #25414c;border-radius:12px;min-width:0}
 strong{display:block;font-size:24px}summary{cursor:pointer;font-weight:600}summary span{font-weight:400;margin-top:6px}
 .row{padding:7px 0;border-bottom:1px solid #24404d}pre{font:inherit;white-space:pre-wrap;max-width:85ch}.alert{color:#ffcc86}ol{padding-left:20px}details[open]{border-color:#61debf}
 </style><nav><a href="/central.html">← Sala ao Vivo</a><a href="/supervisor/">Atualizar</a><a href="/supervisor/relatorio.json">Exportar JSON privado</a></nav>
 <h1>Inteligência da sala</h1><small>SUPERVISOR V2 · PAPER · SOMENTE LEITURA · ${data(a?.ms)} (Brasília)</small>
 <div class="grid stats">${bloco('Robôs',a?.total)+bloco('Abertas',a?.abertas)+bloco('Encerradas',a?.opsLivro)+bloco('Alertas',a?.alertas.length)+bloco('Chamadas IA · UTC',fmt(b?.tentativas||0)+' / 4')}</div>
 <div class="alert">${atrasada?'<p>Coleta ausente ou desatualizada</p>':''}${(a?.alertas||[]).map(t=>'<p>'+esc(t)+'</p>').join('')}${b?.alerta?esc(b.alerta):''}</div>
 <h2>OpenAI · última análise completa</h2><section><small>${data(r?.t)} · ${esc(r?.modelo)} · ${fmt(b?.tokens)} tokens confirmados em ${esc(b?.dia)} UTC · ${s.memoria.length} análises em memória</small><pre>${esc(r?.texto||'Aguardando análise.')}</pre></section>
 <h2>Mercados</h2><div class="grid">${Object.entries(a?.ticks||{}).map(([k,t])=>'<section><b>'+esc(k==='XAU'?'XAU · proxy PAXG':k)+'</b><strong>'+fmt(t.preco,6)+'</strong>'+esc(t.origem)+' · '+fmt(t.idadeSeg)+' s · '+(t.fresco?'recente':'inválido')+'</section>').join('')}</div>
 <h2>Decisões individuais</h2><p>Abra o cartão para ver a regra, os custos e os motivos por rodada. Uma rodada pode repetir um sinal.</p><div class="grid">${cards}</div>
 <h2>Desde a coleta anterior</h2><section>Encerramentos · ${fmt(s.comparacao?.opsNovas)}<br>Regras exibidas iguais · ${esc(a?.regrasIdenticas?.map(g=>g.join(', ')).join(' / ')||'nenhuma observada')}</section>
 <h2>Eventos em 24 horas</h2><section>${(a?.eventos||[]).map(x=>'<div class="row">'+esc(x.tipo)+'<b>'+x.itens.length+' lidos de '+fmt(x.total)+'</b></div>').join('')}<small>Registros amostrados e deduplicados. Consulte as rodadas para os totais do motor.</small></section>
 <h2>Laboratório · simulação</h2><section>${s.pendentes.length} pendentes · ${s.resultados.length} medições recentes. Retorno desde a coleta com custos, sem reproduzir stops. Ensaios em velas fechadas aparecem nos cartões. Amostras podem ser correlacionadas.
 ${s.resultados.slice(-20).reverse().map(x=>'<div class="row">'+esc(x.robo)+' · '+esc(x.ativo)+' · '+esc(x.horizonte)+' min <b>'+(x.retorno==null?'sem amostra':fmt(x.retorno*100,3)+'%')+'</b></div>').join('')}</section></html>`;
}
