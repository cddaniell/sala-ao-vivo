// Pausa por notícia para a sala inteira: lê o calendário econômico, para as ENTRADAS NOVAS durante eventos fortes dos EUA
// e solta sozinha no fim da janela. Posições abertas seguem com as próprias regras (sair nunca é bloqueado).
// Só evento de impacto alto dos EUA pausa: todos os mercados da sala são cotados em dólar. Eventos fortes de outros países
// aparecem como "atenção", sem pausar (não há evidência de efeito neles). Calendário velho ou indisponível: nunca pausa às cegas.
// Liberação manual só pela administração (token + motivo), até o fim da pausa atual, e tudo vai para o livro.
import { MOEDAS } from './config.mjs';
import { S, diario } from './estado.mjs';
import { registrarEvento } from './livro.mjs';

export const PAUSA = {
  get ligada() { return process.env.PAUSA_NOTICIA !== '0'; },
  get antesMin() { return +process.env.PAUSA_ANTES_MIN || 10; },
  get depoisMin() { return +process.env.PAUSA_DEPOIS_MIN || 20; },
  avisoMin: 60, horizonteH: 6, calendarioVelhoH: 26,
};

const forteEUA = e => e.impacto === 'alto' && e.pais === 'USD';
const hhmm = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

export function estadoPausa(agora = Date.now()) {
  const cal = S?.calendario || [], idadeMin = S?.calendarioT ? Math.round((agora - S.calendarioT) / 60000) : null;
  const calOk = cal.length > 0 && idadeMin != null && idadeMin < PAUSA.calendarioVelhoH * 60;
  const base = { ligada: PAUSA.ligada, ativa: false, evento: null, inicio: null, ate: null, mercados: [], proxima: null, atencao: null,
    calendario: { ok: calOk, idadeMin, eventos: cal.length }, liberada: null, janela: { antesMin: PAUSA.antesMin, depoisMin: PAUSA.depoisMin } };
  if (!calOk) return base;
  const A = PAUSA.antesMin * 60000, D = PAUSA.depoisMin * 60000;
  // eventos fortes dos EUA cujas janelas cobrem agora; janelas encostadas viram uma pausa só (fim = o maior)
  const ativos = cal.filter(e => forteEUA(e) && agora >= +new Date(e.t) - A && agora < +new Date(e.t) + D).sort((a, b) => new Date(a.t) - new Date(b.t));
  const futuros = cal.filter(e => forteEUA(e) && +new Date(e.t) - A > agora && +new Date(e.t) - agora < PAUSA.horizonteH * 3600e3).sort((a, b) => new Date(a.t) - new Date(b.t));
  const prox = futuros[0];
  if (prox) base.proxima = { titulo: prox.titulo, t: prox.t, inicio: +new Date(prox.t) - A, emMin: Math.max(0, Math.round((+new Date(prox.t) - A - agora) / 60000)) };
  const outro = cal.find(e => e.impacto === 'alto' && e.pais !== 'USD' && Math.abs(+new Date(e.t) - agora) < 30 * 60000);
  if (outro) base.atencao = { titulo: outro.titulo, pais: outro.pais, t: outro.t };
  if (!ativos.length || !PAUSA.ligada) return base;
  const ev = ativos[0], ate = Math.max(...ativos.map(e => +new Date(e.t) + D));
  const lib = S.pausaLiberada && S.pausaLiberada.ate > agora ? S.pausaLiberada : null;
  return { ...base, ativa: true, evento: { titulo: ev.titulo, pais: ev.pais, t: ev.t, quantos: ativos.length }, inicio: +new Date(ev.t) - A, ate, ateHora: hhmm(ate), mercados: [...MOEDAS], liberada: lib };
}

// a pausa bloqueia entradas novas neste mercado agora?
export function pausadoPorNoticia(m, agora = Date.now(), est = estadoPausa(agora)) {
  return est.ativa && !est.liberada && est.mercados.includes(m) ? est : null;
}
export const textoPausa = est => `pausado pela notícia: ${est.evento.titulo} até ${est.ateHora}`;

// chamada a cada rodada do motor: registra início e fim da pausa e o aviso de calendário indisponível (uma vez cada)
export function vigiarPausa(agora = Date.now()) {
  const est = estadoPausa(agora), v = (S.pausaVigia ||= { chave: '', semCal: false });
  const chave = est.ativa ? est.evento.titulo + '|' + est.inicio : '';
  if (chave !== v.chave) {
    if (v.chave) {
      const [titulo] = v.chave.split('|');
      registrarEvento('pausa-noticia-fim', { ator: 'pausa por notícia', resumo: `Fim da pausa por notícia (${titulo}): entradas novas liberadas` });
      diario('', `Fim da pausa por notícia (${titulo}). Entradas novas liberadas.`);
    }
    if (chave) {
      registrarEvento('pausa-noticia', { ator: 'pausa por notícia', resumo: `Pausa por notícia: ${est.evento.titulo} (EUA). Entradas novas paradas até ${est.ateHora}; posições abertas seguem`,
        dados: { evento: est.evento, inicio: est.inicio, ate: est.ate, mercados: est.mercados, janela: est.janela } });
      diario('', `Pausa por notícia: ${est.evento.titulo} (EUA). Entradas novas paradas até ${est.ateHora}; posições abertas seguem.`);
    }
    v.chave = chave;
  }
  if (PAUSA.ligada && !est.calendario.ok && !v.semCal) {
    v.semCal = true;
    registrarEvento('pausa-noticia-sem-calendario', { ator: 'pausa por notícia', resumo: 'Calendário econômico indisponível ou velho: a pausa por notícia não consegue agir até ele voltar' });
  } else if (est.calendario.ok) v.semCal = false;
  if (S.pausaLiberada && S.pausaLiberada.ate <= agora) S.pausaLiberada = null;
  return est;
}

// administração: libera (até o fim da pausa atual) ou desfaz a liberação. Exige motivo.
export function liberarPausa(liberar, ator, motivo = '', agora = Date.now()) {
  const est = estadoPausa(agora);
  if (!liberar) {
    if (!S.pausaLiberada) throw new Error('não há liberação para desfazer');
    S.pausaLiberada = null;
    registrarEvento('pausa-noticia-reativada', { ator, resumo: `Pausa por notícia reativada pela administração${motivo ? ': ' + motivo : ''}` });
    return estadoPausa(agora);
  }
  const m = String(motivo || '').trim();
  if (m.length < 5) throw new Error('informe o motivo da liberação (pelo menos 5 caracteres)');
  if (!est.ativa) throw new Error('não há pausa por notícia ativa agora');
  S.pausaLiberada = { ate: est.ate, ator, motivo: m.slice(0, 200), t: agora, evento: est.evento.titulo };
  registrarEvento('pausa-noticia-liberada', { ator, resumo: `Pausa por notícia (${est.evento.titulo}) liberada pela administração até ${est.ateHora}: ${m.slice(0, 200)}`, dados: S.pausaLiberada });
  return estadoPausa(agora);
}
