'use strict';
function estadoConexion(nodo, ahora=Date.now()) {
  if(nodo.activo === false) return 'INACTIVO';
  const timestamp = Date.parse(nodo.fecha_hora);
  if(!nodo.fecha_hora || !Number.isFinite(timestamp)) return 'SIN_DATOS';
  if(process.env.USE_MOCK_DB === 'true' && process.env.MOCK_SEED_DATA === 'true') return 'SIMULADO';
  const intervalo = Number(nodo.intervalo_envio_seg);
  const segundos = Number.isFinite(intervalo) && intervalo>0 ? intervalo : 60;
  const edad = ahora-timestamp;
  if(edad>segundos*5000) return 'DESCONECTADO';
  if(edad>segundos*2000) return 'DESACTUALIZADO';
  return 'EN_LINEA';
}
module.exports={estadoConexion};
