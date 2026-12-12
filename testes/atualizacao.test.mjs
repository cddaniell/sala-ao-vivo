import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
test('troca isolada com systemctl e HTTP simulados reverte falha e rejeita alteração',t=>{
 const base=fs.mkdtempSync(join(tmpdir(),'release-')); t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const a='a'.repeat(40),b='b'.repeat(40);
 for(const rev of [a,b]){fs.mkdirSync(join(base,rev));fs.writeFileSync(join(base,rev,'servidor.mjs'),'');}
 fs.symlinkSync(a,join(base,'atual'));
 const gravar=(nome,txt)=>fs.writeFileSync(join(base,nome),txt,{mode:0o700});
 gravar(b+'.sha256','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  ./servidor.mjs\n');
 gravar('systemctl','#!/bin/sh\nif [ "$3" = sala-v2.service ]; then exit 3; fi\nexit 0\n');
 const rows=Array(27).fill({auditoria:{}});gravar('curl','#!/bin/sh\ncase "$*" in\n*central*) echo \' '+JSON.stringify(rows)+'\';;\n*interno*) echo \''+JSON.stringify({rev:b,robos:rows})+'\';;\n*) echo "$STATUS";;esac\n');
 gravar('estado.json',JSON.stringify({ultima:{modo:'paper',rev:b,total:27}}));
 const script=fs.readFileSync(new URL('../infra/ativar.sh',import.meta.url),'utf8').replace('/opt/sala',base).replace('/run/lock/sala-versao',base+'/lock').replace('/var/lib/sala-v2',base);
 const exec=STATUS=>spawnSync('bash',['-c',script,'teste',b],{cwd:base,env:{...process.env,LC_ALL:'C',STATUS,PATH:base+':'+process.env.PATH},timeout:10000});
 const erro=exec('503');assert.match(String(erro.stdout),/Revertendo/);assert.equal(fs.readlinkSync(join(base,'atual')),a);
 const ok=exec('401');assert.equal(ok.status,0,String(ok.stderr));assert.equal(fs.readlinkSync(join(base,'atual')),b);
 gravar(b+'/servidor.mjs','alterado');assert.match(String(exec('401').stdout),/FAILED|FALHOU|FALHA/);
});
