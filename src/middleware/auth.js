'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const {getAccount, equal} = require('../security/account');

function compararSeguro(valorRecibido, valorEsperado) {
  if (typeof valorRecibido !== 'string' || typeof valorEsperado !== 'string') {
    return false;
  }
  const bufA = Buffer.from(valorRecibido, 'utf8');
  const bufB = Buffer.from(valorEsperado, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function verificarApiKeyIoT(req, res, next) {
  const apiKeyRecibida = req.headers['x-api-key'];
  const apiKeyEsperada = process.env.IOT_API_KEY;

  if (!apiKeyEsperada) {
    return res.status(500).json({
      ok: false,
      error: 'Configuración incompleta: IOT_API_KEY no definida en el servidor.',
    });
  }

  if (typeof apiKeyRecibida !== 'string' || !compararSeguro(apiKeyRecibida, apiKeyEsperada)) {
    return res.status(401).json({
      ok: false,
      error: 'Acceso no autorizado: encabezado x-api-key faltante o inválido.',
    });
  }

  return next();
}

function verificarAdminJWT(req, res, next) {
  const authHeader = req.headers.authorization;
  const jwtSecret = process.env.JWT_SECRET;

  if (!jwtSecret) {
    return res.status(500).json({
      ok: false,
      error: 'Configuración incompleta: JWT_SECRET no definida en el servidor.',
    });
  }

  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      ok: false,
      error: 'Acceso no autorizado: token Bearer requerido.',
    });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({
      ok: false,
      error: 'Acceso no autorizado: token vacío.',
    });
  }

  try {
    const payload = jwt.verify(token, jwtSecret, {algorithms:['HS256']});
    const account = getAccount();
    if (payload.rol !== 'admin' || !equal(payload.usuario,account.usuario) || !equal(payload.version,account.version)) return res.status(401).json({ok:false,error:'Sesión no válida. Vuelve a iniciar sesión.'});
    req.admin = payload;
    return next();
  } catch (err) {
    const mensaje =
      err.name === 'TokenExpiredError'
        ? 'Sesión expirada: vuelve a iniciar sesión.'
        : 'Token inválido.';
    return res.status(401).json({
      ok: false,
      error: mensaje,
    });
  }
}

module.exports = {
  compararSeguro,
  verificarApiKeyIoT,
  verificarAdminJWT,
};
