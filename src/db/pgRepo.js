'use strict';

const { Pool } = require('pg');

let pool = null;

function getPool() {
  if (!pool) {
    pool = new Pool({
      host: process.env.PGHOST || 'localhost',
      port: Number(process.env.PGPORT) || 5432,
      database: process.env.PGDATABASE || 'monitor_ruido',
      user: process.env.PGUSER || 'postgres',
      password: process.env.PGPASSWORD || '',
      ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    pool.on('error', (err) => {
      console.error('[PostgreSQL] Error inesperado en cliente inactivo del pool:', err.message);
    });
  }
  return pool;
}

function toIso(valor) {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) return valor.toISOString();
  return new Date(valor).toISOString();
}

function toNumberOrNull(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = Number(valor);
  return Number.isNaN(n) ? null : n;
}

function normalizarDispositivo(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    codigo_nodo: row.codigo_nodo,
    nombre_ubicacion: row.nombre_ubicacion,
    descripcion: row.descripcion ?? null,
    umbral_ruido_medio: Number(row.umbral_ruido_medio),
    umbral_ruido_alto: Number(row.umbral_ruido_alto),
    intervalo_envio_seg: Number(row.intervalo_envio_seg),
    ventana_muestreo_ms: Number(row.ventana_muestreo_ms),
    pico_silencio_base: Number(row.pico_silencio_base),
    pico_ruido_fuerte: Number(row.pico_ruido_fuerte),
    activo: Boolean(row.activo),
    creado_en: toIso(row.creado_en),
    actualizado_en: toIso(row.actualizado_en),
  };
}

function normalizarLectura(row) {
  if (!row) return null;
  const lectura = {
    id: Number(row.id),
    dispositivo_id: Number(row.dispositivo_id),
    ruido_promedio: toNumberOrNull(row.ruido_promedio),
    ruido_maximo: toNumberOrNull(row.ruido_maximo),
    picos_ruido: Number(row.picos_ruido),
    movimiento: Boolean(row.movimiento),
    fecha_hora: toIso(row.fecha_hora),
  };
  if (row.codigo_nodo !== undefined) lectura.codigo_nodo = row.codigo_nodo;
  if (row.nombre_ubicacion !== undefined) lectura.nombre_ubicacion = row.nombre_ubicacion;
  return lectura;
}

function normalizarEstadoActual(row) {
  return {
    dispositivo_id: Number(row.dispositivo_id),
    codigo_nodo: row.codigo_nodo,
    nombre_ubicacion: row.nombre_ubicacion,
    descripcion: row.descripcion ?? null,
    activo: Boolean(row.activo),
    lectura_id: toNumberOrNull(row.lectura_id),
    ruido_promedio: toNumberOrNull(row.ruido_promedio),
    ruido_maximo: toNumberOrNull(row.ruido_maximo),
    picos_ruido: toNumberOrNull(row.picos_ruido),
    movimiento: row.movimiento === null || row.movimiento === undefined ? null : Boolean(row.movimiento),
    fecha_hora: toIso(row.fecha_hora),
    ruido_anterior: toNumberOrNull(row.ruido_anterior),
    delta_ruido: toNumberOrNull(row.delta_ruido),
    tendencia: row.tendencia,
    nivel_ruido: row.nivel_ruido,
    en_alerta_ruido: Boolean(row.en_alerta_ruido),
    umbral_ruido_medio: Number(row.umbral_ruido_medio),
    umbral_ruido_alto: Number(row.umbral_ruido_alto),
    intervalo_envio_seg: Number(row.intervalo_envio_seg),
    ventana_muestreo_ms: Number(row.ventana_muestreo_ms),
    pico_silencio_base: Number(row.pico_silencio_base),
    pico_ruido_fuerte: Number(row.pico_ruido_fuerte),
    actualizado_en: toIso(row.actualizado_en),
    alertas_pendientes: Number(row.alertas_pendientes || 0),
  };
}

function normalizarEstadisticaHoraria(row) {
  return {
    dispositivo_id: Number(row.dispositivo_id),
    codigo_nodo: row.codigo_nodo,
    nombre_ubicacion: row.nombre_ubicacion,
    hora: toIso(row.hora),
    total_lecturas: Number(row.total_lecturas),
    ruido_promedio: toNumberOrNull(row.ruido_promedio),
    ruido_maximo: toNumberOrNull(row.ruido_maximo),
    total_picos: Number(row.total_picos),
    porcentaje_ocupacion: toNumberOrNull(row.porcentaje_ocupacion),
  };
}

function normalizarResumenDiario(row) {
  return {
    dispositivo_id: Number(row.dispositivo_id),
    codigo_nodo: row.codigo_nodo,
    nombre_ubicacion: row.nombre_ubicacion,
    dia: toIso(row.dia),
    total_lecturas: Number(row.total_lecturas),
    ruido_promedio: toNumberOrNull(row.ruido_promedio),
    ruido_maximo: toNumberOrNull(row.ruido_maximo),
    total_picos: Number(row.total_picos),
    porcentaje_ocupacion: toNumberOrNull(row.porcentaje_ocupacion),
  };
}

function normalizarAlerta(row) {
  if (!row) return null;
  const alerta = {
    id: Number(row.id),
    dispositivo_id: Number(row.dispositivo_id),
    lectura_id: toNumberOrNull(row.lectura_id),
    tipo: row.tipo,
    mensaje: row.mensaje,
    atendida: Boolean(row.atendida),
    creada_en: toIso(row.creada_en),
  };
  if (row.codigo_nodo !== undefined) alerta.codigo_nodo = row.codigo_nodo;
  if (row.nombre_ubicacion !== undefined) alerta.nombre_ubicacion = row.nombre_ubicacion;
  return alerta;
}

async function obtenerDispositivos() {
  const { rows } = await getPool().query(
    `SELECT id, codigo_nodo, nombre_ubicacion, descripcion,
            umbral_ruido_medio, umbral_ruido_alto, intervalo_envio_seg,
            ventana_muestreo_ms, pico_silencio_base, pico_ruido_fuerte,
            activo, creado_en, actualizado_en
     FROM dispositivos
     ORDER BY id ASC`
  );
  return rows.map(normalizarDispositivo);
}

async function obtenerDispositivoPorId(id) {
  const { rows } = await getPool().query(
    `SELECT id, codigo_nodo, nombre_ubicacion, descripcion,
            umbral_ruido_medio, umbral_ruido_alto, intervalo_envio_seg,
            ventana_muestreo_ms, pico_silencio_base, pico_ruido_fuerte,
            activo, creado_en, actualizado_en
     FROM dispositivos
     WHERE id = $1`,
    [Number(id)]
  );
  return normalizarDispositivo(rows[0] || null);
}

async function obtenerDispositivoPorCodigo(codigoNodo) {
  const { rows } = await getPool().query(
    `SELECT id, codigo_nodo, nombre_ubicacion, descripcion,
            umbral_ruido_medio, umbral_ruido_alto, intervalo_envio_seg,
            ventana_muestreo_ms, pico_silencio_base, pico_ruido_fuerte,
            activo, creado_en, actualizado_en
     FROM dispositivos
     WHERE codigo_nodo = $1`,
    [codigoNodo]
  );
  return normalizarDispositivo(rows[0] || null);
}

async function crearDispositivo(datos) {
  const {
    codigo_nodo,
    nombre_ubicacion,
    descripcion = null,
    umbral_ruido_medio = 40,
    umbral_ruido_alto = 70,
    intervalo_envio_seg = 60,
    ventana_muestreo_ms = 50,
    pico_silencio_base = 80,
    pico_ruido_fuerte = 1800,
    activo = true,
  } = datos;

  const { rows } = await getPool().query(
    `INSERT INTO dispositivos (
        codigo_nodo, nombre_ubicacion, descripcion,
        umbral_ruido_medio, umbral_ruido_alto, intervalo_envio_seg,
        ventana_muestreo_ms, pico_silencio_base, pico_ruido_fuerte, activo
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id, codigo_nodo, nombre_ubicacion, descripcion,
               umbral_ruido_medio, umbral_ruido_alto, intervalo_envio_seg,
               ventana_muestreo_ms, pico_silencio_base, pico_ruido_fuerte,
               activo, creado_en, actualizado_en`,
    [
      codigo_nodo,
      nombre_ubicacion,
      descripcion,
      umbral_ruido_medio,
      umbral_ruido_alto,
      intervalo_envio_seg,
      ventana_muestreo_ms,
      pico_silencio_base,
      pico_ruido_fuerte,
      activo,
    ]
  );
  return normalizarDispositivo(rows[0]);
}

async function actualizarDispositivo(id, datos) {
  const {
    nombre_ubicacion,
    descripcion,
    activo,
    umbral_ruido_medio,
    umbral_ruido_alto,
    intervalo_envio_seg,
    ventana_muestreo_ms,
    pico_silencio_base,
    pico_ruido_fuerte,
  } = datos;

  const { rows } = await getPool().query(
    `UPDATE dispositivos
     SET nombre_ubicacion = $1,
         descripcion = $2,
         activo = $3,
         umbral_ruido_medio = $4,
         umbral_ruido_alto = $5,
         intervalo_envio_seg = $6,
         ventana_muestreo_ms = $7,
         pico_silencio_base = $8,
         pico_ruido_fuerte = $9,
         actualizado_en = NOW()
     WHERE id = $10
     RETURNING id, codigo_nodo, nombre_ubicacion, descripcion,
               umbral_ruido_medio, umbral_ruido_alto, intervalo_envio_seg,
               ventana_muestreo_ms, pico_silencio_base, pico_ruido_fuerte,
               activo, creado_en, actualizado_en`,
    [
      nombre_ubicacion,
      descripcion,
      activo,
      umbral_ruido_medio,
      umbral_ruido_alto,
      intervalo_envio_seg,
      ventana_muestreo_ms,
      pico_silencio_base,
      pico_ruido_fuerte,
      Number(id),
    ]
  );
  return normalizarDispositivo(rows[0] || null);
}

async function insertarLectura(datos) {
  const {
    dispositivo_id,
    ruido_promedio,
    ruido_maximo,
    picos_ruido = 0,
    movimiento,
    fecha_hora = null,
  } = datos;

  const { rows } = await getPool().query(
    `INSERT INTO lecturas_ruido (
        dispositivo_id, ruido_promedio, ruido_maximo, picos_ruido, movimiento, fecha_hora
     )
     VALUES ($1, $2, $3, $4, $5, COALESCE($6::timestamptz, NOW()))
     RETURNING id, dispositivo_id, ruido_promedio, ruido_maximo, picos_ruido, movimiento, fecha_hora`,
    [
      Number(dispositivo_id),
      Number(ruido_promedio),
      Math.round(Number(ruido_maximo)),
      Math.round(Number(picos_ruido)),
      Boolean(movimiento),
      fecha_hora,
    ]
  );
  return normalizarLectura(rows[0]);
}

async function obtenerLecturas({ dispositivo_id = null, limite = 50 } = {}) {
  const dispId = dispositivo_id !== null && dispositivo_id !== undefined ? Number(dispositivo_id) : null;
  const { rows } = await getPool().query(
    `SELECT l.id, l.dispositivo_id, d.codigo_nodo, d.nombre_ubicacion,
            l.ruido_promedio, l.ruido_maximo, l.picos_ruido, l.movimiento, l.fecha_hora
     FROM lecturas_ruido l
     INNER JOIN dispositivos d ON d.id = l.dispositivo_id
     WHERE ($1::INTEGER IS NULL OR l.dispositivo_id = $1)
     ORDER BY l.fecha_hora DESC, l.id DESC
     LIMIT $2::INTEGER`,
    [dispId, Number(limite)]
  );
  return rows.map(normalizarLectura);
}

async function obtenerEstadoActual() {
  const { rows } = await getPool().query(
    `SELECT v.dispositivo_id,
            v.codigo_nodo,
            v.nombre_ubicacion,
            v.descripcion,
            v.activo,
            v.lectura_id,
            v.ruido_promedio,
            v.ruido_maximo,
            v.picos_ruido,
            v.movimiento,
            v.fecha_hora,
            v.ruido_anterior,
            v.delta_ruido,
            v.tendencia,
            v.nivel_ruido,
            v.en_alerta_ruido,
            v.umbral_ruido_medio,
            v.umbral_ruido_alto,
            v.intervalo_envio_seg,
            v.ventana_muestreo_ms,
            v.pico_silencio_base,
            v.pico_ruido_fuerte,
            v.actualizado_en,
            COALESCE(ap.alertas_pendientes, 0)::INTEGER AS alertas_pendientes
     FROM vw_estado_ruido_actual v
     LEFT JOIN (
         SELECT dispositivo_id, COUNT(*) AS alertas_pendientes
         FROM alertas_ruido
         WHERE atendida = FALSE
         GROUP BY dispositivo_id
     ) ap ON ap.dispositivo_id = v.dispositivo_id
     ORDER BY v.dispositivo_id ASC`
  );
  return rows.map(normalizarEstadoActual);
}

async function obtenerEstadisticasHorarias({ dispositivo_id = null, horas = 24 } = {}) {
  const dispId = dispositivo_id !== null && dispositivo_id !== undefined ? Number(dispositivo_id) : null;
  const { rows } = await getPool().query(
    `SELECT dispositivo_id, codigo_nodo, nombre_ubicacion, hora,
            total_lecturas, ruido_promedio, ruido_maximo, total_picos, porcentaje_ocupacion
     FROM vw_estadisticas_ruido_horarias
     WHERE hora >= date_trunc('hour', NOW()) - ($1::INTEGER * INTERVAL '1 hour')
       AND ($2::INTEGER IS NULL OR dispositivo_id = $2)
     ORDER BY hora ASC, dispositivo_id ASC`,
    [Number(horas), dispId]
  );
  return rows.map(normalizarEstadisticaHoraria);
}

async function obtenerResumenDiario({ dispositivo_id = null, dias = 7 } = {}) {
  const dispId = dispositivo_id !== null && dispositivo_id !== undefined ? Number(dispositivo_id) : null;
  const { rows } = await getPool().query(
    `SELECT dispositivo_id, codigo_nodo, nombre_ubicacion, dia,
            total_lecturas, ruido_promedio, ruido_maximo, total_picos, porcentaje_ocupacion
     FROM vw_resumen_ruido_diario
     WHERE dia >= date_trunc('day', NOW()) - ($1::INTEGER * INTERVAL '1 day')
       AND ($2::INTEGER IS NULL OR dispositivo_id = $2)
     ORDER BY dia ASC, dispositivo_id ASC`,
    [Number(dias), dispId]
  );
  return rows.map(normalizarResumenDiario);
}

async function insertarAlerta(datos) {
  const {
    dispositivo_id,
    lectura_id = null,
    tipo,
    mensaje,
    atendida = false,
    creada_en = null,
  } = datos;

  const { rows } = await getPool().query(
    `INSERT INTO alertas_ruido (
        dispositivo_id, lectura_id, tipo, mensaje, atendida, creada_en
     )
     VALUES ($1, $2, $3, $4, $5, COALESCE($6::timestamptz, NOW()))
     RETURNING id, dispositivo_id, lectura_id, tipo, mensaje, atendida, creada_en`,
    [
      Number(dispositivo_id),
      lectura_id !== null && lectura_id !== undefined ? Number(lectura_id) : null,
      tipo,
      mensaje,
      Boolean(atendida),
      creada_en,
    ]
  );
  return normalizarAlerta(rows[0]);
}

async function obtenerAlertas({ solo_pendientes = false, dispositivo_id = null, limite = 100 } = {}) {
  const dispId = dispositivo_id !== null && dispositivo_id !== undefined ? Number(dispositivo_id) : null;
  const { rows } = await getPool().query(
    `SELECT a.id, a.dispositivo_id, d.codigo_nodo, d.nombre_ubicacion,
            a.lectura_id, a.tipo, a.mensaje, a.atendida, a.creada_en
     FROM alertas_ruido a
     INNER JOIN dispositivos d ON d.id = a.dispositivo_id
     WHERE ($1::BOOLEAN = FALSE OR a.atendida = FALSE)
       AND ($2::INTEGER IS NULL OR a.dispositivo_id = $2)
     ORDER BY a.creada_en DESC, a.id DESC
     LIMIT $3::INTEGER`,
    [Boolean(solo_pendientes), dispId, Number(limite)]
  );
  return rows.map(normalizarAlerta);
}

async function atenderAlerta(id) {
  const { rows } = await getPool().query(
    `UPDATE alertas_ruido a
     SET atendida = TRUE
     FROM dispositivos d
     WHERE a.id = $1
       AND d.id = a.dispositivo_id
     RETURNING a.id, a.dispositivo_id, d.codigo_nodo, d.nombre_ubicacion,
               a.lectura_id, a.tipo, a.mensaje, a.atendida, a.creada_en`,
    [Number(id)]
  );
  return normalizarAlerta(rows[0] || null);
}


async function listarEventos(publicos=false) {
  const {rows}=await getPool().query(`SELECT id,titulo,inicio,fin,espacio,impacto,acceso,descripcion,estado FROM eventos_cid
  WHERE NOT $1::boolean OR (estado='publicado' AND fin>now())
  ORDER BY inicio ASC,id ASC`,[publicos]);
  return rows;
}
async function crearEvento(e) {
  const {rows}=await getPool().query(`INSERT INTO eventos_cid(titulo,inicio,fin,espacio,impacto,acceso,descripcion,estado)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,[e.titulo,e.inicio,e.fin,e.espacio,e.impacto,e.acceso,e.descripcion,e.estado]);
  return rows[0];
}
async function actualizarEvento(id,e) {
  const {rows}=await getPool().query(`UPDATE eventos_cid SET titulo=$2,inicio=$3,fin=$4,espacio=$5,impacto=$6,acceso=$7,descripcion=$8,estado=$9,actualizado_en=now() WHERE id=$1 RETURNING *`,[id,e.titulo,e.inicio,e.fin,e.espacio,e.impacto,e.acceso,e.descripcion,e.estado]);
  return rows[0]||null;
}
async function cancelarEvento(id) {
  const {rows}=await getPool().query("UPDATE eventos_cid SET estado='cancelado',actualizado_en=now() WHERE id=$1 RETURNING *",[id]);
  return rows[0]||null;
}

module.exports = {
  listarEventos,crearEvento,actualizarEvento,cancelarEvento,
  obtenerDispositivos,
  obtenerDispositivoPorId,
  obtenerDispositivoPorCodigo,
  crearDispositivo,
  actualizarDispositivo,
  insertarLectura,
  obtenerLecturas,
  obtenerEstadoActual,
  obtenerEstadisticasHorarias,
  obtenerResumenDiario,
  insertarAlerta,
  obtenerAlertas,
  atenderAlerta,
};
