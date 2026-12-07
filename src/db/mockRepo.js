'use strict';

function redondear2(num) {
  return Math.round(num * 100) / 100;
}

function truncarHoraUTC(fechaIso) {
  const d = new Date(fechaIso);
  d.setUTCMinutes(0, 0, 0);
  return d.toISOString();
}

function truncarDiaUTC(fechaIso) {
  const d = new Date(fechaIso);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

function compararLecturasAsc(a, b) {
  const diff = new Date(a.fecha_hora).getTime() - new Date(b.fecha_hora).getTime();
  if (diff !== 0) return diff;
  return a.id - b.id;
}

function compararLecturasDesc(a, b) {
  return compararLecturasAsc(b, a);
}

function crearEstadoInicial() {
  const ahoraMs = Date.now();
  const inicioDispositivosIso = new Date(ahoraMs - 30 * 24 * 60 * 60 * 1000).toISOString();

  const dispositivos = [
    {
      id: 1,
      codigo_nodo: 'ESP32-BIBLIO-01',
      nombre_ubicacion: 'CID - Sala principal',
      descripcion: 'Sala principal del Centro de Información y Documentación.',
      umbral_ruido_medio: 40,
      umbral_ruido_alto: 70,
      intervalo_envio_seg: 60,
      ventana_muestreo_ms: 50,
      pico_silencio_base: 80,
      pico_ruido_fuerte: 1800,
      activo: true,
      creado_en: inicioDispositivosIso,
      actualizado_en: inicioDispositivosIso,
    },
    {
      id: 2,
      codigo_nodo: 'ESP32-BIBLIO-02',
      nombre_ubicacion: 'Biblioteca - Área de cubículos',
      descripcion: 'Zona de cubículos individuales y mesas de trabajo colaborativo.',
      umbral_ruido_medio: 45,
      umbral_ruido_alto: 75,
      intervalo_envio_seg: 60,
      ventana_muestreo_ms: 50,
      pico_silencio_base: 80,
      pico_ruido_fuerte: 1800,
      activo: true,
      creado_en: inicioDispositivosIso,
      actualizado_en: inicioDispositivosIso,
    },
  ];

  // Sin datos ficticios por defecto: acepta lecturas del ESP32 en memoria.
  if (process.env.MOCK_SEED_DATA !== 'true') return { dispositivos: [dispositivos[0]], lecturas: [], alertas: [], nextDispositivoId: 3, nextLecturaId: 1, nextAlertaId: 1 };

  const lecturas = [];
  let nextLecturaId = 1;

  // Generar 24 horas de lecturas realistas cada 10 minutos (145 puntos por nodo)
  const finMinutoMs = Math.floor(ahoraMs / 60000) * 60000;
  const inicio24hMs = finMinutoMs - 24 * 60 * 60 * 1000;
  const pasoMs = 10 * 60 * 1000;

  let lecturaAltaBiblio1 = null;
  let lecturaVaciaBiblio1 = null;
  let lecturaPicosBiblio2 = null;

  for (let tsMs = inicio24hMs; tsMs <= finMinutoMs; tsMs += pasoMs) {
    const fecha = new Date(tsMs);
    const fechaIso = fecha.toISOString();
    const hora = fecha.getHours();
    const minuto = fecha.getMinutes();
    const seg = tsMs / 1000;
    const ondaLenta = Math.sin(seg / 1800);
    const ondaRapida = Math.cos(seg / 420);

    // --- Nodo 1: CID - Sala principal ---
    let prom1;
    let mov1;
    let picos1;

    if (hora === 14 && minuto >= 20 && minuto <= 29) {
      prom1 = redondear2(76.5 + ondaRapida * 2.5);
      mov1 = true;
      picos1 = 6;
    } else if (hora === 3 && minuto >= 10 && minuto <= 19) {
      prom1 = redondear2(72.6 + ondaRapida * 2.0);
      mov1 = false;
      picos1 = 3;
    } else if (hora >= 22 || hora < 7) {
      prom1 = redondear2(Math.min(100, Math.max(0, 15.5 + ondaLenta * 3.0 + ondaRapida * 1.8)));
      mov1 = false;
      picos1 = 0;
    } else if (hora >= 7 && hora <= 10) {
      prom1 = redondear2(Math.min(100, Math.max(0, 32.0 + ondaLenta * 6.5 + ondaRapida * 4.0)));
      mov1 = ondaRapida > -0.45;
      picos1 = prom1 >= 35 ? 1 : 0;
    } else if (hora >= 11 && hora <= 17) {
      prom1 = redondear2(Math.min(100, Math.max(0, 48.0 + ondaLenta * 9.5 + ondaRapida * 5.5)));
      mov1 = true;
      picos1 = prom1 >= 55 ? 3 : prom1 >= 42 ? 2 : 1;
    } else {
      prom1 = redondear2(Math.min(100, Math.max(0, 33.0 + ondaLenta * 6.0 + ondaRapida * 3.5)));
      mov1 = ondaLenta > -0.2;
      picos1 = prom1 >= 35 ? 1 : 0;
    }

    const max1 = Math.min(100, Math.max(Math.ceil(prom1), Math.round(prom1 + 7 + Math.abs(ondaRapida) * 10)));
    const l1 = {
      id: nextLecturaId++,
      dispositivo_id: 1,
      ruido_promedio: prom1,
      ruido_maximo: max1,
      picos_ruido: picos1,
      movimiento: mov1,
      fecha_hora: fechaIso,
    };
    lecturas.push(l1);

    if (mov1 && (!lecturaAltaBiblio1 || l1.ruido_promedio > lecturaAltaBiblio1.ruido_promedio)) {
      lecturaAltaBiblio1 = l1;
    }
    if (!mov1 && (!lecturaVaciaBiblio1 || l1.ruido_promedio > lecturaVaciaBiblio1.ruido_promedio)) {
      lecturaVaciaBiblio1 = l1;
    }

    // --- Nodo 2: Biblioteca - Área de cubículos ---
    const ondaLenta2 = Math.sin(seg / 1500 + 0.9);
    const ondaRapida2 = Math.cos(seg / 360 + 1.4);
    let prom2;
    let mov2;
    let picos2;

    if (hora === 16 && minuto >= 30 && minuto <= 39) {
      prom2 = redondear2(61.5 + ondaRapida2 * 2.5);
      mov2 = true;
      picos2 = 7;
    } else if (hora >= 22 || hora < 7) {
      prom2 = redondear2(Math.min(100, Math.max(0, 18.0 + ondaLenta2 * 3.5 + ondaRapida2 * 2.0)));
      mov2 = false;
      picos2 = 0;
    } else if (hora >= 7 && hora <= 10) {
      prom2 = redondear2(Math.min(100, Math.max(0, 38.0 + ondaLenta2 * 7.5 + ondaRapida2 * 4.5)));
      mov2 = ondaRapida2 > -0.5;
      picos2 = prom2 >= 42 ? 2 : 1;
    } else if (hora >= 11 && hora <= 17) {
      prom2 = redondear2(Math.min(100, Math.max(0, 56.0 + ondaLenta2 * 10.5 + ondaRapida2 * 6.0)));
      mov2 = true;
      picos2 = prom2 >= 62 ? 4 : prom2 >= 50 ? 2 : 1;
    } else {
      prom2 = redondear2(Math.min(100, Math.max(0, 41.0 + ondaLenta2 * 7.0 + ondaRapida2 * 4.0)));
      mov2 = ondaLenta2 > -0.3;
      picos2 = prom2 >= 45 ? 2 : 1;
    }

    const max2 = Math.min(100, Math.max(Math.ceil(prom2), Math.round(prom2 + 8 + Math.abs(ondaRapida2) * 11)));
    const l2 = {
      id: nextLecturaId++,
      dispositivo_id: 2,
      ruido_promedio: prom2,
      ruido_maximo: max2,
      picos_ruido: picos2,
      movimiento: mov2,
      fecha_hora: fechaIso,
    };
    lecturas.push(l2);

    if (!lecturaPicosBiblio2 || l2.picos_ruido > lecturaPicosBiblio2.picos_ruido) {
      lecturaPicosBiblio2 = l2;
    }
  }

  // 3 alertas de ejemplo cubriendo los tres tipos permitidos en schema.sql
  const alertas = [
    {
      id: 1,
      dispositivo_id: 1,
      lectura_id: lecturaAltaBiblio1 ? lecturaAltaBiblio1.id : null,
      tipo: 'RUIDO_ALTO_OCUPADO',
      mensaje: `Nivel de ruido elevado (${lecturaAltaBiblio1 ? lecturaAltaBiblio1.ruido_maximo : 85}/100) detectado en CID - Sala principal con ocupación activa.`,
      atendida: false,
      creada_en: lecturaAltaBiblio1 ? lecturaAltaBiblio1.fecha_hora : new Date(ahoraMs - 3 * 3600 * 1000).toISOString(),
    },
    {
      id: 2,
      dispositivo_id: 1,
      lectura_id: lecturaVaciaBiblio1 ? lecturaVaciaBiblio1.id : null,
      tipo: 'RUIDO_EXTERNO_VACIO',
      mensaje: `Ruido externo inusual (${lecturaVaciaBiblio1 ? lecturaVaciaBiblio1.ruido_maximo : 82}/100) registrado en sala sin movimiento detectado por el sensor PIR.`,
      atendida: true,
      creada_en: lecturaVaciaBiblio1 ? lecturaVaciaBiblio1.fecha_hora : new Date(ahoraMs - 10 * 3600 * 1000).toISOString(),
    },
    {
      id: 3,
      dispositivo_id: 2,
      lectura_id: lecturaPicosBiblio2 ? lecturaPicosBiblio2.id : null,
      tipo: 'PICOS_FRECUENTES',
      mensaje: `Se detectaron ${lecturaPicosBiblio2 ? lecturaPicosBiblio2.picos_ruido : 7} picos súbitos de sonido en Biblioteca - Área de cubículos.`,
      atendida: false,
      creada_en: lecturaPicosBiblio2 ? lecturaPicosBiblio2.fecha_hora : new Date(ahoraMs - 2 * 3600 * 1000).toISOString(),
    },
  ];

  return {
    dispositivos: dispositivos.filter(d => d.id === 1),
    lecturas: process.env.MOCK_SEED_DATA === 'false' ? [] : lecturas.filter(l => l.dispositivo_id === 1),
    alertas: process.env.MOCK_SEED_DATA === 'false' ? [] : alertas.filter(a => a.dispositivo_id === 1),
    nextDispositivoId: 3,
    nextLecturaId,
    nextAlertaId: 4,
  };
}

const state = crearEstadoInicial();

function buscarDispositivo(id) {
  return state.dispositivos.find((d) => d.id === Number(id)) || null;
}

async function obtenerDispositivos() {
  return [...state.dispositivos]
    .sort((a, b) => a.id - b.id)
    .map((d) => ({ ...d }));
}

async function obtenerDispositivoPorId(id) {
  const d = buscarDispositivo(id);
  return d ? { ...d } : null;
}

async function obtenerDispositivoPorCodigo(codigoNodo) {
  const d = state.dispositivos.find((item) => item.codigo_nodo === codigoNodo);
  return d ? { ...d } : null;
}

async function crearDispositivo(datos) {
  const existe = state.dispositivos.some((d) => d.codigo_nodo === datos.codigo_nodo);
  if (existe) {
    const err = new Error(`Ya existe un dispositivo con codigo_nodo "${datos.codigo_nodo}"`);
    err.code = '23505';
    throw err;
  }

  const ahoraIso = new Date().toISOString();
  const nuevo = {
    id: state.nextDispositivoId++,
    codigo_nodo: datos.codigo_nodo,
    nombre_ubicacion: datos.nombre_ubicacion,
    descripcion: datos.descripcion !== undefined ? datos.descripcion : null,
    umbral_ruido_medio: datos.umbral_ruido_medio !== undefined ? datos.umbral_ruido_medio : 40,
    umbral_ruido_alto: datos.umbral_ruido_alto !== undefined ? datos.umbral_ruido_alto : 70,
    intervalo_envio_seg: datos.intervalo_envio_seg !== undefined ? datos.intervalo_envio_seg : 60,
    ventana_muestreo_ms: datos.ventana_muestreo_ms !== undefined ? datos.ventana_muestreo_ms : 50,
    pico_silencio_base: datos.pico_silencio_base !== undefined ? datos.pico_silencio_base : 80,
    pico_ruido_fuerte: datos.pico_ruido_fuerte !== undefined ? datos.pico_ruido_fuerte : 1800,
    activo: datos.activo !== undefined ? Boolean(datos.activo) : true,
    creado_en: ahoraIso,
    actualizado_en: ahoraIso,
  };

  state.dispositivos.push(nuevo);
  return { ...nuevo };
}

async function actualizarDispositivo(id, datos) {
  const dispositivo = buscarDispositivo(id);
  if (!dispositivo) return null;

  dispositivo.nombre_ubicacion = datos.nombre_ubicacion;
  dispositivo.descripcion = datos.descripcion;
  dispositivo.activo = Boolean(datos.activo);
  dispositivo.umbral_ruido_medio = datos.umbral_ruido_medio;
  dispositivo.umbral_ruido_alto = datos.umbral_ruido_alto;
  dispositivo.intervalo_envio_seg = datos.intervalo_envio_seg;
  dispositivo.ventana_muestreo_ms = datos.ventana_muestreo_ms;
  dispositivo.pico_silencio_base = datos.pico_silencio_base;
  dispositivo.pico_ruido_fuerte = datos.pico_ruido_fuerte;
  dispositivo.actualizado_en = new Date().toISOString();

  return { ...dispositivo };
}

async function insertarLectura(datos) {
  const nueva = {
    id: state.nextLecturaId++,
    dispositivo_id: Number(datos.dispositivo_id),
    ruido_promedio: redondear2(Number(datos.ruido_promedio)),
    ruido_maximo: Math.round(Number(datos.ruido_maximo)),
    picos_ruido: datos.picos_ruido !== undefined ? Math.round(Number(datos.picos_ruido)) : 0,
    movimiento: Boolean(datos.movimiento),
    fecha_hora: datos.fecha_hora ? new Date(datos.fecha_hora).toISOString() : new Date().toISOString(),
  };

  state.lecturas.push(nueva);
  return { ...nueva };
}

async function obtenerLecturas({ dispositivo_id = null, limite = 50 } = {}) {
  const filtradas = state.lecturas
    .filter((l) => dispositivo_id === null || l.dispositivo_id === Number(dispositivo_id))
    .sort(compararLecturasDesc)
    .slice(0, limite);

  return filtradas.map((l) => {
    const d = buscarDispositivo(l.dispositivo_id);
    return {
      ...l,
      codigo_nodo: d ? d.codigo_nodo : null,
      nombre_ubicacion: d ? d.nombre_ubicacion : null,
    };
  });
}

async function obtenerEstadoActual() {
  const activos = state.dispositivos
    .filter((d) => d.activo)
    .sort((a, b) => a.id - b.id);

  return activos.map((d) => {
    const lecturasNodo = state.lecturas
      .filter((l) => l.dispositivo_id === d.id)
      .sort(compararLecturasAsc);

    const ultima = lecturasNodo.length > 0 ? lecturasNodo[lecturasNodo.length - 1] : null;
    const anterior = lecturasNodo.length > 1 ? lecturasNodo[lecturasNodo.length - 2] : null;

    const ruidoPromedio = ultima ? ultima.ruido_promedio : null;
    const ruidoAnterior = anterior ? anterior.ruido_promedio : null;
    const deltaRuido =
      ruidoPromedio !== null && ruidoAnterior !== null
        ? redondear2(ruidoPromedio - ruidoAnterior)
        : null;

    let tendencia = 'ESTABLE';
    if (deltaRuido !== null) {
      if (deltaRuido > 2) tendencia = 'SUBIENDO';
      else if (deltaRuido < -2) tendencia = 'BAJANDO';
    }

    let nivelRuido = 'SIN_DATOS';
    if (ruidoPromedio !== null) {
      if (ruidoPromedio >= d.umbral_ruido_alto) nivelRuido = 'ALTO';
      else if (ruidoPromedio >= d.umbral_ruido_medio) nivelRuido = 'MEDIO';
      else nivelRuido = 'BAJO';
    }

    const enAlertaRuido = ruidoPromedio !== null && ruidoPromedio >= d.umbral_ruido_alto;

    const alertasPendientes = state.alertas.filter(
      (a) => a.dispositivo_id === d.id && !a.atendida
    ).length;

    return {
      dispositivo_id: d.id,
      codigo_nodo: d.codigo_nodo,
      nombre_ubicacion: d.nombre_ubicacion,
      descripcion: d.descripcion,
      activo: d.activo,
      lectura_id: ultima ? ultima.id : null,
      ruido_promedio: ruidoPromedio,
      ruido_maximo: ultima ? ultima.ruido_maximo : null,
      picos_ruido: ultima ? ultima.picos_ruido : null,
      movimiento: ultima ? ultima.movimiento : null,
      fecha_hora: ultima ? ultima.fecha_hora : null,
      ruido_anterior: ruidoAnterior,
      delta_ruido: deltaRuido,
      tendencia,
      nivel_ruido: nivelRuido,
      en_alerta_ruido: enAlertaRuido,
      umbral_ruido_medio: d.umbral_ruido_medio,
      umbral_ruido_alto: d.umbral_ruido_alto,
      intervalo_envio_seg: d.intervalo_envio_seg,
      ventana_muestreo_ms: d.ventana_muestreo_ms,
      pico_silencio_base: d.pico_silencio_base,
      pico_ruido_fuerte: d.pico_ruido_fuerte,
      actualizado_en: d.actualizado_en,
      alertas_pendientes: alertasPendientes,
    };
  });
}

async function obtenerEstadisticasHorarias({ dispositivo_id = null, horas = 24 } = {}) {
  const ahoraTruncado = new Date(truncarHoraUTC(new Date().toISOString())).getTime();
  const limiteInferiorMs = ahoraTruncado - horas * 60 * 60 * 1000;

  const grupos = new Map();

  for (const l of state.lecturas) {
    if (dispositivo_id !== null && l.dispositivo_id !== Number(dispositivo_id)) continue;

    const horaIso = truncarHoraUTC(l.fecha_hora);
    if (new Date(horaIso).getTime() < limiteInferiorMs) continue;

    const d = buscarDispositivo(l.dispositivo_id);
    if (!d) continue;

    const clave = `${l.dispositivo_id}|${horaIso}`;
    if (!grupos.has(clave)) {
      grupos.set(clave, {
        dispositivo_id: d.id,
        codigo_nodo: d.codigo_nodo,
        nombre_ubicacion: d.nombre_ubicacion,
        hora: horaIso,
        total_lecturas: 0,
        suma_ruido: 0,
        ruido_maximo: 0,
        total_picos: 0,
        lecturas_ocupadas: 0,
      });
    }

    const g = grupos.get(clave);
    g.total_lecturas += 1;
    g.suma_ruido += l.ruido_promedio;
    if (l.ruido_maximo > g.ruido_maximo) g.ruido_maximo = l.ruido_maximo;
    g.total_picos += l.picos_ruido;
    if (l.movimiento) g.lecturas_ocupadas += 1;
  }

  return Array.from(grupos.values())
    .map((g) => ({
      dispositivo_id: g.dispositivo_id,
      codigo_nodo: g.codigo_nodo,
      nombre_ubicacion: g.nombre_ubicacion,
      hora: g.hora,
      total_lecturas: g.total_lecturas,
      ruido_promedio: redondear2(g.suma_ruido / g.total_lecturas),
      ruido_maximo: g.ruido_maximo,
      total_picos: g.total_picos,
      porcentaje_ocupacion: redondear2((g.lecturas_ocupadas * 100) / g.total_lecturas),
    }))
    .sort((a, b) => {
      const diff = new Date(a.hora).getTime() - new Date(b.hora).getTime();
      return diff !== 0 ? diff : a.dispositivo_id - b.dispositivo_id;
    });
}

async function obtenerResumenDiario({ dispositivo_id = null, dias = 7 } = {}) {
  const hoyTruncado = new Date(truncarDiaUTC(new Date().toISOString())).getTime();
  const limiteInferiorMs = hoyTruncado - dias * 24 * 60 * 60 * 1000;

  const grupos = new Map();

  for (const l of state.lecturas) {
    if (dispositivo_id !== null && l.dispositivo_id !== Number(dispositivo_id)) continue;

    const diaIso = truncarDiaUTC(l.fecha_hora);
    if (new Date(diaIso).getTime() < limiteInferiorMs) continue;

    const d = buscarDispositivo(l.dispositivo_id);
    if (!d) continue;

    const clave = `${l.dispositivo_id}|${diaIso}`;
    if (!grupos.has(clave)) {
      grupos.set(clave, {
        dispositivo_id: d.id,
        codigo_nodo: d.codigo_nodo,
        nombre_ubicacion: d.nombre_ubicacion,
        dia: diaIso,
        total_lecturas: 0,
        suma_ruido: 0,
        ruido_maximo: 0,
        total_picos: 0,
        lecturas_ocupadas: 0,
      });
    }

    const g = grupos.get(clave);
    g.total_lecturas += 1;
    g.suma_ruido += l.ruido_promedio;
    if (l.ruido_maximo > g.ruido_maximo) g.ruido_maximo = l.ruido_maximo;
    g.total_picos += l.picos_ruido;
    if (l.movimiento) g.lecturas_ocupadas += 1;
  }

  return Array.from(grupos.values())
    .map((g) => ({
      dispositivo_id: g.dispositivo_id,
      codigo_nodo: g.codigo_nodo,
      nombre_ubicacion: g.nombre_ubicacion,
      dia: g.dia,
      total_lecturas: g.total_lecturas,
      ruido_promedio: redondear2(g.suma_ruido / g.total_lecturas),
      ruido_maximo: g.ruido_maximo,
      total_picos: g.total_picos,
      porcentaje_ocupacion: redondear2((g.lecturas_ocupadas * 100) / g.total_lecturas),
    }))
    .sort((a, b) => {
      const diff = new Date(a.dia).getTime() - new Date(b.dia).getTime();
      return diff !== 0 ? diff : a.dispositivo_id - b.dispositivo_id;
    });
}

async function insertarAlerta(datos) {
  const nueva = {
    id: state.nextAlertaId++,
    dispositivo_id: Number(datos.dispositivo_id),
    lectura_id: datos.lectura_id !== undefined && datos.lectura_id !== null ? Number(datos.lectura_id) : null,
    tipo: datos.tipo,
    mensaje: datos.mensaje,
    atendida: Boolean(datos.atendida),
    creada_en: datos.creada_en ? new Date(datos.creada_en).toISOString() : new Date().toISOString(),
  };

  state.alertas.push(nueva);
  return { ...nueva };
}

async function obtenerAlertas({ solo_pendientes = false, dispositivo_id = null, limite = 100 } = {}) {
  return state.alertas
    .filter((a) => (!solo_pendientes || !a.atendida))
    .filter((a) => dispositivo_id === null || a.dispositivo_id === Number(dispositivo_id))
    .sort((a, b) => {
      const diff = new Date(b.creada_en).getTime() - new Date(a.creada_en).getTime();
      return diff !== 0 ? diff : b.id - a.id;
    })
    .slice(0, limite)
    .map((a) => {
      const d = buscarDispositivo(a.dispositivo_id);
      return {
        ...a,
        codigo_nodo: d ? d.codigo_nodo : null,
        nombre_ubicacion: d ? d.nombre_ubicacion : null,
      };
    });
}

async function atenderAlerta(id) {
  const alerta = state.alertas.find((a) => a.id === Number(id));
  if (!alerta) return null;

  alerta.atendida = true;
  const d = buscarDispositivo(alerta.dispositivo_id);
  return {
    ...alerta,
    codigo_nodo: d ? d.codigo_nodo : null,
    nombre_ubicacion: d ? d.nombre_ubicacion : null,
  };
}


const eventosCID=[];
let siguienteEvento=1;
async function listarEventos(publicos=false){return eventosCID.filter(e=>!publicos||(e.estado==='publicado'&&Date.parse(e.fin)>Date.now())).sort((a,b)=>Date.parse(a.inicio)-Date.parse(b.inicio)||a.id-b.id).map(e=>({...e}));}
async function crearEvento(e){const nuevo={...e,id:siguienteEvento++};eventosCID.push(nuevo);return {...nuevo};}
async function actualizarEvento(id,e){const i=eventosCID.findIndex(x=>x.id===id);if(i<0)return null;eventosCID[i]={...e,id};return {...eventosCID[i]};}
async function cancelarEvento(id){const e=eventosCID.find(x=>x.id===id);if(!e)return null;e.estado='cancelado';return {...e};}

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
