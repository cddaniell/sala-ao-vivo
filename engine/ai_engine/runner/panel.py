"""Painel web do robô — só leitura, para acompanhar pelo navegador.

Lê o estado salvo em disco (a memória permanente) e serve:
  /         -> sala de operações 3D aconchegante (robo.html + js/robo3d.js)
  /simples  -> painel simples (tabela), leve para qualquer aparelho
  /data     -> JSON com os números reais (consumido pelo 3D)
  demais    -> arquivos estáticos de site/ (three, móveis GLB, pessoas.js, css)

NÃO expõe chaves nem comanda o robô. O 3D reaproveita o visual (céu quente,
móveis, pessoas) da cena antiga, porém preenchido só com dados REAIS do robô novo.
"""
from __future__ import annotations

import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

# site/ com os assets 3D (repo_root/site). panel.py = engine/ai_engine/runner/panel.py
SITE_DIR = Path(__file__).resolve().parents[3] / "site"

_TIPOS = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".json": "application/json", ".svg": "image/svg+xml", ".glb": "model/gltf-binary",
    ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp",
    ".woff2": "font/woff2", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8",
}


def _ler_estado(state_path: str, virtual: float) -> dict:
    try:
        with open(state_path, encoding="utf-8") as f:
            d = json.load(f)
    except Exception:
        d = {}
    realized = d.get("realized_total", 0.0)
    closed = d.get("closed_count", 0)
    wins = d.get("wins_count", 0)
    equity = d.get("last_equity", virtual + realized)
    peak = max(d.get("peak_equity", 0.0) or 0.0, equity, virtual)
    abertas = d.get("managed", {})
    history = d.get("history", [])
    max_open = int(d.get("max_open", 0) or 0)

    # payoff / expectativa a partir do histórico recente (dados reais)
    nets = [h.get("net", 0.0) for h in history]
    ganhos = [n for n in nets if n > 0]
    perdas = [-n for n in nets if n < 0]
    avg_win = sum(ganhos) / len(ganhos) if ganhos else 0.0
    avg_loss = sum(perdas) / len(perdas) if perdas else 0.0
    payoff = (avg_win / avg_loss) if avg_loss > 0 else None
    acerto = (wins / closed) if closed else 0.0
    expectativa = acerto * avg_win - (1 - acerto) * avg_loss if closed else 0.0

    return {
        "virtual": virtual,
        "equity": equity,
        "retorno_pct": (equity / virtual - 1.0) * 100.0 if virtual else 0.0,
        "realizado": realized,
        "realizado_hoje": d.get("realized_today", 0.0),
        "realizado_semana": d.get("realized_week", 0.0),
        "trades": closed,
        "wins": wins,
        "acerto_pct": acerto * 100.0,
        "pico": peak,
        "drawdown_pct": ((peak - equity) / peak * 100.0) if peak > 0 else 0.0,
        "payoff": payoff,
        "expectativa": expectativa,
        "avg_win": avg_win,
        "avg_loss": avg_loss,
        "entradas": int(d.get("opened_count", 0) or 0),
        "max_open": max_open,
        "abertas_n": len(abertas),
        "uso_pct": (100.0 * len(abertas) / max_open) if max_open else 0.0,
        "abertas": abertas,
        "history": history[-60:],
        "by_strategy": d.get("by_strategy", {}),
        "by_symbol": d.get("by_symbol", {}),
        "equity_hist": d.get("equity_hist", []),
        "atualizado": d.get("last_tick", 0),
    }


def _html(s: dict) -> str:
    cor = "#16c784" if s["retorno_pct"] >= 0 else "#ea3943"
    linhas = ""
    for sym, m in s["abertas"].items():
        linhas += (f"<tr><td>{sym}</td><td>{m.get('qty')}</td><td>{m.get('entry')}</td>"
                   f"<td>{m.get('stop')}</td><td>{m.get('tp')}</td>"
                   f"<td>{m.get('strategy','')}</td></tr>")
    if not linhas:
        linhas = '<tr><td colspan="6" style="text-align:center;color:#888">nenhuma posição aberta agora</td></tr>'
    quando = time.strftime("%d/%m %H:%M", time.localtime(s["atualizado"])) if s["atualizado"] else "—"
    return f"""<!doctype html><html lang="pt-br"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="20">
<title>Sala ao Vivo — Robô</title>
<style>
 body{{margin:0;background:#0b0e11;color:#eaecef;font-family:-apple-system,Segoe UI,Roboto,sans-serif}}
 .wrap{{max-width:640px;margin:0 auto;padding:20px}}
 h1{{font-size:18px;color:#f0b90b;margin:0 0 4px}}
 .sub{{color:#848e9c;font-size:13px;margin-bottom:20px}}
 .eq{{font-size:40px;font-weight:700}} .ret{{font-size:20px;font-weight:600;color:{cor}}}
 .cards{{display:flex;gap:12px;margin:18px 0}}
 .card{{flex:1;background:#1e2329;border-radius:12px;padding:14px}}
 .card .k{{color:#848e9c;font-size:12px}} .card .v{{font-size:20px;font-weight:600;margin-top:4px}}
 table{{width:100%;border-collapse:collapse;background:#1e2329;border-radius:12px;overflow:hidden}}
 th,td{{padding:10px;text-align:left;font-size:13px;border-bottom:1px solid #2b313a}}
 th{{color:#848e9c;font-weight:500}}
 a{{color:#f0b90b}} .foot{{color:#555c66;font-size:12px;margin-top:16px;text-align:center}}
 .tag{{display:inline-block;background:#2b313a;color:#f0b90b;font-size:11px;padding:2px 8px;border-radius:6px}}
</style></head><body><div class="wrap">
 <h1>🤖 Sala ao Vivo — Robô de Cripto</h1>
 <div class="sub"><span class="tag">DEMO / TESTNET</span> &nbsp;· <a href="/">ver a sala 3D</a></div>
 <div class="eq">US$ {s['equity']:,.2f}</div><div class="ret">{s['retorno_pct']:+.2f}%</div>
 <div class="cards">
   <div class="card"><div class="k">Realizado</div><div class="v">{s['realizado']:+,.2f}</div></div>
   <div class="card"><div class="k">Trades</div><div class="v">{s['trades']}</div></div>
   <div class="card"><div class="k">Acerto</div><div class="v">{s['acerto_pct']:.0f}%</div></div>
 </div>
 <table><tr><th>Par</th><th>Qtd</th><th>Entrada</th><th>Stop</th><th>Alvo</th><th>Estratégia</th></tr>
 {linhas}</table>
 <div class="foot">base US$ {s['virtual']:,.0f} · último ciclo: {quando} · nada movimenta dinheiro real</div>
</div></body></html>"""


def _servir_estatico(rota: str):
    """Devolve (bytes, content_type) de um arquivo de site/, ou None se não existir/for inválido."""
    rel = rota.lstrip("/")
    if not rel:
        return None
    try:
        alvo = (SITE_DIR / rel).resolve()
        alvo.relative_to(SITE_DIR.resolve())  # barra path traversal (../)
    except (ValueError, OSError):
        return None
    if not alvo.is_file():
        return None
    try:
        dados = alvo.read_bytes()
    except OSError:
        return None
    return dados, _TIPOS.get(alvo.suffix.lower(), "application/octet-stream")


def start_panel(port: int, state_path: str, virtual: float) -> None:
    def handler_factory():
        class H(BaseHTTPRequestHandler):
            def _envia(self, body: bytes, ctype: str, status: int = 200):
                self.send_response(status)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                if self.command != "HEAD":
                    self.wfile.write(body)

            def do_GET(self):
                rota = self.path.split("?")[0]
                limpa = rota.rstrip("/")
                if rota in ("/", "") or limpa == "":
                    srv = _servir_estatico("dash.html")
                    if srv:
                        self._envia(*srv)
                    else:  # fallback: se o dashboard não existir, usa o painel simples
                        self._envia(_html(_ler_estado(state_path, virtual)).encode(), "text/html; charset=utf-8")
                    return
                if limpa == "/sala":
                    srv = _servir_estatico("robo.html")
                    if srv:
                        self._envia(*srv)
                    else:
                        self._envia(b"sala 3D indisponivel", "text/plain; charset=utf-8", 404)
                    return
                if limpa == "/data":
                    self._envia(json.dumps(_ler_estado(state_path, virtual)).encode(), "application/json")
                    return
                if limpa == "/simples":
                    self._envia(_html(_ler_estado(state_path, virtual)).encode(), "text/html; charset=utf-8")
                    return
                srv = _servir_estatico(rota)
                if srv:
                    self._envia(*srv)
                else:
                    self._envia(b"nao encontrado", "text/plain; charset=utf-8", 404)

            do_HEAD = do_GET

            def log_message(self, *a):
                pass
        return H

    srv = ThreadingHTTPServer(("0.0.0.0", port), handler_factory())
    threading.Thread(target=srv.serve_forever, daemon=True).start()
