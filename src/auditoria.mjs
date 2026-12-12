// Uma observação por rodada e operador. Sem I/O no caminho da decisão.
export function observar(r, motivo, t, detalhes = []) {
  const a = r.auditoria ??= { desde:t, total:0, motivos:{}, recentes:[] };
  a.total++;
  a.motivos[motivo] = (a.motivos[motivo] || 0) + 1;
  const u = a.recentes.at(-1);
  const ativo = r.moedaPos || r.genoma.moeda;
  if (u?.motivo === motivo && u.versao === r.versao && u.ativo === ativo && t-u.t < 600000 && JSON.stringify(detalhes)===JSON.stringify(u.detalhes)) {
    u.n++; u.ate=t;
  } else {
    a.recentes.push({t,ate:t,n:1,motivo,detalhes,ativo,versao:r.versao});
    a.recentes = a.recentes.slice(-12);
  }
}
export const valido = (tick, agora) => Number.isFinite(tick) && tick > 0 && tick<=agora && agora-tick<=120000;
export function separar(amostras) {
  const lista=amostras.filter(a=>Number.isFinite(a.t)).sort((a,b)=>a.t-b.t);
  const corte=lista[Math.floor(lista.length*.7)]?.t ?? Infinity;
  return { treino:lista.filter(a=>a.t<corte), teste:lista.filter(a=>a.t>=corte && a.abriu>=corte) };
}

// Pré-registro local. Comparações descritivas em dois dias futuros disjuntos.
// Único uso da janela por robô. Nunca promove, mesmo com resultado positivo.
export function acompanhar(r,candidata,velas,agora,simular,contexto,tentativas) {
  const dia=86400000;
  let exp=r.experimento;
  if(exp && exp.status==='pendente') {
    if (agora < exp.inicio+2*dia) return;
    exp.status='inconclusivo';
    const v=velas[exp.base.moeda]?.filter(x=>x.t>=exp.inicio && x.t<exp.inicio+2*dia) || [];
    if(contexto!==exp.contexto || v.length!==2880 ||
      !v.every((x,i)=>x.t===exp.inicio+i*60000 && x.c>0 && Number.isFinite(x.c))) return;
    exp.janelas=[0,1440].map(i=>[exp.base,exp.candidata].map(g=> {
      const {trades,ret,queda,exp:media}=simular(g,v.slice(i,i+1440));
      return {trades,ret,queda,media};
    }));
    exp.status='medido';
    return;
  }
  if(!candidata || candidata.moeda!==r.genoma.moeda) return;
  if(exp) r.ensaios=[...(r.ensaios||[]),exp].slice(-8);
  r.experimento={inicio:(Math.floor(agora/dia)+1)*dia,versao:r.versao,
    base:structuredClone(r.genoma),candidata:structuredClone(candidata),
    contexto,tentativas,status:'pendente'};
}
