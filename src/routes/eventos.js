'use strict';
const express=require('express');
const repo=require('../db');
const admin=express.Router(), publico=express.Router();
const espacios=['Sala principal','Cubículo 1','Cubículo 2','Todo el CID'];
const impactos=['Bajo','Moderado','Alto','Desconocido'];
const accesos=['Sin restricciones','Acceso parcial','Reservado para el evento'];
const estados=['borrador','publicado','cancelado'];
function fechaLocal(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return null;
  const d=new Date(value+'-05:00');
  if(!Number.isFinite(d.getTime()))return null;
  // Quintana Roo usa UTC-5. Comprueba que no se normalizaron fechas inexistentes.
  if(new Date(d.getTime()-5*3600000).toISOString().slice(0,16)!==value)return null;
  return d.toISOString();
}
function validar(body){
  const {titulo,inicio,fin,espacio,impacto,acceso,descripcion='',estado}=body||{};
  const a=fechaLocal(inicio),b=fechaLocal(fin);
  if(typeof titulo!=='string'||!titulo.trim()||titulo.trim().length>120)return {error:'Escribe un nombre de hasta 120 caracteres.'};
  if(!a||!b||Date.parse(b)<=Date.parse(a))return {error:'La fecha y hora de término deben ser posteriores al inicio.'};
  if(!espacios.includes(espacio)||!impactos.includes(impacto)||!accesos.includes(acceso)||!estados.includes(estado))return {error:'Selecciona opciones válidas para el evento.'};
  if(typeof descripcion!=='string'||descripcion.length>1000)return {error:'La descripción admite hasta 1000 caracteres.'};
  return {evento:{titulo:titulo.trim(),inicio:a,fin:b,espacio,impacto,acceso,descripcion:descripcion.trim(),estado}};
}
const wrap=fn=>async(req,res,next)=>{try{await fn(req,res)}catch(e){next(e)}};
function idValido(req){const n=Number(req.params.id);return Number.isSafeInteger(n)&&n>0&&n<=2147483647?n:null}
publico.get('/',wrap(async(req,res)=>{res.set('Cache-Control','no-store');res.json({ok:true,eventos:await repo.listarEventos(true)});}));
admin.get('/',wrap(async(req,res)=>{res.set('Cache-Control','no-store');res.json({ok:true,eventos:await repo.listarEventos(false)});}));
admin.post('/',wrap(async(req,res)=>{const {evento,error}=validar(req.body);if(error)return res.status(400).json({ok:false,error});res.status(201).json({ok:true,evento:await repo.crearEvento(evento)});}));
admin.put('/:id',wrap(async(req,res)=>{const id=idValido(req);if(!id)return res.status(400).json({ok:false,error:'Identificador inválido.'});const {evento,error}=validar(req.body);if(error)return res.status(400).json({ok:false,error});const actualizado=await repo.actualizarEvento(id,evento);if(!actualizado)return res.status(404).json({ok:false,error:'Evento no encontrado.'});res.json({ok:true,evento:actualizado});}));
admin.patch('/:id/cancelar',wrap(async(req,res)=>{const id=idValido(req);if(!id)return res.status(400).json({ok:false,error:'Identificador inválido.'});const evento=await repo.cancelarEvento(id);if(!evento)return res.status(404).json({ok:false,error:'Evento no encontrado.'});res.json({ok:true,evento});}));
module.exports={admin,publico,validar};
