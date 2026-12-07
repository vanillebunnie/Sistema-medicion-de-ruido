'use strict';

const express = require('express');
const repo = require('../db');
const { verificarApiKeyIoT } = require('../middleware/auth');

function extraerConfigNodo(dispositivo) {
  return {
    intervalo_envio_seg: dispositivo.intervalo_envio_seg,
    ventana_muestreo_ms: dispositivo.ventana_muestreo_ms,
    umbral_ruido_medio: dispositivo.umbral_ruido_medio,
    umbral_ruido_alto: dispositivo.umbral_ruido_alto,
    pico_silencio_base: dispositivo.pico_silencio_base,
    pico_ruido_fuerte: dispositivo.pico_ruido_fuerte,
  };
}

async function evaluarYRegistrarAlerta(dispositivo, lectura) {
  if (lectura.ruido_maximo >= dispositivo.umbral_ruido_alto) {
    const tipo = lectura.movimiento ? 'RUIDO_ALTO_OCUPADO' : 'RUIDO_EXTERNO_VACIO';
    const mensaje = lectura.movimiento
      ? `Ruido alto detectado en ${dispositivo.nombre_ubicacion} (máx: ${lectura.ruido_maximo}/100, prom: ${lectura.ruido_promedio}/100, umbral: ${dispositivo.umbral_ruido_alto}) con movimiento detectado.`
      : `Ruido elevado sin movimiento detectado en ${dispositivo.nombre_ubicacion} (máx: ${lectura.ruido_maximo}/100, prom: ${lectura.ruido_promedio}/100, umbral: ${dispositivo.umbral_ruido_alto}) sin movimiento detectado.`;

    return repo.insertarAlerta({
      dispositivo_id: dispositivo.id,
      lectura_id: lectura.id,
      tipo,
      mensaje,
      atendida: false,
      creada_en: lectura.fecha_hora,
    });
  }

  if (lectura.picos_ruido >= 5) {
    return repo.insertarAlerta({
      dispositivo_id: dispositivo.id,
      lectura_id: lectura.id,
      tipo: 'PICOS_FRECUENTES',
      mensaje: `Se registraron ${lectura.picos_ruido} picos frecuentes de sonido en ${dispositivo.nombre_ubicacion} (prom: ${lectura.ruido_promedio}/100).`,
      atendida: false,
      creada_en: lectura.fecha_hora,
    });
  }

  return null;
}

function validarPayloadLectura(body) {
  const errores = [];

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { errores: ['El cuerpo de la petición debe ser un objeto JSON válido.'] };
  }

  const { codigo_nodo, ruido_promedio, ruido_maximo, picos_ruido, movimiento } = body;

  if (typeof codigo_nodo !== 'string' || codigo_nodo.trim().length === 0 || codigo_nodo.trim().length > 40) {
    errores.push('codigo_nodo debe ser un texto no vacío de máximo 40 caracteres.');
  }

  if (typeof ruido_promedio !== 'number' || !Number.isFinite(ruido_promedio) || ruido_promedio < 0 || ruido_promedio > 100) {
    errores.push('ruido_promedio debe ser un número entre 0 y 100.');
  }

  if (typeof ruido_maximo !== 'number' || !Number.isInteger(ruido_maximo) || ruido_maximo < 0 || ruido_maximo > 100) {
    errores.push('ruido_maximo debe ser un número entero entre 0 y 100.');
  }

  if (typeof ruido_promedio === 'number' && typeof ruido_maximo === 'number' && Number.isFinite(ruido_promedio) && Number.isInteger(ruido_maximo) && ruido_promedio - ruido_maximo > 0.5 + 1e-9) errores.push('El ruido máximo no puede ser inferior al promedio (salvo el redondeo del firmware anterior).');

  const picosNormalizados = picos_ruido === undefined ? 0 : picos_ruido;
  if (typeof picosNormalizados !== 'number' || !Number.isInteger(picosNormalizados) || picosNormalizados < 0) {
    errores.push('picos_ruido debe ser un número entero mayor o igual a 0.');
  }

  if (typeof movimiento !== 'boolean') {
    errores.push('movimiento debe ser un valor booleano (true o false).');
  }

  if (errores.length > 0) {
    return { errores };
  }

  return {
    errores: [],
    datos: {
      codigo_nodo: codigo_nodo.trim(),
      ruido_promedio: Math.round(ruido_promedio * 100) / 100,
      ruido_maximo: Math.max(ruido_maximo, Math.ceil(Math.round(ruido_promedio * 100) / 100)),
      picos_ruido: picosNormalizados,
      movimiento,
    },
  };
}

async function registrarLectura(req, res, next) {
  try {
    const { errores, datos } = validarPayloadLectura(req.body);
    if (errores.length > 0) {
      return res.status(400).json({
        ok: false,
        error: 'Datos de lectura inválidos.',
        detalles: errores,
      });
    }

    const dispositivo = await repo.obtenerDispositivoPorCodigo(datos.codigo_nodo);
    if (!dispositivo) {
      return res.status(404).json({
        ok: false,
        error: `No existe un dispositivo registrado con el código "${datos.codigo_nodo}".`,
      });
    }

    if (!dispositivo.activo) {
      return res.status(403).json({
        ok: false,
        error: `El dispositivo "${datos.codigo_nodo}" se encuentra inactivo.`,
      });
    }

    const lectura = await repo.insertarLectura({
      dispositivo_id: dispositivo.id,
      ruido_promedio: datos.ruido_promedio,
      ruido_maximo: datos.ruido_maximo,
      picos_ruido: datos.picos_ruido,
      movimiento: datos.movimiento,
    });

    const alerta = await evaluarYRegistrarAlerta(dispositivo, lectura);
    console.info('[ESP32] Lectura recibida:', dispositivo.codigo_nodo, 'ID:', lectura.id, 'fecha:', lectura.fecha_hora);

    return res.status(201).json({
      ok: true,
      lectura_id: lectura.id,
      fecha_hora: lectura.fecha_hora,
      alerta_generada: alerta,
      config: extraerConfigNodo(dispositivo),
    });
  } catch (err) {
    return next(err);
  }
}

async function obtenerConfigNodo(req, res, next) {
  try {
    const codigoNodo = typeof req.params.codigo_nodo === 'string' ? req.params.codigo_nodo.trim() : '';
    if (!codigoNodo || codigoNodo.length > 40) {
      return res.status(400).json({
        ok: false,
        error: 'codigo_nodo inválido.',
      });
    }

    const dispositivo = await repo.obtenerDispositivoPorCodigo(codigoNodo);
    if (!dispositivo) {
      return res.status(404).json({
        ok: false,
        error: `Dispositivo "${codigoNodo}" no encontrado.`,
      });
    }

    return res.json({
      ok: true,
      codigo_nodo: dispositivo.codigo_nodo,
      activo: dispositivo.activo,
      actualizado_en: dispositivo.actualizado_en,
      config: extraerConfigNodo(dispositivo),
    });
  } catch (err) {
    return next(err);
  }
}

// Router montado en /api/iot
const iotRouter = express.Router();
iotRouter.post('/lecturas', verificarApiKeyIoT, registrarLectura);
iotRouter.get('/config/:codigo_nodo', verificarApiKeyIoT, obtenerConfigNodo);

// Alias montado en /api/lecturas
const lecturasRouter = express.Router();
lecturasRouter.post('/', verificarApiKeyIoT, registrarLectura);

module.exports = {
  iotRouter,
  lecturasRouter,
  extraerConfigNodo,
  evaluarYRegistrarAlerta,
  validarPayloadLectura,
};
