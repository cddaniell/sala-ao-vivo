// Tempo gráfico: agrega velas de 1 min em velas de N min (15, 60...). Só usa dados reais já guardados;
// a vela do período em andamento (incompleta) fica de fora. Humor = o da última vela de 1 min do período;
// evento = se houve evento forte em qualquer minuto do período.
import { Indicadores } from './indicadores.mjs';

export const TEMPOS = [1, 15, 60];

export function agregar(v, tf, agora = null) {
  if (!tf || tf <= 1) return v;
  const ms = tf * 60000, out = [];
  let cur = null, ini = -1;
  for (const x of v) {
    const b = Math.floor(x.t / ms) * ms;
    if (b !== ini) {
      if (cur) out.push(cur);
      ini = b; cur = { t: b, o: x.o ?? x.c, a: x.a ?? x.c, b: x.b ?? x.c, c: x.c, hu: x.hu || 0, e: x.e ? 1 : 0, n: 1, ult: x.t, z: x.z };
    } else {
      cur.a = Math.max(cur.a, x.a ?? x.c); cur.b = Math.min(cur.b, x.b ?? x.c); cur.c = x.c; cur.hu = x.hu || 0; if (x.z) cur.z = x.z; if (x.e) cur.e = 1; cur.n++; cur.ult = x.t;
    }
  }
  // o último período só entra se já terminou: o último minuto dele chegou (ou o relógio já passou do fim dele)
  if (cur) {
    const fimPeriodo = cur.t + ms, completo = agora != null ? agora >= fimPeriodo : cur.ult >= fimPeriodo - 60000;
    if (completo) out.push(cur);
  }
  return out;
}

// Indicadores no tempo gráfico pedido, guardados no próprio objeto de 1 min (o estudo reusa milhares de vezes).
export function paraTf(I, tf) {
  if (!tf || tf <= 1 || I.tf > 1) return I;
  const c = (I._tf ||= {});
  if (!c[tf]) { const J = new Indicadores(agregar(I.v, tf)); J.tf = tf; J.base = I; c[tf] = J; }
  return c[tf];
}
