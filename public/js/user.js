(function () {
  'use strict';

  const INTERVALO_ACTUALIZACION_MS = 10000;

  const estadoApp = {
    zonas: [],
    zonaSeleccionadaId: null,
    grafica: null,
    puntosGrafica: [],
    sincronizando: false,
    solicitudGraficaSeq: 0,
  };

  // Referencias al DOM
  const el = {
    liveBadge: document.getElementById('live-badge'),
    liveText: document.getElementById('live-text'),
    serverDate: document.getElementById('server-date'),
    lastUpdated: document.getElementById('last-updated'),
    connectionBanner: document.getElementById('connection-banner'),
    connectionBannerText: document.getElementById('connection-banner-text'),
    summaryQuiet: document.getElementById('summary-quiet'),
    summaryAvailable: document.getElementById('summary-available'),
    summaryTotal: document.getElementById('summary-total'),
    zonesGrid: document.getElementById('zones-grid'),
    zonesEmpty: document.getElementById('zones-empty'),
    zoneTabs: document.getElementById('zone-tabs'),
    chartSubtitle: document.getElementById('chart-zone-subtitle'),
    chartSelectedBadge: document.getElementById('chart-selected-badge'),
    chartWrapper: document.getElementById('chart-wrapper'),
    chartCanvas: document.getElementById('trend-chart'),
    chartEmpty: document.getElementById('chart-empty'),
    chartEmptyText: document.getElementById('chart-empty-text'),
  };

  function escaparHtml(texto) {
    return String(texto ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function capitalizarPrimeraLetra(texto) {
    if (!texto) return '';
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }

  function formatearFechaLarga(fechaIso) {
    const fecha = fechaIso ? new Date(fechaIso) : new Date();
    if (Number.isNaN(fecha.getTime())) return 'Fecha no disponible';
    const texto = new Intl.DateTimeFormat('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(fecha);
    return capitalizarPrimeraLetra(texto);
  }

  function formatearHoraCorta(fechaIso) {
    if (!fechaIso) return null;
    const fecha = new Date(fechaIso);
    if (Number.isNaN(fecha.getTime())) return null;
    return new Intl.DateTimeFormat('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(fecha);
  }

  function formatearPorcentaje(valor) {
    if (typeof valor !== 'number' || !Number.isFinite(valor)) return null;
    const redondeado = Math.round(valor * 10) / 10;
    return Number.isInteger(redondeado) ? String(redondeado) : redondeado.toFixed(1);
  }

  // Filtra cualquier referencia interna o técnica para mantener lenguaje 100% ciudadano
  function obtenerDescripcionAmigable(descripcion) {
    if (!descripcion || typeof descripcion !== 'string') {
      return 'Espacio universitario monitoreado en tiempo real.';
    }
    const patronTecnico = /\b(ESP32|KY-037|HC-SR501|PIR|GPIO|ADC|PostgreSQL|API|JSON|dB|ms|nodo)\b/i;
    if (!patronTecnico.test(descripcion)) {
      return descripcion.trim();
    }
    const sinDetalleHardware = descripcion
      .replace(/\s+con\s+sensor.*$/i, '')
      .replace(/\.+$/, '')
      .trim();

    if (sinDetalleHardware.length >= 12 && !patronTecnico.test(sinDetalleHardware)) {
      return `${sinDetalleHardware}.`;
    }
    return 'Espacio universitario disponible para lectura, estudio y concentración.';
  }

  function claseEstadoRuido(estadoRuido) {
    switch (estadoRuido) {
      case 'Silencioso':
        return 'silencioso';
      case 'Moderado':
        return 'moderado';
      case 'Ruidoso':
        return 'ruidoso';
      default:
        return 'sin-datos';
    }
  }

  function textoAmbienteBarra(estadoRuido) {
    switch (estadoRuido) {
      case 'Silencioso':
        return 'Ambiente tranquilo, ideal para estudiar';
      case 'Moderado':
        return 'Ambiente moderado con actividad ligera';
      case 'Ruidoso':
        return 'Ambiente ruidoso en este momento';
      default:
        return 'Sin registros recientes';
    }
  }

  function clasificarNivelPorcentaje(valor) {
    if (typeof valor !== 'number' || !Number.isFinite(valor)) return 'Sin datos';
    if (valor >= 70) return 'Ruidoso';
    if (valor >= 40) return 'Moderado';
    return 'Silencioso';
  }

  function colorPuntoPorNivel(valor) {
    if (typeof valor !== 'number' || !Number.isFinite(valor)) return '#94a3b8';
    if (valor >= 70) return '#dc2626';
    if (valor >= 40) return '#d97706';
    return '#16a34a';
  }

  function construirInfoTendencia(tendencia, deltaRuido, sinDatos) {
    if (sinDatos) {
      return {
        clase: 'estable',
        flecha: '→',
        texto: 'Sin registros previos',
      };
    }

    const tieneDelta = typeof deltaRuido === 'number' && Number.isFinite(deltaRuido);
    const magnitud = tieneDelta ? formatearPorcentaje(Math.abs(deltaRuido)) : null;

    if (tendencia === 'SUBIENDO') {
      return {
        clase: 'subiendo',
        flecha: '↑',
        texto: magnitud ? `Subió +${magnitud}%` : 'Subió recientemente',
      };
    }

    if (tendencia === 'BAJANDO') {
      return {
        clase: 'bajando',
        flecha: '↓',
        texto: magnitud ? `Bajó -${magnitud}%` : 'Bajó recientemente',
      };
    }

    return {
      clase: 'estable',
      flecha: '→',
      texto: 'Sin cambios relevantes',
    };
  }

  function iconoOcupacionSvg(enUso) {
    if (enUso) {
      return (
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>' +
        '<circle cx="12" cy="7" r="4"></circle>' +
        '</svg>'
      );
    }
    return (
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="9"></circle>' +
      '<path d="M9 12l2 2 4-4"></path>' +
      '</svg>'
    );
  }

  function actualizarEstadoConexion(conectado) {
    if (conectado) {
      el.liveBadge.classList.remove('live-badge--offline');
      el.liveBadge.classList.add('live-badge--online');
      el.liveText.textContent = 'En vivo';
      el.connectionBanner.hidden = true;
    } else {
      el.liveBadge.classList.remove('live-badge--online');
      el.liveBadge.classList.add('live-badge--offline');
      el.liveText.textContent = 'Reconectando…';
      el.connectionBanner.hidden = false;
    }
  }

  function renderizarResumen(zonas) {
    const total = zonas.length;
    const tranquilas = zonas.filter((z) => z.estado_ruido === 'Silencioso').length;
    const disponibles = zonas.filter((z) => z.ocupacion === 'Disponible').length;

    el.summaryQuiet.textContent = total > 0 ? `${tranquilas} de ${total}` : '0';
    el.summaryAvailable.textContent = total > 0 ? `${disponibles} de ${total}` : '0';
    el.summaryTotal.textContent = total === 1 ? '1 área' : `${total} áreas`;
  }

  function renderizarPestanasZonas(zonas) {
    if (!zonas.length) {
      el.zoneTabs.innerHTML = '';
      return;
    }

    el.zoneTabs.innerHTML = zonas
      .map((zona) => {
        const activa = zona.id === estadoApp.zonaSeleccionadaId;
        return (
          `<button type="button" role="tab" class="zone-tab ${activa ? 'zone-tab--active' : ''}" ` +
          `data-zone-id="${zona.id}" aria-selected="${activa ? 'true' : 'false'}">` +
          `${escaparHtml(zona.zona)}` +
          '</button>'
        );
      })
      .join('');
  }

  function renderizarTarjetasZonas(zonas) {
    if (!zonas.length) {
      el.zonesGrid.innerHTML = '';
      el.zonesEmpty.hidden = false;
      return;
    }

    el.zonesEmpty.hidden = true;

    el.zonesGrid.innerHTML = zonas
      .map((zona) => {
        const seleccionada = zona.id === estadoApp.zonaSeleccionadaId;
        const estadoClase = claseEstadoRuido(zona.estado_ruido);
        const sinDatos = zona.estado_ruido === 'Sin datos' || zona.nivel_porcentaje === null;
        const nivelNum = sinDatos
          ? 0
          : Math.min(100, Math.max(0, Number(zona.nivel_porcentaje)));
        const nivelTexto = sinDatos ? 'Sin datos' : `${formatearPorcentaje(nivelNum)}%`;
        const enUso = zona.ocupacion === 'En uso';
        const tendenciaInfo = construirInfoTendencia(zona.tendencia, zona.delta_ruido, sinDatos);
        const horaLectura = formatearHoraCorta(zona.ultima_actualizacion);
        const descripcion = obtenerDescripcionAmigable(zona.descripcion);

        return `
          <article
            class="zone-card ${seleccionada ? 'zone-card--selected' : ''}"
            data-zone-id="${zona.id}"
            role="button"
            tabindex="0"
            aria-pressed="${seleccionada ? 'true' : 'false'}"
          >
            <div class="zone-card-top">
              <div class="zone-heading-wrap">
                <h3 class="zone-name">${escaparHtml(zona.zona)}</h3>
                <p class="zone-desc">${escaparHtml(descripcion)}</p>
              </div>
              <span class="status-pill status-pill--${estadoClase}">
                <span class="status-pill-dot" aria-hidden="true"></span>
                ${escaparHtml(zona.estado_ruido)}
              </span>
            </div>

            <div class="meter-block">
              <div class="meter-header">
                <span class="meter-label">${escaparHtml(textoAmbienteBarra(zona.estado_ruido))}</span>
                <span class="meter-value">${escaparHtml(nivelTexto)}</span>
              </div>
              <div
                class="meter-track"
                role="progressbar"
                aria-label="Nivel de ruido ambiental en ${escaparHtml(zona.zona)}"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow="${Math.round(nivelNum)}"
              >
                <div class="meter-fill meter-fill--${estadoClase}" style="width: ${nivelNum}%"></div>
              </div>
              <div class="meter-scale" aria-hidden="true">
                <span>Silencioso</span>
                <span>Moderado</span>
                <span>Ruidoso</span>
              </div>
            </div>

            <div class="zone-indicators">
              <span class="occupancy-chip ${enUso ? 'occupancy-chip--en-uso' : 'occupancy-chip--disponible'}">
                ${iconoOcupacionSvg(enUso)}
                ${escaparHtml(zona.ocupacion)}
              </span>
              <span class="trend-chip trend-chip--${tendenciaInfo.clase}">
                <span class="trend-arrow" aria-hidden="true">${tendenciaInfo.flecha}</span>
                ${escaparHtml(tendenciaInfo.texto)}
              </span>
            </div>

            <div class="zone-card-footer">
              <span>${horaLectura ? `Último registro: ${horaLectura}` : 'Esperando primer registro'}</span>
              ${seleccionada ? '<span class="selected-indicator">● En gráfica</span>' : '<span>Ver evolución</span>'}
            </div>
          </article>
        `;
      })
      .join('');
  }

  function actualizarCabeceraGrafica() {
    const zona = estadoApp.zonas.find((z) => z.id === estadoApp.zonaSeleccionadaId);
    if (!zona) {
      el.chartSubtitle.textContent = 'Selecciona una zona para explorar cómo ha cambiado el ambiente.';
      el.chartSelectedBadge.hidden = true;
      return;
    }

    el.chartSubtitle.textContent = `${zona.zona} · Comportamiento por hora en las últimas 12 horas`;
    el.chartSelectedBadge.className = `status-pill status-pill--${claseEstadoRuido(zona.estado_ruido)}`;
    el.chartSelectedBadge.innerHTML =
      `<span class="status-pill-dot" aria-hidden="true"></span>${escaparHtml(zona.estado_ruido)}`;
    el.chartSelectedBadge.hidden = false;
  }

  function mostrarGraficaVacia(mensaje) {
    el.chartWrapper.hidden = true;
    el.chartEmptyText.textContent = mensaje;
    el.chartEmpty.hidden = false;
  }

  function renderizarGrafica(puntos) {
    estadoApp.puntosGrafica = Array.isArray(puntos) ? puntos : [];

    if (!estadoApp.puntosGrafica.length) {
      mostrarGraficaVacia('Aún no hay suficientes registros recientes para mostrar la evolución de esta zona.');
      return;
    }

    if (typeof window.Chart === 'undefined') {
      mostrarGraficaVacia('No se pudo cargar el componente visual de la gráfica. Los indicadores actuales siguen activos.');
      return;
    }

    el.chartEmpty.hidden = true;
    el.chartWrapper.hidden = false;

    const etiquetas = estadoApp.puntosGrafica.map((p) => formatearHoraCorta(p.hora) || '--:--');
    const valores = estadoApp.puntosGrafica.map((p) =>
      typeof p.nivel_porcentaje === 'number' ? p.nivel_porcentaje : null
    );
    const coloresPuntos = valores.map((v) => colorPuntoPorNivel(v));

    if (estadoApp.grafica) {
      estadoApp.grafica.data.labels = etiquetas;
      estadoApp.grafica.data.datasets[0].data = valores;
      estadoApp.grafica.data.datasets[0].pointBackgroundColor = coloresPuntos;
      estadoApp.grafica.data.datasets[0].pointBorderColor = '#ffffff';
      estadoApp.grafica.update('none');
      return;
    }

    const ctx = el.chartCanvas.getContext('2d');
    const gradiente = ctx.createLinearGradient(0, 0, 0, 320);
    gradiente.addColorStop(0, 'rgba(37, 99, 235, 0.22)');
    gradiente.addColorStop(1, 'rgba(37, 99, 235, 0.01)');

    estadoApp.grafica = new window.Chart(ctx, {
      type: 'line',
      data: {
        labels: etiquetas,
        datasets: [
          {
            label: 'Nivel de ruido ambiental',
            data: valores,
            borderColor: '#2563eb',
            backgroundColor: gradiente,
            borderWidth: 2.5,
            fill: true,
            tension: 0.35,
            pointRadius: 4.5,
            pointHoverRadius: 6.5,
            pointBackgroundColor: coloresPuntos,
            pointBorderColor: '#ffffff',
            pointBorderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false,
        },
        plugins: {
          legend: {
            display: false,
          },
          tooltip: {
            backgroundColor: '#0f172a',
            titleColor: '#f8fafc',
            bodyColor: '#e2e8f0',
            padding: 12,
            cornerRadius: 10,
            displayColors: false,
            callbacks: {
              title(items) {
                if (!items.length) return '';
                return `Hora: ${items[0].label}`;
              },
              label(context) {
                const idx = context.dataIndex;
                const punto = estadoApp.puntosGrafica[idx];
                if (!punto || punto.nivel_porcentaje === null) {
                  return 'Sin registros en esta hora';
                }

                const nivel = formatearPorcentaje(punto.nivel_porcentaje);
                const ambiente = clasificarNivelPorcentaje(punto.nivel_porcentaje);
                const lineas = [`Ambiente: ${ambiente} (${nivel}%)`];

                if (punto.delta_ruido === null || punto.delta_ruido === undefined) {
                  lineas.push('Comparación: Inicio del periodo mostrado');
                } else if (punto.tendencia === 'SUBIENDO') {
                  lineas.push(`Tendencia: Subió +${formatearPorcentaje(Math.abs(punto.delta_ruido))}% frente a la hora anterior`);
                } else if (punto.tendencia === 'BAJANDO') {
                  lineas.push(`Tendencia: Bajó -${formatearPorcentaje(Math.abs(punto.delta_ruido))}% frente a la hora anterior`);
                } else {
                  lineas.push('Tendencia: Se mantuvo estable frente a la hora anterior');
                }

                if (typeof punto.porcentaje_ocupacion === 'number') {
                  const ocup = formatearPorcentaje(punto.porcentaje_ocupacion);
                  lineas.push(`Uso del espacio: ${ocup}% de la hora con presencia`);
                }

                return lineas;
              },
            },
          },
        },
        scales: {
          x: {
            grid: {
              display: false,
            },
            ticks: {
              color: '#64748b',
              maxRotation: 0,
              autoSkipPadding: 14,
              font: {
                size: 12,
              },
            },
          },
          y: {
            min: 0,
            max: 100,
            border: {
              display: false,
            },
            grid: {
              color: '#e2e8f0',
            },
            title: {
              display: true,
              text: 'Nivel de ruido ambiental',
              color: '#475569',
              font: {
                size: 12,
                weight: '600',
              },
            },
            ticks: {
              stepSize: 20,
              color: '#64748b',
              font: {
                size: 12,
              },
              callback(value) {
                return `${value}%`;
              },
            },
          },
        },
      },
    });
  }

  async function cargarTendenciaZona(zonaId) {
    if (!zonaId) {
      mostrarGraficaVacia('Selecciona una zona para consultar su evolución.');
      return true;
    }

    const seqActual = ++estadoApp.solicitudGraficaSeq;

    try {
      const resp = await fetch(`/api/public/tendencia/${encodeURIComponent(zonaId)}`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });

      if (!resp.ok) {
        throw new Error('Respuesta no exitosa al consultar tendencia');
      }

      const data = await resp.json();
      if (seqActual !== estadoApp.solicitudGraficaSeq) {
        return true;
      }

      const puntos = data && Array.isArray(data.puntos) ? data.puntos : [];
      renderizarGrafica(puntos);
      return true;
    } catch (_) {
      if (seqActual === estadoApp.solicitudGraficaSeq && !estadoApp.puntosGrafica.length) {
        mostrarGraficaVacia('No fue posible cargar la evolución en este momento. Reintentaremos en unos segundos.');
      }
      return false;
    }
  }

  function seleccionarZona(zonaId) {
    const idNum = Number(zonaId);
    if (!Number.isInteger(idNum) || idNum === estadoApp.zonaSeleccionadaId) {
      return;
    }

    const existe = estadoApp.zonas.some((z) => z.id === idNum);
    if (!existe) return;

    estadoApp.zonaSeleccionadaId = idNum;
    renderizarTarjetasZonas(estadoApp.zonas);
    renderizarPestanasZonas(estadoApp.zonas);
    actualizarCabeceraGrafica();
    cargarTendenciaZona(idNum);
  }

  async function sincronizarDatos() {
    if (estadoApp.sincronizando) return;
    estadoApp.sincronizando = true;

    try {
      const resp = await fetch('/api/public/status', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });

      if (!resp.ok) {
        throw new Error('Respuesta no exitosa al consultar estado actual');
      }

      const data = await resp.json();
      const zonas = data && Array.isArray(data.zonas) ? data.zonas : [];
      estadoApp.zonas = zonas;

      el.serverDate.textContent = formatearFechaLarga(data.fecha_servidor);
      const horaServidor = formatearHoraCorta(data.fecha_servidor) || formatearHoraCorta(new Date().toISOString());
      el.lastUpdated.textContent = `Actualizado a las ${horaServidor}`;

      // Mantener la zona seleccionada si sigue disponible; de lo contrario, seleccionar la primera
      const sigueActiva = zonas.some((z) => z.id === estadoApp.zonaSeleccionadaId);
      if (!sigueActiva) {
        estadoApp.zonaSeleccionadaId = zonas.length > 0 ? zonas[0].id : null;
      }

      renderizarResumen(zonas);
      renderizarTarjetasZonas(zonas);
      renderizarPestanasZonas(zonas);
      actualizarCabeceraGrafica();

      const tendenciaOk = estadoApp.zonaSeleccionadaId
        ? await cargarTendenciaZona(estadoApp.zonaSeleccionadaId)
        : true;

      actualizarEstadoConexion(tendenciaOk);
    } catch (_) {
      actualizarEstadoConexion(false);
    } finally {
      estadoApp.sincronizando = false;
    }
  }

  // Delegación de eventos en tarjetas (clic y teclado) y pestañas móviles
  el.zonesGrid.addEventListener('click', (evento) => {
    const tarjeta = evento.target.closest('.zone-card');
    if (tarjeta && tarjeta.dataset.zoneId) {
      seleccionarZona(tarjeta.dataset.zoneId);
    }
  });

  el.zonesGrid.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Enter' && evento.key !== ' ') return;
    const tarjeta = evento.target.closest('.zone-card');
    if (tarjeta && tarjeta.dataset.zoneId) {
      evento.preventDefault();
      seleccionarZona(tarjeta.dataset.zoneId);
    }
  });

  el.zoneTabs.addEventListener('click', (evento) => {
    const boton = evento.target.closest('.zone-tab');
    if (boton && boton.dataset.zoneId) {
      seleccionarZona(boton.dataset.zoneId);
    }
  });

  // Inicio inmediato y actualización automática cada 10 segundos
  sincronizarDatos();
  window.setInterval(sincronizarDatos, INTERVALO_ACTUALIZACION_MS);
})();
