"""Painel web do robô — só leitura, para acompanhar pelo navegador.

Lê o estado salvo em disco (a memória permanente) e serve:
  /         -> torre 3D (cada posição aberta acende um andar; topo = patrimônio)
  /simples  -> painel simples (tabela), leve para qualquer aparelho
  /data     -> JSON com os números (consumido pelo 3D)

NÃO expõe chaves nem comanda o robô. Three.js é carregado do CDN pelo navegador.
"""
from __future__ import annotations

import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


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
    return {
        "virtual": virtual,
        "equity": equity,
        "retorno_pct": (equity / virtual - 1.0) * 100.0 if virtual else 0.0,
        "realizado": realized,
        "trades": closed,
        "acerto_pct": (100.0 * wins / closed) if closed else 0.0,
        "abertas": d.get("managed", {}),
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
 <div class="sub"><span class="tag">DEMO / TESTNET</span> &nbsp;· <a href="/">ver em 3D</a></div>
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


# ---- torre 3D (estático; busca /data sozinho) ------------------------------
PAGINA_3D = """<!doctype html><html lang="pt-br"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>Sala ao Vivo — Robô 3D</title>
<style>
 html,body{margin:0;height:100%;background:#0b0e11;overflow:hidden;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#eaecef}
 #c{display:block;width:100vw;height:100vh;touch-action:none}
 #hud{position:fixed;top:14px;left:14px;right:14px;pointer-events:none}
 .tag{display:inline-block;background:rgba(43,49,58,.85);color:#f0b90b;font-size:11px;padding:3px 9px;border-radius:7px}
 .eq{font-size:34px;font-weight:800;margin-top:8px;text-shadow:0 2px 8px #000}
 .ret{font-size:18px;font-weight:700;margin-top:2px}
 .row{display:flex;gap:10px;margin-top:10px}
 .chip{background:rgba(30,35,41,.85);border-radius:10px;padding:8px 10px;font-size:12px}
 .chip b{display:block;font-size:16px;margin-top:2px}
 #pos{position:fixed;left:14px;bottom:14px;right:14px;background:rgba(17,21,26,.82);border-radius:12px;padding:10px 12px;font-size:13px;backdrop-filter:blur(4px)}
 #pos h3{margin:0 0 6px;font-size:12px;color:#848e9c;font-weight:600;text-transform:uppercase;letter-spacing:.5px}
 #pos ul{margin:0;padding:0;list-style:none} #pos li{padding:3px 0;display:flex;justify-content:space-between}
 #pos li span{color:#848e9c} .vazio{color:#848e9c!important}
 a.link{position:fixed;top:14px;right:14px;pointer-events:auto;color:#f0b90b;font-size:12px;text-decoration:none;background:rgba(43,49,58,.85);padding:4px 9px;border-radius:7px}
</style>
<script type="importmap">{"imports":{
 "three":"https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js",
 "three/addons/":"https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"}}</script>
</head><body>
<canvas id="c"></canvas>
<div id="hud">
 <span class="tag">🤖 SALA AO VIVO · DEMO/TESTNET</span>
 <div class="eq" id="eq">US$ —</div><div class="ret" id="ret">—</div>
 <div class="row">
  <div class="chip">Realizado<b id="rz">—</b></div>
  <div class="chip">Trades<b id="tr">—</b></div>
  <div class="chip">Acerto<b id="ac">—</b></div>
 </div>
</div>
<a class="link" href="/simples">painel simples</a>
<div id="pos"><h3>Posições abertas</h3><ul id="lista"><li class="vazio">carregando…</li></ul></div>
<script type="module">
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const NF = 6, fH = 1.7;
const R = new THREE.WebGLRenderer({canvas:document.getElementById('c'),antialias:true});
R.setPixelRatio(Math.min(2,devicePixelRatio)); R.setSize(innerWidth,innerHeight);
const sc = new THREE.Scene(); sc.background=new THREE.Color(0x0b0e11); sc.fog=new THREE.Fog(0x0b0e11,24,80);
const cam = new THREE.PerspectiveCamera(45,innerWidth/innerHeight,0.1,300); cam.position.set(15,13,19);
const ct = new OrbitControls(cam,R.domElement); ct.enableDamping=true; ct.autoRotate=true; ct.autoRotateSpeed=0.5;
ct.target.set(0,6,0); ct.maxPolarAngle=Math.PI/2.05; ct.minDistance=10; ct.maxDistance=45;
sc.add(new THREE.HemisphereLight(0xaab4ff,0x080810,0.9));
const key=new THREE.DirectionalLight(0xfff0d8,1.1); key.position.set(12,22,10); sc.add(key);
// estrelas
const sg=new THREE.BufferGeometry(); const sv=[]; for(let i=0;i<400;i++){const r=120;sv.push((Math.random()-.5)*r,Math.random()*60+10,(Math.random()-.5)*r);}
sg.setAttribute('position',new THREE.Float32BufferAttribute(sv,3));
sc.add(new THREE.Points(sg,new THREE.PointsMaterial({color:0x8899cc,size:0.25})));
// chão
const ch=new THREE.Mesh(new THREE.CircleGeometry(44,54),new THREE.MeshStandardMaterial({color:0x11151a,roughness:1}));
ch.rotation.x=-Math.PI/2; sc.add(ch);
sc.add(new THREE.GridHelper(90,45,0x1b2534,0x141a22));
// base + andares
const base=new THREE.Mesh(new THREE.BoxGeometry(6.4,0.7,6.4),new THREE.MeshStandardMaterial({color:0x1b212b,metalness:.3,roughness:.6}));
base.position.y=0.35; sc.add(base);
const floors=[];
for(let i=0;i<NF;i++){
 const g=new THREE.Group(); g.position.y=1+i*fH;
 const wall=new THREE.Mesh(new THREE.BoxGeometry(5,fH*0.9,5),new THREE.MeshStandardMaterial({color:0x222a35,metalness:.2,roughness:.75}));
 g.add(wall);
 const wins=[]; const P=[[0,2.55,0],[0,-2.55,0],[2.55,0,Math.PI/2],[-2.55,0,Math.PI/2]];
 for(const [x,z,ry] of P){
  const w=new THREE.Mesh(new THREE.BoxGeometry(3.6,fH*0.5,0.12),new THREE.MeshStandardMaterial({color:0x0e1116,emissive:0x000000}));
  w.position.set(x,0,z); w.rotation.y=ry; g.add(w); wins.push(w);
 }
 sc.add(g); floors.push(wins);
}
// farol no topo
const topY=1+NF*fH+0.4;
const beacon=new THREE.Mesh(new THREE.SphereGeometry(0.42,18,18),new THREE.MeshBasicMaterial({color:0xf0b90b}));
beacon.position.y=topY; sc.add(beacon);
const bl=new THREE.PointLight(0xf0b90b,2,40); bl.position.y=topY; sc.add(bl);
function acende(i,on){ for(const w of floors[i]){ w.material.emissive.setHex(on?0xf0b90b:0x000000); w.material.emissiveIntensity=on?1.3:0; w.material.color.setHex(on?0x1a1405:0x0e1116);} }
const fmt=n=>(n||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
async function puxa(){
 try{
  const d=await (await fetch('/data',{cache:'no-store'})).json();
  const pos=Object.keys(d.abertas||{});
  for(let i=0;i<NF;i++) acende(i,i<pos.length);
  eq.textContent='US$ '+fmt(d.equity);
  const r=d.retorno_pct||0; ret.textContent=(r>=0?'+':'')+r.toFixed(2)+'%'; ret.style.color=r>=0?'#16c784':'#ea3943';
  rz.textContent=(d.realizado>=0?'+':'')+fmt(d.realizado); tr.textContent=d.trades||0; ac.textContent=Math.round(d.acerto_pct||0)+'%';
  lista.innerHTML = pos.length ? pos.map(s=>'<li><b>'+s+'</b><span>'+(d.abertas[s].strategy||'')+'</span></li>').join('') : '<li class="vazio">nenhuma posição aberta agora</li>';
 }catch(e){}
}
const eq=document.getElementById('eq'),ret=document.getElementById('ret'),rz=document.getElementById('rz'),tr=document.getElementById('tr'),ac=document.getElementById('ac'),lista=document.getElementById('lista');
puxa(); setInterval(puxa,15000);
addEventListener('resize',()=>{cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();R.setSize(innerWidth,innerHeight);});
let t=0;(function loop(){t+=0.016;const p=1+0.3*Math.sin(t*3);beacon.scale.setScalar(p);bl.intensity=1.5+Math.sin(t*3);ct.update();R.render(sc,cam);requestAnimationFrame(loop);})();
</script></body></html>"""


def start_panel(port: int, state_path: str, virtual: float) -> None:
    def handler_factory():
        class H(BaseHTTPRequestHandler):
            def do_GET(self):
                rota = self.path.split("?")[0].rstrip("/")
                if rota == "/data":
                    body = json.dumps(_ler_estado(state_path, virtual)).encode()
                    ctype = "application/json"
                elif rota == "/simples":
                    body = _html(_ler_estado(state_path, virtual)).encode()
                    ctype = "text/html; charset=utf-8"
                else:
                    body = PAGINA_3D.encode()
                    ctype = "text/html; charset=utf-8"
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *a):
                pass
        return H

    srv = ThreadingHTTPServer(("0.0.0.0", port), handler_factory())
    threading.Thread(target=srv.serve_forever, daemon=True).start()
