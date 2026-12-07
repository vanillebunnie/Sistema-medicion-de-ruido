#!/usr/bin/env node
'use strict';

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const rawBaseUrl = process.argv[2] || 'http://localhost:3000';
const BASE_URL = rawBaseUrl.replace(/\/+$/, '');
const CODIGO_NODO = process.argv[3] || process.env.VERIFY_NODE_CODE || 'ESP32-BIBLIO-01';

const IOT_API_KEY = process.env.IOT_API_KEY || '';
const ADMIN_USER = process.env.ADMIN_USER || '';
const ADMIN_PASS = process.env.ADMIN_PASS || '';

const resultados = [];

function registrar(paso, ok, detalle) {
  const etiqueta = ok ? 'PASS' : 'FAIL';
  resultados.push({ paso, ok, detalle });
  console.log(`[${etiqueta}] ${paso} — ${detalle}`);
}

async function solicitarJson(endpoint, options = {}) {
  const url = `${BASE_URL}${endpoint}`;
  const resp = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.headers || {}),
    },
  });

  const texto = await resp.text();
  let json = null;
  try {
    json = JSON.parse(texto);
  } catch (_) {
    json = null;
  }

  return { status: resp.status, json, texto, url };
}

async function main() {
  console.log('============================================================');
  console.log(' monitor-ruido-iot — Verificación de Despliegue');
  console.log(` Destino : ${BASE_URL}`);
  console.log(` Nodo    : ${CODIGO_NODO}`);
  console.log('============================================================\n');

  if (typeof fetch !== 'function') {
    console.error('Error: Este script requiere Node.js 18+ con soporte nativo de fetch.');
    process.exit(1);
  }

  // 1. GET /api/health
  try {
    const res = await solicitarJson('/api/health');
    const ok = res.status === 200 && res.json && res.json.ok === true && typeof res.json.modo_bd === 'string';
    if (ok) {
      registrar(
        '1. GET /api/health',
        true,
        `HTTP 200 | modo_bd=${res.json.modo_bd} | fecha_servidor=${res.json.fecha_servidor}`
      );
    } else {
      registrar('1. GET /api/health', false, `HTTP ${res.status} | respuesta inesperada: ${res.texto}`);
    }
  } catch (err) {
    registrar('1. GET /api/health', false, `Error de conexión: ${err.message}`);
  }

  // 2. GET /api/public/status
  try {
    const res = await solicitarJson('/api/public/status');
    const ok = res.status === 200 && res.json && res.json.ok === true && Array.isArray(res.json.zonas);
    if (ok) {
      const nombres = res.json.zonas.map((z) => z.zona).join(', ') || 'ninguna';
      registrar(
        '2. GET /api/public/status',
        true,
        `HTTP 200 | ${res.json.zonas.length} zona(s) activa(s): ${nombres}`
      );
    } else {
      registrar('2. GET /api/public/status', false, `HTTP ${res.status} | respuesta inesperada: ${res.texto}`);
    }
  } catch (err) {
    registrar('2. GET /api/public/status', false, `Error de conexión: ${err.message}`);
  }

  // 3. POST /api/admin/login
  if (!ADMIN_USER || !ADMIN_PASS) {
    registrar('3. POST /api/admin/login', false, 'Faltan ADMIN_USER o ADMIN_PASS en .env');
  } else {
    try {
      const res = await solicitarJson('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario: ADMIN_USER, password: ADMIN_PASS }),
      });
      const ok = res.status === 200 && res.json && res.json.ok === true && typeof res.json.token === 'string' && res.json.token.length > 20;
      if (ok) {
        registrar(
          '3. POST /api/admin/login',
          true,
          `HTTP 200 | JWT obtenido (expira_en=${res.json.expira_en || '12h'})`
        );
      } else {
        registrar('3. POST /api/admin/login', false, `HTTP ${res.status} | ${res.json ? res.json.error : res.texto}`);
      }
    } catch (err) {
      registrar('3. POST /api/admin/login', false, `Error de conexión: ${err.message}`);
    }
  }

  // 4. POST /api/lecturas (simulando al ESP32 con x-api-key)
  if (!IOT_API_KEY) {
    registrar('4. POST /api/lecturas', false, 'Falta IOT_API_KEY en .env');
  } else {
    try {
      const payloadEsp32 = {
        codigo_nodo: CODIGO_NODO,
        ruido_promedio: 34.5,
        ruido_maximo: 48,
        picos_ruido: 1,
        movimiento: true,
      };

      const res = await solicitarJson('/api/lecturas', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': IOT_API_KEY,
        },
        body: JSON.stringify(payloadEsp32),
      });

      const intervalo = res.json && res.json.config ? res.json.config.intervalo_envio_seg : undefined;
      const ok =
        res.status === 201 &&
        res.json &&
        res.json.ok === true &&
        typeof intervalo === 'number';

      if (ok) {
        registrar(
          '4. POST /api/lecturas',
          true,
          `HTTP 201 | lectura_id=${res.json.lectura_id} | config.intervalo_envio_seg=${intervalo}s`
        );
      } else {
        registrar('4. POST /api/lecturas', false, `HTTP ${res.status} | ${res.json ? res.json.error : res.texto}`);
      }
    } catch (err) {
      registrar('4. POST /api/lecturas', false, `Error de conexión: ${err.message}`);
    }
  }

  const total = resultados.length;
  const aprobadas = resultados.filter((r) => r.ok).length;
  const fallidas = total - aprobadas;

  console.log('\n------------------------------------------------------------');
  console.log(` Resumen: ${aprobadas}/${total} pruebas PASS | ${fallidas} FAIL`);
  console.log('------------------------------------------------------------');

  process.exit(fallidas === 0 ? 0 : 1);
}

main();
