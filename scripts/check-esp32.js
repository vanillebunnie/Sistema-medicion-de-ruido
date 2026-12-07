'use strict';
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const root=path.join(__dirname,'..');
require('dotenv').config({path:path.join(root,'.env'),quiet:true});
const firmware=fs.readFileSync(path.join(root,'firmware','monitor_ruido_esp32','monitor_ruido_esp32.ino'),'utf8');
const value=name=>firmware.match(new RegExp('const\\s+char\\s*\\*\\s*'+name+'\\s*=\\s*"([^"]*)"'))?.[1];
const base=value('SERVER_BASE_URL'), code=value('CODIGO_NODO'), key=value('IOT_API_KEY');
const port=Number(process.env.PORT)||3000;
const local='http://127.0.0.1:'+port;
const ips=Object.values(os.networkInterfaces()).flat().filter(x=>x&&x.family==='IPv4'&&!x.internal).map(x=>x.address);
let issues=0;
function check(ok,label){console.log((ok?'[OK] ':'[REVISAR] ')+label);if(!ok)issues++;}
async function json(url,headers={}){const r=await fetch(url,{headers,signal:AbortSignal.timeout(5000)});return {status:r.status,data:await r.json()};}
(async()=>{
 console.log('Diagnóstico de conexión ESP32 (no muestra contraseñas ni claves)');
 console.log('Servidor configurado en el sketch:',base||'no encontrado');
 console.log('Direcciones IPv4 de esta computadora:',ips.join(', ')||'ninguna');
 console.log('Nodo:',code||'no encontrado');
 check(Boolean(process.env.IOT_API_KEY),'IOT_API_KEY definida en el entorno local');
 check(Boolean(key&&process.env.IOT_API_KEY===key),'La clave del sketch guardado coincide con el entorno local');
 if(base){try{const u=new URL(base);check(ips.includes(u.hostname)&&Number(u.port||80)===port,'La dirección del sketch corresponde a esta computadora y al puerto del servidor (si esta es la computadora que aloja Node.js)');}catch{check(false,'SERVER_BASE_URL válida');}}
 try{
  const h=await json(local+'/api/health');
  check(h.status===200&&h.data.ok,'Servidor local accesible');
  console.log('Modo de datos:',h.data.modo_bd,'| datos de ejemplo:',h.data.datos_ejemplo?'sí':'no');
  if(key&&code){
   const c=await json(local+'/api/iot/config/'+encodeURIComponent(code),{'x-api-key':key});
   check(c.status===200,'El servidor acepta la clave del firmware y reconoce el nodo (HTTP '+c.status+')');
   if(c.status===200){check(c.data.activo===true,'Nodo habilitado');console.log('Intervalo de envío:',c.data.config?.intervalo_envio_seg,'segundos');}
  }
  const s=await json(local+'/api/public/status');
  check(s.status===200&&s.data.ok,'API pública accesible');
  for(const z of s.data.zonas||[])console.log('Zona:',z.zona,'| conexión:',z.conexion,'| última lectura:',z.ultima_actualizacion||'ninguna');
 }catch(e){check(false,'No se pudo consultar el servidor local: verifica que esté ejecutándose en el puerto '+port);}
 console.log(issues?'Hay '+issues+' comprobaciones por revisar.':'Comprobaciones locales correctas. Falta confirmar los envíos HTTP del dispositivo físico.');
 process.exitCode=issues?1:0;
})();
