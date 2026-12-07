(function () {
  'use strict';

  const STORAGE_TOKEN_KEY = 'monitor_ruido_admin_jwt';
  const STORAGE_USER_KEY = 'monitor_ruido_admin_user';
  const INTERVALO_AUTO_MS = 15000;

  class AuthExpiredError extends Error {
    constructor() {
      super('Sesión expirada');
      this.name = 'AuthExpiredError';
    }
  }

  const estado = {
    token: null,
    usuario: null,
    tabActiva: 'monitoreo',
    nodoSeleccionadoId: null,
    nodoEditandoId: null,
    configSucio: false,
    configFormInicializado: false,
    soloAlertasPendientes: true,
    dispositivos: [],
    nodosResumen: [],
    timerAuto: null,
    sincronizando: false,
    chart24h: null,
    chart7d: null,
  };

  // Referencias al DOM
  const el = {
    loginView: document.getElementById('login-view'),
    loginForm: document.getElementById('login-form'),
    loginUsuario: document.getElementById('login-usuario'),
    loginPassword: document.getElementById('login-password'),
    loginAlert: document.getElementById('login-alert'),
    loginSubmit: document.getElementById('login-submit'),

    dashboardView: document.getElementById('dashboard-view'),
    dbModeBadge: document.getElementById('db-mode-badge'),
    syncTime: document.getElementById('sync-time'),
    adminUserLabel: document.getElementById('admin-user-label'),
    globalNodeSelect: document.getElementById('global-node-select'),
    btnRefresh: document.getElementById('btn-refresh'),
    btnLogout: document.getElementById('btn-logout'),

    navTabs: Array.from(document.querySelectorAll('.nav-tab')),
    tabPanels: {
      monitoreo: document.getElementById('panel-monitoreo'),
      dispositivos: document.getElementById('panel-dispositivos'),
      alertas: document.getElementById('panel-alertas'),
      lecturas: document.getElementById('panel-lecturas'),
      cuenta: document.getElementById('panel-cuenta'),
      eventos: document.getElementById('panel-eventos'),
    },
    tabAlertsBadge: document.getElementById('tab-alerts-badge'),

    kpiTotalNodos: document.getElementById('kpi-total-nodos'),
    kpiNodosActivos: document.getElementById('kpi-nodos-activos'),
    kpiNodosAlerta: document.getElementById('kpi-nodos-alerta'),
    kpiAlertasPendientes: document.getElementById('kpi-alertas-pendientes'),
    liveNodesGrid: document.getElementById('live-nodes-grid'),

    chart24hTag: document.getElementById('chart-24h-tag'),
    chart24hWrap: document.getElementById('chart-24h-wrap'),
    chart24hCanvas: document.getElementById('chart-24h'),
    chart24hEmpty: document.getElementById('chart-24h-empty'),

    chart7dTag: document.getElementById('chart-7d-tag'),
    chart7dWrap: document.getElementById('chart-7d-wrap'),
    chart7dCanvas: document.getElementById('chart-7d'),
    chart7dEmpty: document.getElementById('chart-7d-empty'),

    simForm: document.getElementById('sim-form'),
    simDispositivo: document.getElementById('sim-dispositivo'),
    simPromedio: document.getElementById('sim-promedio'),
    simMaximo: document.getElementById('sim-maximo'),
    simPicos: document.getElementById('sim-picos'),
    simMovimiento: document.getElementById('sim-movimiento'),
    btnSimRandom: document.getElementById('btn-sim-random'),
    btnSimManual: document.getElementById('btn-sim-manual'),

    devicesList: document.getElementById('devices-list'),
    btnOpenNewDevice: document.getElementById('btn-open-new-device'),
    editorTitle: document.getElementById('editor-title'),
    editorCodeBadge: document.getElementById('editor-code-badge'),
    configDirtyBanner: document.getElementById('config-dirty-banner'),
    configErrorBox: document.getElementById('config-error-box'),
    configForm: document.getElementById('device-config-form'),
    cfgId: document.getElementById('cfg-id'),
    cfgUbicacion: document.getElementById('cfg-ubicacion'),
    cfgDescripcion: document.getElementById('cfg-descripcion'),
    cfgActivo: document.getElementById('cfg-activo'),
    cfgActivoText: document.getElementById('cfg-activo-text'),
    cfgIntervalo: document.getElementById('cfg-intervalo'),
    cfgVentana: document.getElementById('cfg-ventana'),
    cfgUmbralMedio: document.getElementById('cfg-umbral-medio'),
    cfgUmbralAlto: document.getElementById('cfg-umbral-alto'),
    cfgPicoBase: document.getElementById('cfg-pico-base'),
    cfgPicoFuerte: document.getElementById('cfg-pico-fuerte'),
    btnConfigReset: document.getElementById('btn-config-reset'),
    btnConfigSave: document.getElementById('btn-config-save'),

    filterAlertsPending: document.getElementById('filter-alerts-pending'),
    filterAlertsAll: document.getElementById('filter-alerts-all'),
    alertsTbody: document.getElementById('alerts-tbody'),
    alertsEmpty: document.getElementById('alerts-empty'),

    readingsSubtitle: document.getElementById('readings-subtitle'),
    readingsCountTag: document.getElementById('readings-count-tag'),
    readingsTbody: document.getElementById('readings-tbody'),
    readingsEmpty: document.getElementById('readings-empty'),

    newDeviceModal: document.getElementById('new-device-modal'),
    newDeviceForm: document.getElementById('new-device-form'),
    newDeviceError: document.getElementById('new-device-error'),
    btnCloseModal: document.getElementById('btn-close-modal'),
    btnCancelModal: document.getElementById('btn-cancel-modal'),
    btnCreateDevice: document.getElementById('btn-create-device'),

    toastContainer: document.getElementById('toast-container'),
  };

  // ==========================================================================
  // UTILIDADES GENERALES
  // ==========================================================================
  function escaparHtml(valor) {
    return String(valor ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatearFechaHoraExacta(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat('es-MX', {
      timeZone: 'America/Cancun',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d);
  }

  function formatearHoraCorta(iso) {
    if (!iso) return '--:--';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '--:--';
    return new Intl.DateTimeFormat('es-MX', {
      timeZone: 'America/Cancun',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  }

  function formatearDiaCorto(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat('es-ES', {
      day: '2-digit',
      month: 'short',
      timeZone: 'UTC',
    }).format(d);
  }

  function formatearNumero(val, decimales = 1) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
    const num = Number(val);
    return Number.isInteger(num) ? String(num) : num.toFixed(decimales);
  }

  function mostrarToast(mensaje, tipo = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast--${tipo}`;
    toast.textContent = mensaje;
    el.toastContainer.appendChild(toast);

    window.setTimeout(() => {
      toast.remove();
    }, 4500);
  }

  function mostrarAlertaLogin(mensaje, tipo = 'warning') {
    if (!mensaje) {
      el.loginAlert.hidden = true;
      el.loginAlert.textContent = '';
      return;
    }
    el.loginAlert.className = `inline-alert inline-alert--${tipo}`;
    el.loginAlert.textContent = mensaje;
    el.loginAlert.hidden = false;
  }

  // ==========================================================================
  // AUTENTICACIÓN Y CLIENTE HTTP PROTEGIDO
  // ==========================================================================
  function detenerPolling() {
    if (estado.timerAuto) {
      window.clearInterval(estado.timerAuto);
      estado.timerAuto = null;
    }
  }

  function iniciarPolling() {
    detenerPolling();
    estado.timerAuto = window.setInterval(() => {
      if (estado.token) {
        sincronizarTodo({ silencioso: true });
      }
    }, INTERVALO_AUTO_MS);
  }

  function cerrarSesion({ mensajeAviso = '', tipoAviso = 'warning' } = {}) {
    detenerPolling();
    estado.token = null;
    estado.usuario = null;
    estado.configSucio = false;
    estado.configFormInicializado = false;
    window.localStorage.removeItem(STORAGE_TOKEN_KEY);
    window.localStorage.removeItem(STORAGE_USER_KEY);

    el.dashboardView.hidden = true;
    el.newDeviceModal.hidden = true;
    el.loginView.hidden = false;
    el.loginPassword.value = '';
    closeEventEditor();
    ++eventRequest;
    eventEl('event-list').replaceChildren();
    document.getElementById('account-form').reset();
    document.getElementById('account-error').hidden=true;
    cambiarPestana('monitoreo');
    mostrarAlertaLogin(mensajeAviso, tipoAviso);
  }

  async function fetchAdmin(url, options = {}) {
    if (!estado.token) {
      cerrarSesion({ mensajeAviso: 'Inicia sesión para acceder al panel administrativo.' });
      throw new AuthExpiredError();
    }

    const headers = {
      Accept: 'application/json',
      Authorization: `Bearer ${estado.token}`,
      ...(options.headers || {}),
    };

    const fetchOptions = {
      method: options.method || 'GET',
      headers,
      cache: 'no-store',
    };

    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      fetchOptions.body = JSON.stringify(options.body);
    }

    const resp = await fetch(url, fetchOptions);

    if (resp.status === 401) {
      cerrarSesion({
        mensajeAviso: 'Tu sesión ha expirado o no es válida. Vuelve a iniciar sesión.',
        tipoAviso: 'warning',
      });
      throw new AuthExpiredError();
    }

    let data = null;
    try {
      data = await resp.json();
    } catch (_) {
      data = null;
    }

    if (!resp.ok) {
      const detalle =
        data && Array.isArray(data.detalles) && data.detalles.length
          ? ` ${data.detalles.join(' ')}`
          : '';
      const mensaje = (data && data.error ? data.error : `Error HTTP ${resp.status}`) + detalle;
      const err = new Error(mensaje);
      err.status = resp.status;
      err.data = data;
      throw err;
    }

    return data;
  }

  // ==========================================================================
  // RENDERIZADO: ESTADO DEL SERVIDOR Y SELECTORES DE NODO
  // ==========================================================================
  async function cargarHealth() {
    try {
      const resp = await fetch('/api/health', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!resp.ok) throw new Error('No se pudo consultar el servidor');
      const data = await resp.json();
      const esMock = data.modo_bd === 'mock';
      const demo = esMock && data.datos_ejemplo === true;
      document.querySelector('.simulator-card').hidden = !demo;
      el.dbModeBadge.textContent = demo ? 'Modo: pruebas' : esMock ? 'Almacenamiento: temporal' : 'Almacenamiento: PostgreSQL';
      el.dbModeBadge.className = `mode-badge ${demo || esMock ? 'mode-badge--mock' : 'mode-badge--pg'}`;
    } catch (_) {
      document.querySelector('.simulator-card').hidden = true;
      el.dbModeBadge.textContent = 'Modo: Sin conexión';
      el.dbModeBadge.className = 'mode-badge mode-badge--neutral';
    }
  }

  function actualizarSelectoresDeNodos(dispositivos) {
    const lista = Array.isArray(dispositivos) ? dispositivos : [];

    // Selector global del encabezado
    const existeSeleccionado = lista.some((d) => d.id === estado.nodoSeleccionadoId);
    if (!existeSeleccionado) {
      const activo = lista.find((d) => d.activo) || lista[0] || null;
      estado.nodoSeleccionadoId = activo ? activo.id : null;
    }

    el.globalNodeSelect.innerHTML = lista.length
      ? lista
          .map(
            (d) =>
              `<option value="${d.id}" ${d.id === estado.nodoSeleccionadoId ? 'selected' : ''}>` +
              `${escaparHtml(d.codigo_nodo)} — ${escaparHtml(d.nombre_ubicacion)}${d.activo ? '' : ' (Inactivo)'}` +
              '</option>'
          )
          .join('')
      : '<option value="">Sin nodos</option>';

    // Selector del simulador (conserva selección actual si sigue vigente)
    const simActual = Number(el.simDispositivo.value);
    const simTarget = lista.some((d) => d.id === simActual)
      ? simActual
      : estado.nodoSeleccionadoId;

    el.simDispositivo.innerHTML = lista.length
      ? lista
          .map(
            (d) =>
              `<option value="${d.id}" ${d.id === simTarget ? 'selected' : ''}>` +
              `${escaparHtml(d.codigo_nodo)} — ${escaparHtml(d.nombre_ubicacion)}` +
              '</option>'
          )
          .join('')
      : '<option value="">Sin nodos</option>';
  }

  // ==========================================================================
  // SECCIÓN A: TARJETAS TÉCNICAS EN VIVO (GET /api/admin/resumen)
  // ==========================================================================
  function renderizarResumen(data) {
    const global = data.resumen_global || {};
    const nodos = Array.isArray(data.nodos) ? data.nodos : [];
    estado.nodosResumen = nodos;

    el.kpiTotalNodos.textContent = global.total_nodos ?? nodos.length;
    el.kpiNodosActivos.textContent = global.nodos_activos ?? 0;
    el.kpiNodosAlerta.textContent = global.nodos_en_alerta ?? 0;
    el.kpiAlertasPendientes.textContent = global.alertas_pendientes ?? 0;

    const pendientesTotal = Number(global.alertas_pendientes || 0);
    if (pendientesTotal > 0) {
      el.tabAlertsBadge.textContent = String(pendientesTotal);
      el.tabAlertsBadge.hidden = false;
    } else {
      el.tabAlertsBadge.hidden = true;
    }

    if (!nodos.length) {
      el.liveNodesGrid.innerHTML = '<div class="empty-box">No hay nodos registrados en el sistema.</div>';
      return;
    }

    el.liveNodesGrid.innerHTML = nodos
      .map((n) => {
        const seleccionado = n.dispositivo_id === estado.nodoSeleccionadoId;
        const conexion = ({EN_LINEA:'En línea',DESACTUALIZADO:'Lectura desactualizada',DESCONECTADO:'Sin lecturas recientes',SIN_DATOS:'Sin datos',INACTIVO:'Inactivo',SIMULADO:'Datos de prueba'})[n.conexion] || 'Sin datos';
        const conexionClase = n.conexion==='EN_LINEA'?'pill--ok':n.conexion==='DESCONECTADO'?'pill--danger':n.conexion==='DESACTUALIZADO'?'pill--warn':'pill--neutral';
        const ultima = n.fecha_hora && Number.isFinite(Date.parse(n.fecha_hora)) ? new Intl.DateTimeFormat('es-MX',{timeZone:'America/Cancun',dateStyle:'short',timeStyle:'medium'}).format(new Date(n.fecha_hora)) : 'Ninguna';
        const nivelPill =
          n.nivel_ruido === 'ALTO'
            ? 'pill--danger'
            : n.nivel_ruido === 'MEDIO'
              ? 'pill--warn'
              : n.nivel_ruido === 'BAJO'
                ? 'pill--ok'
                : 'pill--neutral';

        const deltaTexto =
          n.delta_ruido === null || n.delta_ruido === undefined
            ? '—'
            : `${n.delta_ruido > 0 ? '+' : ''}${formatearNumero(n.delta_ruido, 1)}`;

        const flecha =
          n.tendencia === 'SUBIENDO' ? '↑' : n.tendencia === 'BAJANDO' ? '↓' : '→';

        const pirTexto = n.movimiento === null ? 'Sin datos' : n.movimiento ? 'Movimiento detectado' : 'Sin movimiento';
        const pirClase = n.movimiento === null ? 'pill--neutral' : n.movimiento ? 'pill--purple' : 'pill--ok';

        return `
          <article
            class="tech-node-card ${seleccionado ? 'tech-node-card--selected' : ''} ${n.activo ? '' : 'tech-node-card--inactive'}"
            data-node-id="${n.dispositivo_id}"
            tabindex="0"
            role="button"
          >
            <div class="tech-node-head">
              <div>
                <span class="tech-node-code">${escaparHtml(n.codigo_nodo)}</span>
                <h3 class="tech-node-loc">${escaparHtml(n.nombre_ubicacion)}</h3>
              </div>
              <span class="pill ${nivelPill}">${escaparHtml(n.activo ? ({ALTO:'Alto',MEDIO:'Moderado',BAJO:'Tranquilo',SIN_DATOS:'Sin datos'}[n.nivel_ruido]||'Sin datos') : 'Inactivo')}</span>
            </div>

            <div class="tech-metrics-grid">
              <div class="metric-cell">
                <span class="metric-cell-label">Promedio</span>
                <span class="metric-cell-value">${n.ruido_promedio !== null ? `${formatearNumero(n.ruido_promedio, 1)}/100` : '—'}</span>
              </div>
              <div class="metric-cell">
                <span class="metric-cell-label">Máximo</span>
                <span class="metric-cell-value">${n.ruido_maximo !== null ? `${n.ruido_maximo}/100` : '—'}</span>
              </div>
              <div class="metric-cell">
                <span class="metric-cell-label">Picos</span>
                <span class="metric-cell-value">${n.picos_ruido !== null ? n.picos_ruido : '—'}</span>
              </div>
              <div class="metric-cell">
                <span class="metric-cell-label">Variación (${flecha})</span>
                <span class="metric-cell-value">${deltaTexto}</span>
              </div>
            </div>

            <div class="tech-node-footer">
              <span class="pill ${conexionClase}">${conexion}</span>
              <span class="pill ${pirClase}">PIR: ${pirTexto}</span>
              <span class="pill ${n.alertas_pendientes > 0 ? 'pill--danger' : 'pill--neutral'}">
                Alertas pendientes: ${n.alertas_pendientes}
              </span>
              <span class="mono-tag">Envío: ${n.intervalo_envio_seg}s</span>
            </div>
            <p class="card-subtitle">Última medición recibida: ${escaparHtml(ultima)}${['DESCONECTADO','DESACTUALIZADO'].includes(n.conexion)?' · Los valores mostrados son históricos.':''}</p>
          </article>
        `;
      })
      .join('');
  }

  // ==========================================================================
  // SECCIÓN B: GRÁFICAS ESTADÍSTICAS TÉCNICAS (24H Y 7D)
  // ==========================================================================
  function obtenerEtiquetaNodoSeleccionado() {
    const d = estado.dispositivos.find((item) => item.id === estado.nodoSeleccionadoId);
    return d ? `${d.codigo_nodo} · ${d.nombre_ubicacion}` : 'Sin nodo';
  }

  function renderizarGrafica24h(datos) {
    el.chart24hTag.textContent = obtenerEtiquetaNodoSeleccionado();

    if (!Array.isArray(datos) || !datos.length || typeof window.Chart === 'undefined') {
      el.chart24hWrap.hidden = true;
      el.chart24hEmpty.hidden = false;
      return;
    }

    el.chart24hEmpty.hidden = true;
    el.chart24hWrap.hidden = false;

    const labels = datos.map((d) => formatearHoraCorta(d.hora));
    const promedios = datos.map((d) => d.ruido_promedio);
    const maximos = datos.map((d) => d.ruido_maximo);
    const ocupacion = datos.map((d) => d.porcentaje_ocupacion);

    if (estado.chart24h) {
      estado.chart24h.data.labels = labels;
      estado.chart24h.data.datasets[0].data = promedios;
      estado.chart24h.data.datasets[1].data = maximos;
      estado.chart24h.data.datasets[2].data = ocupacion;
      estado.chart24h.update('none');
      return;
    }

    const p = paletaGraficas();
    estado.chart24h = new window.Chart(el.chart24hCanvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            type: 'line',
            label: 'Ruido promedio (0–100)',
            data: promedios,
            borderColor: p.blueLine,
            pointBackgroundColor:p.blueLine,pointBorderColor:p.blueLine,
            backgroundColor: p.blue+'22',
            borderWidth: 2.3,
            tension: 0.3,
            pointRadius: 3,
            order: 1,
          },
          {
            type: 'line',
            label: 'Pico máximo (0–100)',
            data: maximos,
            borderColor:p.orangeLine,
            pointBackgroundColor:p.orangeLine,pointBorderColor:p.orangeLine,
            backgroundColor: 'transparent',
            borderDash: [5, 4],
            borderWidth: 2,
            tension: 0.25,
            pointRadius: 2.5,
            order: 0,
          },
          {
            type: 'bar',
            label: 'Lecturas con movimiento (%)',
            data: ocupacion,
            backgroundColor:p.movement+'38',
            borderColor:p.movement,
            borderWidth: 1,
            borderRadius: 4,
            order: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          colors: { enabled:false },
          legend: {
            position: 'bottom',
            labels: { boxWidth: 12, font: { size: 14 } },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 0, autoSkipPadding: 10, font: { size: 14 } },
          },
          y: {
            min: 0,
            max: 100,
            ticks: {
              stepSize: 20,
              font: { size: 14 },
              callback: (v) => String(v),
            },
          },
        },
      },
    });
    aplicarTemaGraficas();
  }

  function renderizarGrafica7d(datos) {
    el.chart7dTag.textContent = obtenerEtiquetaNodoSeleccionado();

    if (!Array.isArray(datos) || !datos.length || typeof window.Chart === 'undefined') {
      el.chart7dWrap.hidden = true;
      el.chart7dEmpty.hidden = false;
      return;
    }

    el.chart7dEmpty.hidden = true;
    el.chart7dWrap.hidden = false;

    const labels = datos.map((d) => formatearDiaCorto(d.dia));
    const promedios = datos.map((d) => d.ruido_promedio);
    const maximos = datos.map((d) => d.ruido_maximo);
    const picos = datos.map((d) => d.total_picos);

    if (estado.chart7d) {
      estado.chart7d.data.labels = labels;
      estado.chart7d.data.datasets[0].data = promedios;
      estado.chart7d.data.datasets[1].data = maximos;
      estado.chart7d.data.datasets[2].data = picos;
      estado.chart7d.update('none');
      return;
    }

    const p = paletaGraficas();
    estado.chart7d = new window.Chart(el.chart7dCanvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            type: 'bar',
            label: 'Promedio diario (0–100)',
            data: promedios,
            backgroundColor:p.blue,borderColor:p.blue,
            borderRadius: 5,
            yAxisID: 'y',
            order: 2,
          },
          {
            type: 'bar',
            label: 'Pico máximo (0–100)',
            data: maximos,
            backgroundColor:p.orange,borderColor:p.orange,
            borderRadius: 5,
            yAxisID: 'y',
            order: 1,
          },
          {
            type: 'line',
            label: 'Total de picos',
            data: picos,
            borderColor:p.picos,pointBackgroundColor:p.picos,pointBorderColor:p.picos,
            backgroundColor:p.picos,
            borderWidth: 2.3,
            tension: 0.25,
            pointRadius: 4,
            yAxisID: 'y1',
            order: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          colors: { enabled:false },
          legend: {
            position: 'bottom',
            labels: { boxWidth: 12, font: { size: 14 } },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { size: 14 } },
          },
          y: {
            type: 'linear',
            position: 'left',
            min: 0,
            max: 100,
            title: { display: true, text: 'Nivel relativo (0–100)', font: { size: 14 } },
            ticks: { callback: (v) => String(v), font: { size: 14 } },
          },
          y1: {
            type: 'linear',
            position: 'right',
            beginAtZero: true,
            grid: { drawOnChartArea: false },
            title: { display: true, text: 'Total picos', font: { size: 14 } },
            ticks: { precision: 0, font: { size: 14 } },
          },
        },
      },
    });
    aplicarTemaGraficas();
  }

  // ==========================================================================
  // SECCIÓN C: CONFIGURACIÓN REMOTA DE SENSORES Y NODOS
  // ==========================================================================
  function marcarConfigSucia(sucio) {
    estado.configSucio = sucio;
    el.configDirtyBanner.hidden = !sucio;
  }

  function poblarFormularioConfig(dispositivo) {
    if (!dispositivo) return;

    estado.nodoEditandoId = dispositivo.id;
    estado.configFormInicializado = true;
    marcarConfigSucia(false);
    el.configErrorBox.hidden = true;

    el.editorTitle.textContent = `Configuración remota — ${dispositivo.nombre_ubicacion}`;
    el.editorCodeBadge.textContent = dispositivo.codigo_nodo;

    el.cfgId.value = String(dispositivo.id);
    el.cfgUbicacion.value = dispositivo.nombre_ubicacion || '';
    el.cfgDescripcion.value = dispositivo.descripcion || '';
    el.cfgActivo.checked = Boolean(dispositivo.activo);
    el.cfgActivoText.textContent = dispositivo.activo ? 'Activo' : 'Inactivo';
    el.cfgIntervalo.value = dispositivo.intervalo_envio_seg;
    el.cfgVentana.value = dispositivo.ventana_muestreo_ms;
    el.cfgUmbralMedio.value = dispositivo.umbral_ruido_medio;
    el.cfgUmbralAlto.value = dispositivo.umbral_ruido_alto;
    el.cfgPicoBase.value = dispositivo.pico_silencio_base;
    el.cfgPicoFuerte.value = dispositivo.pico_ruido_fuerte;
  }

  function renderizarListaDispositivos(dispositivos) {
    if (!dispositivos.length) {
      el.devicesList.innerHTML = '<div class="empty-box">No hay nodos registrados.</div>';
      return;
    }

    if (!dispositivos.some((d) => d.id === estado.nodoEditandoId)) {
      estado.nodoEditandoId = dispositivos[0].id;
      estado.configFormInicializado = false;
    }

    el.devicesList.innerHTML = dispositivos
      .map((d) => {
        const activoEdit = d.id === estado.nodoEditandoId;
        return `
          <button
            type="button"
            class="device-list-item ${activoEdit ? 'device-list-item--active' : ''}"
            data-edit-device-id="${d.id}"
          >
            <div class="device-list-top">
              <span class="device-list-name">${escaparHtml(d.nombre_ubicacion)}</span>
              <span class="pill ${d.activo ? 'pill--ok' : 'pill--neutral'}">${d.activo ? 'Activo' : 'Inactivo'}</span>
            </div>
            <span class="device-list-meta">${escaparHtml(d.codigo_nodo)} · ${d.intervalo_envio_seg}s · Umbrales ${d.umbral_ruido_medio}/${d.umbral_ruido_alto}%</span>
          </button>
        `;
      })
      .join('');

    // Solo rellenar el formulario la primera vez o cuando no haya cambios en edición
    if (!estado.configFormInicializado && !estado.configSucio) {
      const actual = dispositivos.find((d) => d.id === estado.nodoEditandoId);
      if (actual) poblarFormularioConfig(actual);
    }
  }

  function validarFormularioDispositivo(payload, { requerirCodigo = false } = {}) {
    const errores = [];

    if (requerirCodigo) {
      if (!payload.codigo_nodo || payload.codigo_nodo.length > 40) {
        errores.push('El código de nodo es obligatorio (máx. 40 caracteres).');
      }
    }

    if (!payload.nombre_ubicacion || payload.nombre_ubicacion.length > 100) {
      errores.push('La ubicación es obligatoria (máx. 100 caracteres).');
    }

    if (!Number.isInteger(payload.intervalo_envio_seg) || payload.intervalo_envio_seg < 5 || payload.intervalo_envio_seg > 3600) {
      errores.push('El intervalo de envío debe ser un entero entre 5 y 3600 segundos.');
    }

    if (!Number.isInteger(payload.ventana_muestreo_ms) || payload.ventana_muestreo_ms < 20 || payload.ventana_muestreo_ms > 500) {
      errores.push('La ventana de muestreo debe ser un entero entre 20 y 500 ms.');
    }

    if (!Number.isInteger(payload.umbral_ruido_medio) || payload.umbral_ruido_medio < 0 || payload.umbral_ruido_medio > 100) {
      errores.push('El umbral de ruido medio debe ser un entero entre 0 y 100.');
    }

    if (!Number.isInteger(payload.umbral_ruido_alto) || payload.umbral_ruido_alto < 0 || payload.umbral_ruido_alto > 100) {
      errores.push('El umbral de ruido alto debe ser un entero entre 0 y 100.');
    }

    if (
      Number.isInteger(payload.umbral_ruido_medio) &&
      Number.isInteger(payload.umbral_ruido_alto) &&
      payload.umbral_ruido_alto <= payload.umbral_ruido_medio
    ) {
      errores.push('El umbral de ruido alto debe ser mayor que el umbral de ruido medio.');
    }

    if (!Number.isInteger(payload.pico_silencio_base) || payload.pico_silencio_base < 0) {
      errores.push('El pico de silencio base debe ser un entero mayor o igual a 0.');
    }

    if (!Number.isInteger(payload.pico_ruido_fuerte)) {
      errores.push('El pico de ruido fuerte debe ser un número entero válido.');
    }

    if (
      Number.isInteger(payload.pico_silencio_base) &&
      Number.isInteger(payload.pico_ruido_fuerte) &&
      payload.pico_ruido_fuerte <= payload.pico_silencio_base
    ) {
      errores.push('El pico de ruido fuerte debe ser mayor que el pico de silencio base.');
    }

    return errores;
  }

  // ==========================================================================
  // SECCIÓN E: GESTIÓN DE ALERTAS
  // ==========================================================================
  function claseTipoAlerta(tipo) {
    switch (tipo) {
      case 'RUIDO_ALTO_OCUPADO':
        return 'pill--danger';
      case 'RUIDO_EXTERNO_VACIO':
        return 'pill--purple';
      case 'PICOS_FRECUENTES':
        return 'pill--warn';
      default:
        return 'pill--neutral';
    }
  }

  function renderizarAlertas(alertas) {
    if (!Array.isArray(alertas) || !alertas.length) {
      el.alertsTbody.innerHTML = '';
      el.alertsEmpty.hidden = false;
      return;
    }

    el.alertsEmpty.hidden = true;
    el.alertsTbody.innerHTML = alertas
      .map((a) => {
        return `
          <tr>
            <td class="mono">${escaparHtml(formatearFechaHoraExacta(a.creada_en))}</td>
            <td>
              <span class="cell-zone-main">${escaparHtml(a.nombre_ubicacion || '—')}</span>
              <span class="cell-zone-sub">${escaparHtml(a.codigo_nodo || '')}</span>
            </td>
            <td><span class="pill ${claseTipoAlerta(a.tipo)}">${escaparHtml(a.tipo)}</span></td>
            <td class="cell-message">${escaparHtml(a.mensaje)}</td>
            <td>
              <span class="pill ${a.atendida ? 'pill--ok' : 'pill--danger'}">
                ${a.atendida ? 'Atendida' : 'Pendiente'}
              </span>
            </td>
            <td>
              ${
                a.atendida
                  ? '<span class="mono-tag">Resuelta</span>'
                  : `<button type="button" class="btn btn--secondary btn--sm" data-attend-alert-id="${a.id}">Marcar atendida</button>`
              }
            </td>
          </tr>
        `;
      })
      .join('');
  }

  // ==========================================================================
  // SECCIÓN F: TABLA DE LECTURAS CRUDAS
  // ==========================================================================
  function renderizarLecturas(lecturas) {
    const lista = Array.isArray(lecturas) ? lecturas : [];
    el.readingsSubtitle.textContent = `Nodo filtrado: ${obtenerEtiquetaNodoSeleccionado()}`;
    el.readingsCountTag.textContent = `${lista.length} registros`;

    if (!lista.length) {
      el.readingsTbody.innerHTML = '';
      el.readingsEmpty.hidden = false;
      return;
    }

    el.readingsEmpty.hidden = true;
    el.readingsTbody.innerHTML = lista
      .map((l) => {
        return `
          <tr>
            <td class="mono">#${l.id}</td>
            <td class="mono">${escaparHtml(formatearFechaHoraExacta(l.fecha_hora))}</td>
            <td>
              <span class="cell-zone-main">${escaparHtml(l.codigo_nodo || '—')}</span>
              <span class="cell-zone-sub">${escaparHtml(l.nombre_ubicacion || '')}</span>
            </td>
            <td class="mono">${formatearNumero(l.ruido_promedio, 2)}/100</td>
            <td class="mono">${l.ruido_maximo}/100</td>
            <td class="mono">${l.picos_ruido}</td>
            <td>
              <span class="pill ${l.movimiento ? 'pill--purple' : 'pill--ok'}">
                ${l.movimiento ? 'Movimiento detectado' : 'Sin movimiento'}
              </span>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  // ==========================================================================
  // SINCRONIZACIÓN DE DATOS DEL DASHBOARD
  // ==========================================================================
  async function cargarDatosPorNodoSeleccionado() {
    if (!estado.nodoSeleccionadoId) {
      renderizarGrafica24h([]);
      renderizarGrafica7d([]);
      renderizarLecturas([]);
      return;
    }

    const id = encodeURIComponent(estado.nodoSeleccionadoId);
    const [est24h, est7d, lecturas] = await Promise.all([
      fetchAdmin(`/api/admin/estadisticas/horas?dispositivo_id=${id}&horas=24`),
      fetchAdmin(`/api/admin/estadisticas/dias?dispositivo_id=${id}&dias=7`),
      fetchAdmin(`/api/admin/lecturas?dispositivo_id=${id}&limite=50`),
    ]);

    renderizarGrafica24h(est24h.datos);
    renderizarGrafica7d(est7d.datos);
    renderizarLecturas(lecturas.lecturas);
  }

  async function cargarAlertas() {
    const query = estado.soloAlertasPendientes ? 'true' : 'false';
    const data = await fetchAdmin(`/api/admin/alertas?solo_pendientes=${query}`);
    renderizarAlertas(data.alertas);
  }

  async function sincronizarTodo({ silencioso = false } = {}) {
    if (!estado.token || estado.sincronizando) return false;
    estado.sincronizando = true;

    try {
      await cargarHealth();

      const [resumenData, dispData] = await Promise.all([
        fetchAdmin('/api/admin/resumen'),
        fetchAdmin('/api/admin/dispositivos'),
      ]);

      estado.dispositivos = Array.isArray(dispData.dispositivos) ? dispData.dispositivos : [];
      actualizarSelectoresDeNodos(estado.dispositivos);
      renderizarResumen(resumenData);
      renderizarListaDispositivos(estado.dispositivos);

      await Promise.all([
        cargarDatosPorNodoSeleccionado(),
        cargarAlertas(),
      ]);

      el.syncTime.textContent = `Última actualización: ${formatearHoraCorta(new Date().toISOString())}`;
      return true;
    } catch (err) {
      if (err instanceof AuthExpiredError) return false;
      el.syncTime.textContent = 'No se pudo actualizar';
      if (!silencioso) {
        mostrarToast(err.message || 'Error al actualizar los datos del panel.', 'error');
      }
      return false;
    } finally {
      estado.sincronizando = false;
    }
  }

  function cambiarPestana(tabId) {
    estado.tabActiva = tabId;
    el.navTabs.forEach((btn) => {
      const activa = btn.dataset.tab === tabId;
      btn.classList.toggle('nav-tab--active', activa);
      btn.setAttribute('aria-selected', activa ? 'true' : 'false');
    });

    Object.entries(el.tabPanels).forEach(([key, panel]) => {
      panel.hidden = key !== tabId;
    });

    if (tabId === 'eventos') cargarEventos();
    if (tabId === 'cuenta') {
      const userField=document.getElementById('account-user');
      userField.value=estado.usuario||'';
      document.getElementById('account-error').hidden=true;
    }
    if (tabId === 'monitoreo') {
      if (estado.chart24h) estado.chart24h.resize();
      if (estado.chart7d) estado.chart7d.resize();
    }
  }

  function entrarAlDashboard() {
    el.loginView.hidden = true;
    el.dashboardView.hidden = false;
    el.adminUserLabel.textContent = estado.usuario ? `Sesión: ${estado.usuario}` : '';
    mostrarAlertaLogin('');
    sincronizarTodo({ silencioso: false });
    iniciarPolling();
  }

  // ==========================================================================
  // EVENTOS DE INTERFAZ
  // ==========================================================================

  // Login
  el.loginForm.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    mostrarAlertaLogin('');

    const usuario = el.loginUsuario.value.trim();
    const password = el.loginPassword.value;

    if (!usuario || !password) {
      mostrarAlertaLogin('Ingresa tu usuario y contraseña para continuar.', 'danger');
      return;
    }

    el.loginSubmit.disabled = true;
    el.loginSubmit.textContent = 'Verificando…';

    try {
      const resp = await fetch('/api/admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ usuario, password }),
      });

      const data = await resp.json().catch(() => null);

      if (!resp.ok || !data || !data.token) {
        mostrarAlertaLogin((data && data.error) || 'Credenciales incorrectas.', 'danger');
        return;
      }

      estado.token = data.token;
      estado.usuario = data.usuario || usuario;
      window.localStorage.setItem(STORAGE_TOKEN_KEY, estado.token);
      window.localStorage.setItem(STORAGE_USER_KEY, estado.usuario);

      entrarAlDashboard();
      mostrarToast(`Bienvenido, ${estado.usuario}.`, 'success');
    } catch (_) {
      mostrarAlertaLogin('No se pudo contactar al servidor. Verifica que esté encendido.', 'danger');
    } finally {
      el.loginSubmit.disabled = false;
      el.loginSubmit.textContent = 'Iniciar sesión';
    }
  });

  // Navegación por pestañas
  el.navTabs.forEach((btn) => {
    btn.addEventListener('click', () => cambiarPestana(btn.dataset.tab));
  });

  document.getElementById('account-form').addEventListener('submit',async event=>{
    event.preventDefault();
    const form=event.currentTarget, error=document.getElementById('account-error'), button=document.getElementById('account-save');
    const user=document.getElementById('account-user').value.trim(), current=document.getElementById('account-current').value, password=document.getElementById('account-new').value, confirm=document.getElementById('account-confirm').value;
    error.hidden=true;
    if(password!==confirm){error.textContent='Las contraseñas nuevas no coinciden.';error.hidden=false;return;}
    button.disabled=true;
    try {
      await fetchAdmin('/api/admin/cuenta',{method:'PUT',body:{usuario:user,password_actual:current,password_nueva:password}});
      form.reset();
      cerrarSesion({mensajeAviso:'Credenciales actualizadas. Inicia sesión con tus nuevos datos.',tipoAviso:'info'});
      el.loginUsuario.value=user;
    } catch(err) {if(!(err instanceof AuthExpiredError)){error.textContent=err.message||'No fue posible guardar los cambios.';error.hidden=false;}}
    finally {button.disabled=false;document.getElementById('account-current').value='';}
  });
  // Selector global de nodo activo
  el.globalNodeSelect.addEventListener('change', async () => {
    const nuevoId = Number(el.globalNodeSelect.value);
    if (!Number.isInteger(nuevoId) || nuevoId <= 0) return;

    estado.nodoSeleccionadoId = nuevoId;
    el.simDispositivo.value = String(nuevoId);
    renderizarResumen({
      resumen_global: {
        total_nodos: Number(el.kpiTotalNodos.textContent) || estado.nodosResumen.length,
        nodos_activos: Number(el.kpiNodosActivos.textContent) || 0,
        nodos_en_alerta: Number(el.kpiNodosAlerta.textContent) || 0,
        alertas_pendientes: Number(el.kpiAlertasPendientes.textContent) || 0,
      },
      nodos: estado.nodosResumen,
    });

    try {
      await cargarDatosPorNodoSeleccionado();
    } catch (err) {
      if (!(err instanceof AuthExpiredError)) {
        mostrarToast(err.message || 'No se pudieron cargar los datos del nodo.', 'error');
      }
    }
  });

  // Selección rápida al hacer clic o pulsar teclado en una tarjeta técnica en vivo
  el.liveNodesGrid.addEventListener('click', (evento) => {
    const card = evento.target.closest('.tech-node-card');
    if (!card || !card.dataset.nodeId) return;
    const id = Number(card.dataset.nodeId);
    if (id !== estado.nodoSeleccionadoId) {
      el.globalNodeSelect.value = String(id);
      el.globalNodeSelect.dispatchEvent(new Event('change'));
    }
  });

  el.liveNodesGrid.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Enter' && evento.key !== ' ') return;
    const card = evento.target.closest('.tech-node-card');
    if (!card || !card.dataset.nodeId) return;
    evento.preventDefault();
    const id = Number(card.dataset.nodeId);
    if (id !== estado.nodoSeleccionadoId) {
      el.globalNodeSelect.value = String(id);
      el.globalNodeSelect.dispatchEvent(new Event('change'));
    }
  });

  document.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape' && !el.newDeviceModal.hidden) {
      cerrarModalNuevoNodo();
    }
  });

  // Botón de actualización manual
  el.btnRefresh.addEventListener('click', async () => {
    el.btnRefresh.disabled = true;
    const actualizado = await sincronizarTodo({ silencioso: false });
    el.btnRefresh.disabled = false;
    if (estado.token && actualizado) {
      mostrarToast('Datos sincronizados.', 'info');
    }
  });

  // Cerrar sesión
  el.btnLogout.addEventListener('click', () => {
    cerrarSesion({ mensajeAviso: 'Has cerrado sesión correctamente.', tipoAviso: 'info' });
  });

  // Simulador: lectura aleatoria realista
  el.btnSimRandom.addEventListener('click', async () => {
    const dispositivoId = Number(el.simDispositivo.value) || estado.nodoSeleccionadoId;
    if (!dispositivoId) {
      mostrarToast('Selecciona un nodo para simular.', 'error');
      return;
    }

    el.btnSimRandom.disabled = true;
    try {
      const resp = await fetchAdmin('/api/admin/simular', {
        method: 'POST',
        body: { dispositivo_id: dispositivoId },
      });

      const alertaTxt = resp.alerta_generada
        ? ` · Alerta generada: ${resp.alerta_generada.tipo}`
        : '';
      mostrarToast(
        `Lectura #${resp.lectura.id} enviada a ${resp.codigo_nodo} (prom: ${resp.lectura.ruido_promedio}%, máx: ${resp.lectura.ruido_maximo}%)${alertaTxt}.`,
        'success'
      );
      await sincronizarTodo({ silencioso: true });
    } catch (err) {
      if (!(err instanceof AuthExpiredError)) {
        mostrarToast(err.message || 'Error al simular lectura aleatoria.', 'error');
      }
    } finally {
      el.btnSimRandom.disabled = false;
    }
  });

  // Simulador: lectura manual
  el.simForm.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const dispositivoId = Number(el.simDispositivo.value);
    const ruidoPromedio = Number(el.simPromedio.value);
    const ruidoMaximo = Number(el.simMaximo.value);
    const picosRuido = Number(el.simPicos.value);
    const movimiento = el.simMovimiento.value === 'true';

    if (!Number.isInteger(dispositivoId) || dispositivoId <= 0) {
      mostrarToast('Selecciona un nodo destino válido.', 'error');
      return;
    }
    if (!Number.isFinite(ruidoPromedio) || ruidoPromedio < 0 || ruidoPromedio > 100) {
      mostrarToast('El ruido promedio debe estar entre 0 y 100.', 'error');
      return;
    }
    if (!Number.isInteger(ruidoMaximo) || ruidoMaximo < 0 || ruidoMaximo > 100) {
      mostrarToast('El ruido máximo debe ser un entero entre 0 y 100.', 'error');
      return;
    }
    if (!Number.isInteger(picosRuido) || picosRuido < 0) {
      mostrarToast('Los picos de ruido deben ser un entero mayor o igual a 0.', 'error');
      return;
    }

    el.btnSimManual.disabled = true;
    try {
      const resp = await fetchAdmin('/api/admin/simular', {
        method: 'POST',
        body: {
          dispositivo_id: dispositivoId,
          ruido_promedio: ruidoPromedio,
          ruido_maximo: ruidoMaximo,
          picos_ruido: picosRuido,
          movimiento,
        },
      });

      const alertaTxt = resp.alerta_generada
        ? ` · Alerta generada: ${resp.alerta_generada.tipo}`
        : '';
      mostrarToast(
        `Lectura manual #${resp.lectura.id} registrada en ${resp.codigo_nodo}${alertaTxt}.`,
        'success'
      );
      await sincronizarTodo({ silencioso: true });
    } catch (err) {
      if (!(err instanceof AuthExpiredError)) {
        mostrarToast(err.message || 'No se pudo enviar la lectura manual.', 'error');
      }
    } finally {
      el.btnSimManual.disabled = false;
    }
  });

  // Dispositivos: selección de nodo en lista lateral
  el.devicesList.addEventListener('click', (evento) => {
    const item = evento.target.closest('[data-edit-device-id]');
    if (!item) return;
    const id = Number(item.dataset.editDeviceId);
    const disp = estado.dispositivos.find((d) => d.id === id);
    if (!disp) return;

    poblarFormularioConfig(disp);
    renderizarListaDispositivos(estado.dispositivos);
  });

  // Marcar formulario de configuración como editado para que el polling no lo sobrescriba
  el.configForm.addEventListener('input', () => marcarConfigSucia(true));
  el.configForm.addEventListener('change', () => {
    el.cfgActivoText.textContent = el.cfgActivo.checked ? 'Activo' : 'Inactivo';
    marcarConfigSucia(true);
  });

  // Descartar cambios del formulario de configuración
  el.btnConfigReset.addEventListener('click', () => {
    const actual = estado.dispositivos.find((d) => d.id === estado.nodoEditandoId);
    if (actual) {
      poblarFormularioConfig(actual);
      mostrarToast('Cambios descartados.', 'info');
    }
  });

  // Guardar configuración remota (PUT /api/admin/dispositivos/:id)
  el.configForm.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    el.configErrorBox.hidden = true;

    const id = Number(el.cfgId.value);
    if (!Number.isInteger(id) || id <= 0) return;

    const payload = {
      nombre_ubicacion: el.cfgUbicacion.value.trim(),
      descripcion: el.cfgDescripcion.value.trim() || null,
      activo: el.cfgActivo.checked,
      intervalo_envio_seg: Number(el.cfgIntervalo.value),
      ventana_muestreo_ms: Number(el.cfgVentana.value),
      umbral_ruido_medio: Number(el.cfgUmbralMedio.value),
      umbral_ruido_alto: Number(el.cfgUmbralAlto.value),
      pico_silencio_base: Number(el.cfgPicoBase.value),
      pico_ruido_fuerte: Number(el.cfgPicoFuerte.value),
    };

    const errores = validarFormularioDispositivo(payload, { requerirCodigo: false });
    if (errores.length > 0) {
      el.configErrorBox.textContent = errores.join(' ');
      el.configErrorBox.hidden = false;
      return;
    }

    el.btnConfigSave.disabled = true;
    try {
      const resp = await fetchAdmin(`/api/admin/dispositivos/${id}`, {
        method: 'PUT',
        body: payload,
      });

      poblarFormularioConfig(resp.dispositivo);
      mostrarToast(
        'Configuración guardada en la base de datos. Se aplicará en el siguiente envío del ESP32.',
        'success'
      );
      await sincronizarTodo({ silencioso: true });
    } catch (err) {
      if (!(err instanceof AuthExpiredError)) {
        el.configErrorBox.textContent = err.message || 'No se pudo guardar la configuración.';
        el.configErrorBox.hidden = false;
      }
    } finally {
      el.btnConfigSave.disabled = false;
    }
  });

  // Modal: registrar nuevo nodo (POST /api/admin/dispositivos)
  function cerrarModalNuevoNodo() {
    el.newDeviceModal.hidden = true;
    el.newDeviceError.hidden = true;
    el.newDeviceForm.reset();
  }

  el.btnOpenNewDevice.addEventListener('click', () => {
    el.newDeviceError.hidden = true;
    el.newDeviceModal.hidden = false;
    document.getElementById('new-codigo').focus();
  });

  el.btnCloseModal.addEventListener('click', cerrarModalNuevoNodo);
  el.btnCancelModal.addEventListener('click', cerrarModalNuevoNodo);
  el.newDeviceModal.addEventListener('click', (evento) => {
    if (evento.target === el.newDeviceModal) cerrarModalNuevoNodo();
  });

  el.newDeviceForm.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    el.newDeviceError.hidden = true;

    const payload = {
      codigo_nodo: document.getElementById('new-codigo').value.trim(),
      nombre_ubicacion: document.getElementById('new-ubicacion').value.trim(),
      descripcion: document.getElementById('new-descripcion').value.trim() || null,
      activo: true,
      intervalo_envio_seg: Number(document.getElementById('new-intervalo').value),
      ventana_muestreo_ms: Number(document.getElementById('new-ventana').value),
      umbral_ruido_medio: Number(document.getElementById('new-umbral-medio').value),
      umbral_ruido_alto: Number(document.getElementById('new-umbral-alto').value),
      pico_silencio_base: Number(document.getElementById('new-pico-base').value),
      pico_ruido_fuerte: Number(document.getElementById('new-pico-fuerte').value),
    };

    const errores = validarFormularioDispositivo(payload, { requerirCodigo: true });
    if (errores.length > 0) {
      el.newDeviceError.textContent = errores.join(' ');
      el.newDeviceError.hidden = false;
      return;
    }

    el.btnCreateDevice.disabled = true;
    try {
      const resp = await fetchAdmin('/api/admin/dispositivos', {
        method: 'POST',
        body: payload,
      });

      cerrarModalNuevoNodo();
      estado.nodoEditandoId = resp.dispositivo.id;
      estado.configFormInicializado = false;
      mostrarToast(`Nodo ${resp.dispositivo.codigo_nodo} registrado correctamente.`, 'success');
      await sincronizarTodo({ silencioso: true });
      poblarFormularioConfig(resp.dispositivo);
    } catch (err) {
      if (!(err instanceof AuthExpiredError)) {
        el.newDeviceError.textContent = err.message || 'No se pudo registrar el nodo.';
        el.newDeviceError.hidden = false;
      }
    } finally {
      el.btnCreateDevice.disabled = false;
    }
  });

  // Filtros de alertas ("Solo pendientes" vs "Todas")
  function actualizarFiltroAlertas(soloPendientes) {
    estado.soloAlertasPendientes = soloPendientes;
    el.filterAlertsPending.classList.toggle('seg-btn--active', soloPendientes);
    el.filterAlertsAll.classList.toggle('seg-btn--active', !soloPendientes);
    cargarAlertas().catch((err) => {
      if (!(err instanceof AuthExpiredError)) {
        mostrarToast(err.message || 'Error al cargar alertas.', 'error');
      }
    });
  }

  el.filterAlertsPending.addEventListener('click', () => actualizarFiltroAlertas(true));
  el.filterAlertsAll.addEventListener('click', () => actualizarFiltroAlertas(false));

  // Marcar alerta como atendida (PATCH /api/admin/alertas/:id/atender)
  el.alertsTbody.addEventListener('click', async (evento) => {
    const btn = evento.target.closest('[data-attend-alert-id]');
    if (!btn) return;
    const alertaId = Number(btn.dataset.attendAlertId);
    if (!Number.isInteger(alertaId) || alertaId <= 0) return;

    btn.disabled = true;
    try {
      await fetchAdmin(`/api/admin/alertas/${alertaId}/atender`, {
        method: 'PATCH',
      });
      mostrarToast(`Alerta #${alertaId} marcada como atendida.`, 'success');
      await sincronizarTodo({ silencioso: true });
    } catch (err) {
      if (!(err instanceof AuthExpiredError)) {
        btn.disabled = false;
        mostrarToast(err.message || 'No se pudo actualizar la alerta.', 'error');
      }
    }
  });

  // ==========================================================================
  // ARRANQUE INICIAL
  // ==========================================================================
  function inicializar() {
    const tokenGuardado = window.localStorage.getItem(STORAGE_TOKEN_KEY);
    const usuarioGuardado = window.localStorage.getItem(STORAGE_USER_KEY);

    if (tokenGuardado) {
      estado.token = tokenGuardado;
      estado.usuario = usuarioGuardado || 'admin';
      entrarAlDashboard();
    } else {
      el.loginView.hidden = false;
      el.dashboardView.hidden = true;
    }
  }


  // Agenda: los datos de eventos nunca se insertan como HTML.
  const eventEl=id=>document.getElementById(id);
  let eventEditing=null, eventRequest=0, eventSaving=false;
  const eventFormat=new Intl.DateTimeFormat('es-MX',{timeZone:'America/Cancun',dateStyle:'medium',timeStyle:'short'});
  const eventLocal=iso=>new Date(Date.parse(iso)-5*3600000).toISOString().slice(0,16);
  const eventNode=(tag,txt,cls)=>{const node=document.createElement(tag);node.textContent=txt;if(cls)node.className=cls;return node;};
  function closeEventEditor(){eventEditing=null;eventEl('event-form').reset();eventEl('event-editor').hidden=true;eventEl('event-error').hidden=true;}
  function editEvent(e=null){
    if(eventSaving)return;
    eventEditing=e?.id??null;eventEl('event-form').reset();eventEl('event-error').hidden=true;
    eventEl('event-editor-title').textContent=e?'Editar evento':'Registrar evento';
    if(e){for(const [field,value] of Object.entries({title:e.titulo,start:eventLocal(e.inicio),end:eventLocal(e.fin),place:e.espacio,impact:e.impacto,access:e.acceso,state:e.estado,description:e.descripcion}))eventEl('event-'+field).value=value;}
    eventEl('event-editor').hidden=false;eventEl('event-title').focus();
  }
  async function cargarEventos(){
    const request=++eventRequest;
    try{
      const data=await fetchAdmin('/api/admin/eventos');
      if(request!==eventRequest||!estado.token)return;
      const root=eventEl('event-list'), eventos=data.eventos||[];
      root.replaceChildren();eventEl('event-list-status').textContent=eventos.length?'':'Todavía no hay eventos registrados.';
      for(const e of eventos){
        const row=eventNode('article','','event-item'), head=eventNode('div','','event-item-head'), title=eventNode('h3',e.titulo), badge=eventNode('span',e.estado==='publicado'?(Date.parse(e.fin)<=Date.now()?'Finalizado':'Publicado'):e.estado==='cancelado'?'Cancelado':'Borrador','event-status event-status-'+e.estado);
        head.append(title,badge);row.append(head,eventNode('p',eventFormat.format(new Date(e.inicio))+' – '+eventFormat.format(new Date(e.fin)),'event-meta'),eventNode('p',e.espacio+' · Impacto esperado: '+e.impacto+' · '+e.acceso,'event-meta'));
        if(e.descripcion)row.append(eventNode('p',e.descripcion,'event-description'));
        const actions=eventNode('div','','event-actions'),edit=eventNode('button','Editar','btn btn--secondary');edit.type='button';edit.onclick=()=>editEvent(e);actions.append(edit);
        if(e.estado!=='cancelado'){const cancel=eventNode('button','Cancelar evento','btn btn--danger-soft');cancel.type='button';cancel.onclick=async()=>{if(eventSaving||!window.confirm('¿Cancelar este evento? Dejará de aparecer en la página de estudiantes.'))return;cancel.disabled=true;try{await fetchAdmin('/api/admin/eventos/'+e.id+'/cancelar',{method:'PATCH'});if(eventEditing===e.id)closeEventEditor();mostrarToast('Evento cancelado.','success');await cargarEventos();}catch(err){if(!(err instanceof AuthExpiredError))mostrarToast(err.message,'error');}finally{cancel.disabled=false;}};actions.append(cancel);}
        row.append(actions);root.append(row);
      }
    }catch(err){if(request===eventRequest&&!(err instanceof AuthExpiredError)){eventEl('event-list-status').textContent='No se pudo consultar la agenda. '+err.message;}}
  }
  eventEl('event-new').addEventListener('click',()=>editEvent());
  eventEl('event-close').addEventListener('click',()=>{if(!eventSaving)closeEventEditor();});
  eventEl('event-form').addEventListener('submit',async ev=>{
    ev.preventDefault();if(eventSaving)return;
    const body={titulo:eventEl('event-title').value.trim(),inicio:eventEl('event-start').value,fin:eventEl('event-end').value,espacio:eventEl('event-place').value,impacto:eventEl('event-impact').value,acceso:eventEl('event-access').value,estado:eventEl('event-state').value,descripcion:eventEl('event-description').value};
    const error=eventEl('event-error');error.hidden=true;
    if(body.fin<=body.inicio){error.textContent='El término debe ser posterior al inicio.';error.hidden=false;return;}
    eventSaving=true;eventEl('event-save').disabled=true;
    try{await fetchAdmin('/api/admin/eventos'+(eventEditing?'/'+eventEditing:''),{method:eventEditing?'PUT':'POST',body});closeEventEditor();mostrarToast('Evento guardado.','success');await cargarEventos();}
    catch(err){if(!(err instanceof AuthExpiredError)){error.textContent=err.message;error.hidden=false;}}
    finally{eventSaving=false;eventEl('event-save').disabled=false;}
  });

  function paletaGraficas() {
    const style=getComputedStyle(document.documentElement);
    const get=name=>style.getPropertyValue(name).trim();
    return {ink:get('--cid-muted'),grid:get('--cid-track'),blue:get('--admin-chart-blue'),orange:get('--admin-chart-orange'),blueLine:get('--admin-chart-blue-line'),orangeLine:get('--admin-chart-orange-line'),picos:get('--admin-chart-picos'),movement:get('--admin-chart-movement')};
  }
  function aplicarTemaGraficas() {
    const p=paletaGraficas();
    if(window.Chart){window.Chart.defaults.color=p.ink;window.Chart.defaults.borderColor=p.grid;}
    for(const chart of [estado.chart24h,estado.chart7d]){
      if(!chart)continue;
      const a=chart.data.datasets;
      if(chart===estado.chart24h){
        Object.assign(a[0],{borderColor:p.blueLine,backgroundColor:p.blue+'22',pointBackgroundColor:p.blueLine,pointBorderColor:p.blueLine});
        Object.assign(a[1],{borderColor:p.orangeLine,backgroundColor:'transparent',pointBackgroundColor:p.orangeLine,pointBorderColor:p.orangeLine});
        Object.assign(a[2],{borderColor:p.movement,backgroundColor:p.movement+'38'});
      }else{
        Object.assign(a[0],{borderColor:p.blue,backgroundColor:p.blue});
        Object.assign(a[1],{borderColor:p.orange,backgroundColor:p.orange});
        Object.assign(a[2],{borderColor:p.picos,backgroundColor:p.picos,pointBackgroundColor:p.picos,pointBorderColor:p.picos});
      }
      for(const axis of Object.values(chart.options.scales)){axis.ticks.color=p.ink;axis.grid.color=p.grid;if(axis.title)axis.title.color=p.ink;}
      chart.options.plugins.legend.labels.color=p.ink;
      chart.update('none');
    }
  }
  document.addEventListener('cid-theme-change', aplicarTemaGraficas);
  aplicarTemaGraficas();
  inicializar();
})();
