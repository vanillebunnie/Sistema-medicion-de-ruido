'use strict';

const express = require('express');
const jwt = require('jsonwebtoken');
const repo = require('../db');
const { estadoConexion } = require('../db/estadoConexion');
const { verificarAdminJWT } = require('../middleware/auth');
const { getAccount, verifyPassword, updateAccount, equal } = require('../security/account');
const { evaluarYRegistrarAlerta } = require('./iot');

const router = express.Router();

function parsearEnteroOpcional(valor, { nombre, defecto = null, min = 1, max = 10000 }) {
  if (valor === undefined || valor === null || valor === '') {
    return { valor: defecto, error: null };
  }
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < min || numero > max) {
    return {
      valor: null,
      error: `${nombre} debe ser un número entero entre ${min} y ${max}.`,
    };
  }
  return { valor: numero, error: null };
}

function validarConfigDispositivo(datos, { requerirCodigo = false } = {}) {
  const errores = [];

  if (requerirCodigo) {
    if (typeof datos.codigo_nodo !== 'string' || datos.codigo_nodo.trim().length === 0 || datos.codigo_nodo.trim().length > 40) {
      errores.push('codigo_nodo es obligatorio y debe tener entre 1 y 40 caracteres.');
    }
  }

  if (typeof datos.nombre_ubicacion !== 'string' || datos.nombre_ubicacion.trim().length === 0 || datos.nombre_ubicacion.trim().length > 100) {
    errores.push('nombre_ubicacion es obligatorio y debe tener entre 1 y 100 caracteres.');
  }

  if (datos.descripcion !== null && datos.descripcion !== undefined && typeof datos.descripcion !== 'string') {
    errores.push('descripcion debe ser texto o null.');
  }

  if (typeof datos.activo !== 'boolean') {
    errores.push('activo debe ser un valor booleano.');
  }

  if (!Number.isInteger(datos.umbral_ruido_medio) || datos.umbral_ruido_medio < 0 || datos.umbral_ruido_medio > 100) {
    errores.push('umbral_ruido_medio debe ser un entero entre 0 y 100.');
  }

  if (!Number.isInteger(datos.umbral_ruido_alto) || datos.umbral_ruido_alto < 0 || datos.umbral_ruido_alto > 100) {
    errores.push('umbral_ruido_alto debe ser un entero entre 0 y 100.');
  }

  if (
    Number.isInteger(datos.umbral_ruido_medio) &&
    Number.isInteger(datos.umbral_ruido_alto) &&
    datos.umbral_ruido_alto <= datos.umbral_ruido_medio
  ) {
    errores.push('umbral_ruido_alto debe ser estrictamente mayor que umbral_ruido_medio.');
  }

  if (!Number.isInteger(datos.intervalo_envio_seg) || datos.intervalo_envio_seg < 5 || datos.intervalo_envio_seg > 3600) {
    errores.push('intervalo_envio_seg debe ser un entero entre 5 y 3600.');
  }

  if (!Number.isInteger(datos.ventana_muestreo_ms) || datos.ventana_muestreo_ms < 20 || datos.ventana_muestreo_ms > 500) {
    errores.push('ventana_muestreo_ms debe ser un entero entre 20 y 500.');
  }

  if (!Number.isInteger(datos.pico_silencio_base) || datos.pico_silencio_base < 0 || datos.pico_silencio_base > 4094) {
    errores.push('pico_silencio_base debe ser un entero entre 0 y 4094.');
  }

  if (!Number.isInteger(datos.pico_ruido_fuerte) || datos.pico_ruido_fuerte < 1 || datos.pico_ruido_fuerte > 4095) {
    errores.push('pico_ruido_fuerte debe ser un entero entre 1 y 4095.');
  }

  if (
    Number.isInteger(datos.pico_silencio_base) &&
    Number.isInteger(datos.pico_ruido_fuerte) &&
    datos.pico_ruido_fuerte <= datos.pico_silencio_base
  ) {
    errores.push('pico_ruido_fuerte debe ser estrictamente mayor que pico_silencio_base.');
  }

  return errores;
}

// Acceso administrativo: limitación básica de intentos por dirección.
const attempts = new Map();
function limitAttempts(req,res,next) {
  const now=Date.now(), key=req.ip || 'local';
  for(const [k,v] of attempts) if(v.until<=now) attempts.delete(k);
  let item=attempts.get(key);
  if(!item){if(attempts.size>=10000)return res.status(429).json({ok:false,error:'Demasiados intentos. Inténtalo más tarde.'});item={count:0,until:now+15*60*1000};attempts.set(key,item);}
  if(item.count>=10)return res.status(429).json({ok:false,error:'Demasiados intentos. Inténtalo en 15 minutos.'});
  item.count++;next();
}
router.post('/login', limitAttempts, (req,res,next)=>{
  try{
    const {usuario,password}=req.body||{};
    if(typeof usuario!=='string'||!usuario.trim()||usuario.length>100||typeof password!=='string'||!password||password.length>1024)return res.status(400).json({ok:false,error:'Proporciona usuario y contraseña.'});
    const account=getAccount(), secret=process.env.JWT_SECRET;
    if(!secret)throw Error('JWT_SECRET no configurado');
    const passwordOk=verifyPassword(account,password);
    if(!passwordOk||!equal(usuario.trim(),account.usuario))return res.status(401).json({ok:false,error:'Credenciales inválidas.'});
    attempts.delete(req.ip||'local');
    const token=jwt.sign({usuario:account.usuario,rol:'admin',version:account.version},secret,{expiresIn:'12h',algorithm:'HS256'});
    return res.json({ok:true,token,expira_en:'12h',usuario:account.usuario});
  }catch(e){next(e);}
});
router.use(verificarAdminJWT);
router.use('/eventos', require('./eventos').admin);
router.get('/cuenta',(req,res)=>res.json({ok:true,usuario:req.admin.usuario}));
router.put('/cuenta',limitAttempts,(req,res,next)=>{
  try{
    const {usuario,password_actual,password_nueva}=req.body||{};
    if(typeof usuario!=='string'||!/^[\p{L}\p{N}._@-]{3,64}$/u.test(usuario.trim()))return res.status(400).json({ok:false,error:'El usuario debe tener de 3 a 64 caracteres válidos.'});
    if(typeof password_actual!=='string'||!password_actual||password_actual.length>1024||typeof password_nueva!=='string'||password_nueva.length>128||(password_nueva&&password_nueva.length<12))return res.status(400).json({ok:false,error:'Ingresa la contraseña actual. La nueva, si se cambia, debe tener de 12 a 128 caracteres.'});
    const account=getAccount();
    if(!verifyPassword(account,password_actual))return res.status(403).json({ok:false,error:'La contraseña actual no es correcta.'});
    if(usuario.trim()===account.usuario&&!password_nueva)return res.status(400).json({ok:false,error:'No hay cambios para guardar.'});
    updateAccount(account,usuario.trim(),password_nueva);
    attempts.delete(req.ip||'local');
    return res.json({ok:true,mensaje:'Credenciales actualizadas. Inicia sesión nuevamente.'});
  }catch(e){next(e);}
});

// GET /api/admin/resumen
router.get('/resumen', async (req, res, next) => {
  try {
    const [estadosActivos, todosDispositivos, alertasPendientes] = await Promise.all([
      repo.obtenerEstadoActual(),
      repo.obtenerDispositivos(),
      repo.obtenerAlertas({ solo_pendientes: true, limite: 500 }),
    ]);

    const mapaEstados = new Map(estadosActivos.map((e) => [e.dispositivo_id, e]));
    const pendientesPorNodo = new Map();
    for (const alerta of alertasPendientes) {
      pendientesPorNodo.set(
        alerta.dispositivo_id,
        (pendientesPorNodo.get(alerta.dispositivo_id) || 0) + 1
      );
    }

    const nodos = todosDispositivos.map((d) => {
      const estado = mapaEstados.get(d.id);
      if (estado) {
        return estado;
      }
      // Nodo inactivo: conserva visibilidad técnica completa en el panel de administración
      return {
        dispositivo_id: d.id,
        codigo_nodo: d.codigo_nodo,
        nombre_ubicacion: d.nombre_ubicacion,
        descripcion: d.descripcion,
        activo: d.activo,
        lectura_id: null,
        ruido_promedio: null,
        ruido_maximo: null,
        picos_ruido: null,
        movimiento: null,
        fecha_hora: null,
        ruido_anterior: null,
        delta_ruido: null,
        tendencia: 'ESTABLE',
        nivel_ruido: 'SIN_DATOS',
        en_alerta_ruido: false,
        umbral_ruido_medio: d.umbral_ruido_medio,
        umbral_ruido_alto: d.umbral_ruido_alto,
        intervalo_envio_seg: d.intervalo_envio_seg,
        ventana_muestreo_ms: d.ventana_muestreo_ms,
        pico_silencio_base: d.pico_silencio_base,
        pico_ruido_fuerte: d.pico_ruido_fuerte,
        actualizado_en: d.actualizado_en,
        alertas_pendientes: pendientesPorNodo.get(d.id) || 0,
      };
    });

    for (const nodo of nodos) nodo.conexion = estadoConexion(nodo);
    const nodosEnAlerta = nodos.filter((n) => n.en_alerta_ruido).length;

    return res.json({
      ok: true,
      fecha_servidor: new Date().toISOString(),
      resumen_global: {
        total_nodos: nodos.length,
        nodos_activos: estadosActivos.length,
        nodos_en_linea: nodos.filter(n => n.conexion === 'EN_LINEA').length,
        nodos_en_alerta: nodosEnAlerta,
        alertas_pendientes: alertasPendientes.length,
      },
      nodos,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/admin/estadisticas/horas?dispositivo_id=1&horas=24
router.get('/estadisticas/horas', async (req, res, next) => {
  try {
    const pDisp = parsearEnteroOpcional(req.query.dispositivo_id, {
      nombre: 'dispositivo_id',
      defecto: null,
      min: 1,
      max: 1000000,
    });
    const pHoras = parsearEnteroOpcional(req.query.horas, {
      nombre: 'horas',
      defecto: 24,
      min: 1,
      max: 720,
    });

    if (pDisp.error || pHoras.error) {
      return res.status(400).json({
        ok: false,
        error: pDisp.error || pHoras.error,
      });
    }

    const datos = await repo.obtenerEstadisticasHorarias({
      dispositivo_id: pDisp.valor,
      horas: pHoras.valor,
    });

    return res.json({
      ok: true,
      dispositivo_id: pDisp.valor,
      horas: pHoras.valor,
      datos,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/admin/estadisticas/dias?dispositivo_id=1&dias=7
router.get('/estadisticas/dias', async (req, res, next) => {
  try {
    const pDisp = parsearEnteroOpcional(req.query.dispositivo_id, {
      nombre: 'dispositivo_id',
      defecto: null,
      min: 1,
      max: 1000000,
    });
    const pDias = parsearEnteroOpcional(req.query.dias, {
      nombre: 'dias',
      defecto: 7,
      min: 1,
      max: 365,
    });

    if (pDisp.error || pDias.error) {
      return res.status(400).json({
        ok: false,
        error: pDisp.error || pDias.error,
      });
    }

    const datos = await repo.obtenerResumenDiario({
      dispositivo_id: pDisp.valor,
      dias: pDias.valor,
    });

    return res.json({
      ok: true,
      dispositivo_id: pDisp.valor,
      dias: pDias.valor,
      datos,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/admin/lecturas?dispositivo_id=1&limite=50
router.get('/lecturas', async (req, res, next) => {
  try {
    const pDisp = parsearEnteroOpcional(req.query.dispositivo_id, {
      nombre: 'dispositivo_id',
      defecto: null,
      min: 1,
      max: 1000000,
    });
    const pLimite = parsearEnteroOpcional(req.query.limite, {
      nombre: 'limite',
      defecto: 50,
      min: 1,
      max: 500,
    });

    if (pDisp.error || pLimite.error) {
      return res.status(400).json({
        ok: false,
        error: pDisp.error || pLimite.error,
      });
    }

    const lecturas = await repo.obtenerLecturas({
      dispositivo_id: pDisp.valor,
      limite: pLimite.valor,
    });

    return res.json({
      ok: true,
      dispositivo_id: pDisp.valor,
      limite: pLimite.valor,
      total: lecturas.length,
      lecturas,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/admin/dispositivos
router.get('/dispositivos', async (req, res, next) => {
  try {
    const dispositivos = await repo.obtenerDispositivos();
    return res.json({
      ok: true,
      total: dispositivos.length,
      dispositivos,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/dispositivos
router.post('/dispositivos', async (req, res, next) => {
  try {
    const body = req.body || {};
    const candidato = {
      codigo_nodo: typeof body.codigo_nodo === 'string' ? body.codigo_nodo.trim() : body.codigo_nodo,
      nombre_ubicacion: typeof body.nombre_ubicacion === 'string' ? body.nombre_ubicacion.trim() : body.nombre_ubicacion,
      descripcion: body.descripcion === undefined ? null : body.descripcion,
      umbral_ruido_medio: body.umbral_ruido_medio === undefined ? 40 : body.umbral_ruido_medio,
      umbral_ruido_alto: body.umbral_ruido_alto === undefined ? 70 : body.umbral_ruido_alto,
      intervalo_envio_seg: body.intervalo_envio_seg === undefined ? 60 : body.intervalo_envio_seg,
      ventana_muestreo_ms: body.ventana_muestreo_ms === undefined ? 50 : body.ventana_muestreo_ms,
      pico_silencio_base: body.pico_silencio_base === undefined ? 80 : body.pico_silencio_base,
      pico_ruido_fuerte: body.pico_ruido_fuerte === undefined ? 1800 : body.pico_ruido_fuerte,
      activo: body.activo === undefined ? true : body.activo,
    };

    const errores = validarConfigDispositivo(candidato, { requerirCodigo: true });
    if (errores.length > 0) {
      return res.status(400).json({
        ok: false,
        error: 'Datos de dispositivo inválidos.',
        detalles: errores,
      });
    }

    const dispositivo = await repo.crearDispositivo(candidato);
    return res.status(201).json({
      ok: true,
      dispositivo,
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({
        ok: false,
        error: 'Ya existe un dispositivo registrado con ese codigo_nodo.',
      });
    }
    return next(err);
  }
});

// PUT /api/admin/dispositivos/:id
router.put('/dispositivos/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        ok: false,
        error: 'El parámetro id debe ser un entero positivo.',
      });
    }

    const existente = await repo.obtenerDispositivoPorId(id);
    if (!existente) {
      return res.status(404).json({
        ok: false,
        error: `No se encontró el dispositivo con id ${id}.`,
      });
    }

    const body = req.body || {};
    const actualizado = {
      nombre_ubicacion:
        body.nombre_ubicacion !== undefined
          ? (typeof body.nombre_ubicacion === 'string' ? body.nombre_ubicacion.trim() : body.nombre_ubicacion)
          : existente.nombre_ubicacion,
      descripcion: body.descripcion !== undefined ? body.descripcion : existente.descripcion,
      activo: body.activo !== undefined ? body.activo : existente.activo,
      umbral_ruido_medio:
        body.umbral_ruido_medio !== undefined ? body.umbral_ruido_medio : existente.umbral_ruido_medio,
      umbral_ruido_alto:
        body.umbral_ruido_alto !== undefined ? body.umbral_ruido_alto : existente.umbral_ruido_alto,
      intervalo_envio_seg:
        body.intervalo_envio_seg !== undefined ? body.intervalo_envio_seg : existente.intervalo_envio_seg,
      ventana_muestreo_ms:
        body.ventana_muestreo_ms !== undefined ? body.ventana_muestreo_ms : existente.ventana_muestreo_ms,
      pico_silencio_base:
        body.pico_silencio_base !== undefined ? body.pico_silencio_base : existente.pico_silencio_base,
      pico_ruido_fuerte:
        body.pico_ruido_fuerte !== undefined ? body.pico_ruido_fuerte : existente.pico_ruido_fuerte,
    };

    const errores = validarConfigDispositivo(actualizado, { requerirCodigo: false });
    if (errores.length > 0) {
      return res.status(400).json({
        ok: false,
        error: 'Parámetros de actualización inválidos.',
        detalles: errores,
      });
    }

    const dispositivo = await repo.actualizarDispositivo(id, actualizado);
    return res.json({
      ok: true,
      dispositivo,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/admin/alertas?solo_pendientes=true
router.get('/alertas', async (req, res, next) => {
  try {
    const soloPendientes = req.query.solo_pendientes === 'true';
    const pDisp = parsearEnteroOpcional(req.query.dispositivo_id, {
      nombre: 'dispositivo_id',
      defecto: null,
      min: 1,
      max: 1000000,
    });
    const pLimite = parsearEnteroOpcional(req.query.limite, {
      nombre: 'limite',
      defecto: 100,
      min: 1,
      max: 500,
    });

    if (pDisp.error || pLimite.error) {
      return res.status(400).json({
        ok: false,
        error: pDisp.error || pLimite.error,
      });
    }

    const alertas = await repo.obtenerAlertas({
      solo_pendientes: soloPendientes,
      dispositivo_id: pDisp.valor,
      limite: pLimite.valor,
    });

    return res.json({
      ok: true,
      solo_pendientes: soloPendientes,
      total: alertas.length,
      alertas,
    });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/admin/alertas/:id/atender
router.patch('/alertas/:id/atender', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        ok: false,
        error: 'El parámetro id debe ser un entero positivo.',
      });
    }

    const alerta = await repo.atenderAlerta(id);
    if (!alerta) {
      return res.status(404).json({
        ok: false,
        error: `No se encontró la alerta con id ${id}.`,
      });
    }

    return res.json({
      ok: true,
      alerta,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/simular
router.post('/simular', async (req, res, next) => {
  try {
    const body = req.body || {};
    let dispositivo = null;

    if (body.dispositivo_id !== undefined) {
      const id = Number(body.dispositivo_id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
          ok: false,
          error: 'dispositivo_id debe ser un entero positivo.',
        });
      }
      dispositivo = await repo.obtenerDispositivoPorId(id);
    } else if (typeof body.codigo_nodo === 'string' && body.codigo_nodo.trim()) {
      dispositivo = await repo.obtenerDispositivoPorCodigo(body.codigo_nodo.trim());
    } else {
      const dispositivos = await repo.obtenerDispositivos();
      dispositivo = dispositivos.find((d) => d.activo) || dispositivos[0] || null;
    }

    if (!dispositivo) {
      return res.status(404).json({
        ok: false,
        error: 'No se encontró un dispositivo válido para simular la lectura.',
      });
    }

    if (process.env.USE_MOCK_DB !== 'true' || process.env.MOCK_SEED_DATA !== 'true') return res.status(403).json({ok:false,error:'El simulador solo está habilitado en modo de demostración con datos de prueba.'});
    if (!dispositivo.activo) return res.status(403).json({ok:false,error:'El dispositivo está inactivo.'});
    // Generar valores realistas para los campos omitidos
    const ruidoPromedio =
      body.ruido_promedio !== undefined
        ? body.ruido_promedio
        : Math.round((20 + Math.random() * 62) * 100) / 100;

    if (typeof ruidoPromedio !== 'number' || !Number.isFinite(ruidoPromedio) || ruidoPromedio < 0 || ruidoPromedio > 100) {
      return res.status(400).json({
        ok: false,
        error: 'ruido_promedio debe ser un número entre 0 y 100.',
      });
    }

    const ruidoMaximo =
      body.ruido_maximo !== undefined
        ? body.ruido_maximo
        : Math.min(100, Math.max(Math.ceil(ruidoPromedio), Math.round(ruidoPromedio + 5 + Math.random() * 15)));

    if (typeof ruidoMaximo !== 'number' || !Number.isInteger(ruidoMaximo) || ruidoMaximo < 0 || ruidoMaximo > 100) {
      return res.status(400).json({
        ok: false,
        error: 'ruido_maximo debe ser un entero entre 0 y 100.',
      });
    }

    if (ruidoPromedio > ruidoMaximo) return res.status(400).json({ok:false,error:'El ruido máximo no puede ser inferior al promedio.'});
    const picosRuido =
      body.picos_ruido !== undefined
        ? body.picos_ruido
        : ruidoMaximo >= dispositivo.umbral_ruido_alto
          ? Math.floor(2 + Math.random() * 5)
          : Math.floor(Math.random() * 4);

    if (typeof picosRuido !== 'number' || !Number.isInteger(picosRuido) || picosRuido < 0) {
      return res.status(400).json({
        ok: false,
        error: 'picos_ruido debe ser un entero mayor o igual a 0.',
      });
    }

    const movimiento =
      body.movimiento !== undefined
        ? body.movimiento
        : ruidoPromedio >= 30 || Math.random() > 0.45;

    if (typeof movimiento !== 'boolean') {
      return res.status(400).json({
        ok: false,
        error: 'movimiento debe ser un valor booleano.',
      });
    }

    const lectura = await repo.insertarLectura({
      dispositivo_id: dispositivo.id,
      ruido_promedio: Math.round(ruidoPromedio * 100) / 100,
      ruido_maximo: ruidoMaximo,
      picos_ruido: picosRuido,
      movimiento,
    });

    const alertaGenerada = await evaluarYRegistrarAlerta(dispositivo, lectura);

    return res.status(201).json({
      ok: true,
      dispositivo_id: dispositivo.id,
      codigo_nodo: dispositivo.codigo_nodo,
      nombre_ubicacion: dispositivo.nombre_ubicacion,
      lectura,
      alerta_generada: alertaGenerada,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
