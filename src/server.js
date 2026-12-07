'use strict';

require('dotenv').config();

const path = require('path');
const os = require('node:os');
const express = require('express');
const cors = require('cors');

const { iotRouter, lecturasRouter } = require('./routes/iot');
const publicRoutes = require('./routes/public');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const USAR_MOCK = process.env.USE_MOCK_DB === 'true';

// Middlewares globales
app.use(cors());
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

// Salud del servicio
app.get('/api/health', (req, res) => {
  return res.json({
    ok: true,
    modo_bd: USAR_MOCK ? 'mock' : 'postgresql',
    fecha_servidor: new Date().toISOString(),
    datos_ejemplo: USAR_MOCK && process.env.MOCK_SEED_DATA !== 'false',
  });
});

// Rutas de la API
app.use('/api/lecturas', lecturasRouter);
app.use('/api/iot', iotRouter);
app.use('/api/public', publicRoutes);
app.use('/api/admin', adminRoutes);

// Ruta API no encontrada
app.use('/api', (req, res) => {
  return res.status(404).json({
    ok: false,
    error: `Ruta no encontrada: ${req.method} ${req.originalUrl}`,
  });
});

// Manejo centralizado de errores JSON
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400 && 'body' in err))) {
    return res.status(400).json({
      ok: false,
      error: 'JSON malformado en el cuerpo de la petición.',
    });
  }

  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      ok: false,
      error: 'El cuerpo de la petición supera el límite máximo permitido (100kb).',
    });
  }

  if (err && err.code === '23505') {
    return res.status(409).json({
      ok: false,
      error: 'Conflicto: ya existe un registro con un valor único duplicado.',
    });
  }

  if (err && (err.code === '23514' || err.code === '22P02')) {
    return res.status(400).json({
      ok: false,
      error: 'Los datos proporcionados incumplen las restricciones de formato o rango.',
    });
  }

  if (err && err.code === '23503') {
    return res.status(400).json({
      ok: false,
      error: 'Referencia inválida a un registro relacionado inexistente.',
    });
  }

  console.error('[Error servidor]', err);
  return res.status(500).json({
    ok: false,
    error: 'Error interno del servidor.',
  });
});

if (require.main === module) {
  app.listen(PORT, () => {
    const modoEtiqueta = USAR_MOCK ? 'MOCK (en memoria, sin PostgreSQL)' : 'PostgreSQL';
    console.log(`[monitor-ruido-iot] Servidor escuchando en http://localhost:${PORT} | Modo BD: ${modoEtiqueta}`);
    if (USAR_MOCK && process.env.MOCK_SEED_DATA === 'false') console.log('[ESP32] Prueba de hardware: memoria vacía, sin lecturas ficticias.');
    for (const entries of Object.values(os.networkInterfaces())) for (const address of entries || []) if (address.family === 'IPv4' && !address.internal) console.log('[Red local] http://' + address.address + ':' + PORT);
  });
}

module.exports = app;
