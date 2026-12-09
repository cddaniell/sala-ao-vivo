// Calendário econômico da semana (Fed, inflação, payroll...). Fonte: Forex Factory (feed público).
import { S, diario } from './estado.mjs';
import { pegar, log } from './util.mjs';

export let calendarioOk = false;
export async function buscarCalendario() {
  try {
    const d = await pegar('https://nfs.faireconomy.media/ff_calendar_thisweek.json');
    if (!Array.isArray(d)) throw new Error('formato inesperado');
    S.calendario = d.filter(e => ['USD', 'EUR', 'CNY', 'GBP', 'JPY', 'ALL'].includes(e.country) && ['High', 'Medium'].includes(e.impact))
      .map(e => ({ titulo: String(e.title || '').slice(0, 120), pais: e.country, t: new Date(e.date).toISOString(), impacto: e.impact === 'High' ? 'alto' : 'médio', previsao: e.forecast || '', anterior: e.previous || '' }))
      .filter(e => e.titulo && !isNaN(new Date(e.t)));
    S.calendarioT = Date.now(); calendarioOk = true; log(`Calendário: ${S.calendario.length} eventos na semana.`);
  } catch (e) { calendarioOk = false; log('Calendário falhou (sigo sem ele):', e.message); }
}

// Evento forte = impacto alto nos EUA, de 10 min antes até 20 min depois
export function eventoForte(agora = Date.now()) {
  return (S?.calendario || []).find(e => e.impacto === 'alto' && e.pais === 'USD' && agora > new Date(e.t) - 10 * 60000 && agora < +new Date(e.t) + 20 * 60000);
}

let avisoEvento = '';
export function vigiarCalendario() {
  const ev = eventoForte(), agora = Date.now();
  const prox = (S.calendario || []).find(e => e.impacto === 'alto' && e.pais === 'USD' && new Date(e.t) - agora > 0 && new Date(e.t) - agora < 30 * 60000);
  const chave = ev ? 'agora:' + ev.titulo + ev.t : prox ? 'prox:' + prox.titulo + prox.t : '';
  if (chave && chave !== avisoEvento) {
    avisoEvento = chave;
    diario('', ev ? `Evento forte agora: ${ev.titulo} (EUA). Quem tem pausa no calendário está de fora.` : `Atenção: ${prox.titulo} (EUA) em ${Math.round((new Date(prox.t) - agora) / 60000)} min.`);
  }
}
