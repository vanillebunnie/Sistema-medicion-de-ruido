'use strict';

const express = require('express');
const repo = require('../db');

const router = express.Router();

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
  return movimiento === true ? 'En uso' : 'Disponible';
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
    }));

    return res.json({
      ok: true,
      fecha_servidor: new Date().toISOString(),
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

    const estadisticas = await repo.obtenerEstadisticasHorarias({
      dispositivo_id: dispositivoId,
      horas: 12,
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
        delta_ruido: delta,
        tendencia: calcularTendencia(delta),
        porcentaje_ocupacion: punto.porcentaje_ocupacion,
      };
    });

    return res.json({
      ok: true,
      dispositivo_id: dispositivo.id,
      zona: dispositivo.nombre_ubicacion,
      horas: 12,
      puntos,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
