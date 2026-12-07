'use strict';

const express = require('express');
const repo = require('../db');

const router = express.Router();
router.use('/eventos', require('./eventos').publico);

function mapearEstadoRuidoPublico(nivelRuido) {
  switch (nivelRuido) {
    case 'BAJO':
      return 'Silencioso';
    case 'MEDIO':
      return 'Moderado';
    case 'ALTO':
      return 'Ruidoso';
    default:
      return 'Sin datos';
  }
}

function mapearOcupacionPublica(movimiento) {
  return movimiento === true ? 'Movimiento detectado' : movimiento === false ? 'Sin movimiento detectado' : 'Sin información';
}

function calcularTendencia(delta) {
  if (delta === null || delta === undefined) return 'ESTABLE';
  if (delta > 2) return 'SUBIENDO';
  if (delta < -2) return 'BAJANDO';
  return 'ESTABLE';
}

// GET /api/public/status
router.get('/status', async (req, res, next) => {
  try {
    const estados = await repo.obtenerEstadoActual();

    const demo = process.env.USE_MOCK_DB === 'true';
    const zonas = estados.map((item) => ({
      id: item.dispositivo_id,
      zona: item.nombre_ubicacion,
      descripcion: item.descripcion,
      estado_ruido: mapearEstadoRuidoPublico(item.nivel_ruido),
      nivel_porcentaje: item.ruido_promedio,
      delta_ruido: item.delta_ruido,
      tendencia: item.tendencia,
      ocupacion: mapearOcupacionPublica(item.movimiento),
      ultima_actualizacion: item.fecha_hora,
      intervalo_envio_seg: item.intervalo_envio_seg,
      umbral_ruido_medio: item.umbral_ruido_medio,
      umbral_ruido_alto: item.umbral_ruido_alto,
      conexion: !item.fecha_hora ? 'SIN_DATOS' : demo && process.env.MOCK_SEED_DATA !== 'false' ? 'SIMULADO' : Date.now() - Date.parse(item.fecha_hora) > item.intervalo_envio_seg * 5000 ? 'DESCONECTADO' : Date.now() - Date.parse(item.fecha_hora) > item.intervalo_envio_seg * 2000 ? 'DESACTUALIZADO' : 'EN_LINEA',
    }));

    return res.json({
      ok: true,
      fecha_servidor: new Date().toISOString(),
      demostracion: demo,
      zonas,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/public/tendencia/:dispositivo_id
router.get('/tendencia/:dispositivo_id', async (req, res, next) => {
  try {
    const dispositivoId = Number(req.params.dispositivo_id);
    if (!Number.isInteger(dispositivoId) || dispositivoId <= 0) {
      return res.status(400).json({
        ok: false,
        error: 'El parámetro dispositivo_id debe ser un entero positivo.',
      });
    }

    const dispositivo = await repo.obtenerDispositivoPorId(dispositivoId);
    if (!dispositivo || !dispositivo.activo) {
      return res.status(404).json({
        ok: false,
        error: 'Zona no encontrada o no disponible.',
      });
    }

    const horas = req.query.horas === undefined ? 12 : Number(req.query.horas);
    if (!Number.isInteger(horas) || horas < 1 || horas > 168) return res.status(400).json({ok:false,error:'Periodo inválido.'});
    const estadisticas = await repo.obtenerEstadisticasHorarias({
      dispositivo_id: dispositivoId,
      horas,
    });

    const puntos = estadisticas.map((punto, idx) => {
      const anterior = idx > 0 ? estadisticas[idx - 1].ruido_promedio : null;
      const delta =
        anterior !== null && punto.ruido_promedio !== null
          ? Math.round((punto.ruido_promedio - anterior) * 100) / 100
          : null;

      return {
        hora: punto.hora,
        nivel_porcentaje: punto.ruido_promedio,
        total_lecturas: punto.total_lecturas,
        estado_ruido: punto.ruido_promedio == null ? 'Sin datos' : punto.ruido_promedio >= dispositivo.umbral_ruido_alto ? 'Ruidoso' : punto.ruido_promedio >= dispositivo.umbral_ruido_medio ? 'Moderado' : 'Silencioso',
        delta_ruido: delta,
        tendencia: calcularTendencia(delta),
        porcentaje_ocupacion: punto.porcentaje_ocupacion,
      };
    });

    return res.json({
      ok: true,
      dispositivo_id: dispositivo.id,
      zona: dispositivo.nombre_ubicacion,
      horas,
      puntos,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
