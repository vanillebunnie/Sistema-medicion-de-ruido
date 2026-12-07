-- =============================================================================
-- monitor-ruido-iot - Esquema de Base de Datos PostgreSQL
-- Monitoreo de ruido ambiental (KY-037) y ocupacion (PIR HC-SR501) con ESP32
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tabla: dispositivos
-- Almacena los nodos ESP32 registrados y sus parametros de calibracion/umbrales
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS dispositivos (
    id SERIAL PRIMARY KEY,
    codigo_nodo VARCHAR(40) UNIQUE NOT NULL,
    nombre_ubicacion VARCHAR(100) NOT NULL,
    descripcion TEXT,
    umbral_ruido_medio INTEGER NOT NULL DEFAULT 40
        CHECK (umbral_ruido_medio BETWEEN 0 AND 100),
    umbral_ruido_alto INTEGER NOT NULL DEFAULT 70
        CHECK (umbral_ruido_alto BETWEEN 0 AND 100),
    intervalo_envio_seg INTEGER NOT NULL DEFAULT 60
        CHECK (intervalo_envio_seg BETWEEN 5 AND 3600),
    ventana_muestreo_ms INTEGER NOT NULL DEFAULT 50
        CHECK (ventana_muestreo_ms BETWEEN 20 AND 500),
    pico_silencio_base INTEGER NOT NULL DEFAULT 80
        CHECK (pico_silencio_base >= 0),
    pico_ruido_fuerte INTEGER NOT NULL DEFAULT 1800,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_dispositivos_umbrales CHECK (umbral_ruido_alto > umbral_ruido_medio),
    CONSTRAINT chk_dispositivos_picos CHECK (pico_ruido_fuerte > pico_silencio_base)
);

-- Trigger para mantener actualizado el campo actualizado_en en modificaciones
CREATE OR REPLACE FUNCTION fn_dispositivos_actualizado_en()
RETURNS TRIGGER AS $$
BEGIN
    NEW.actualizado_en = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_dispositivos_actualizado_en ON dispositivos;
CREATE TRIGGER trg_dispositivos_actualizado_en
    BEFORE UPDATE ON dispositivos
    FOR EACH ROW
    EXECUTE PROCEDURE fn_dispositivos_actualizado_en();

-- -----------------------------------------------------------------------------
-- 2. Tabla: lecturas_ruido
-- Historial de telemetria enviada por cada nodo ESP32
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS lecturas_ruido (
    id BIGSERIAL PRIMARY KEY,
    dispositivo_id INTEGER NOT NULL
        REFERENCES dispositivos(id) ON DELETE CASCADE,
    ruido_promedio NUMERIC(5,2) NOT NULL
        CHECK (ruido_promedio BETWEEN 0 AND 100),
    ruido_maximo INTEGER NOT NULL
        CHECK (ruido_maximo BETWEEN 0 AND 100),
    picos_ruido INTEGER NOT NULL DEFAULT 0
        CHECK (picos_ruido >= 0),
    movimiento BOOLEAN NOT NULL,
    fecha_hora TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 3. Tabla: alertas_ruido
-- Registro de alertas generadas a partir de lecturas anomales
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS alertas_ruido (
    id BIGSERIAL PRIMARY KEY,
    dispositivo_id INTEGER NOT NULL
        REFERENCES dispositivos(id) ON DELETE CASCADE,
    lectura_id BIGINT
        REFERENCES lecturas_ruido(id) ON DELETE SET NULL,
    tipo VARCHAR(40) NOT NULL
        CHECK (tipo IN ('RUIDO_ALTO_OCUPADO', 'RUIDO_EXTERNO_VACIO', 'PICOS_FRECUENTES')),
    mensaje TEXT NOT NULL,
    atendida BOOLEAN NOT NULL DEFAULT FALSE,
    creada_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 4. Indices para consultas frecuentes por dispositivo y fecha
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_lecturas_ruido_dispositivo_fecha
    ON lecturas_ruido (dispositivo_id, fecha_hora DESC);

CREATE INDEX IF NOT EXISTS idx_alertas_ruido_dispositivo_atendida_fecha
    ON alertas_ruido (dispositivo_id, atendida, creada_en DESC);

-- -----------------------------------------------------------------------------
-- 5. Vista: vw_estado_ruido_actual
-- Devuelve por cada dispositivo activo su ultima lectura, lectura anterior,
-- delta de ruido, tendencia, clasificacion de nivel, estado de alerta y
-- parametros de configuracion del dispositivo.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_estado_ruido_actual AS
WITH lecturas_con_anterior AS (
    SELECT
        l.id AS lectura_id,
        l.dispositivo_id,
        l.ruido_promedio,
        l.ruido_maximo,
        l.picos_ruido,
        l.movimiento,
        l.fecha_hora,
        LAG(l.ruido_promedio) OVER (
            PARTITION BY l.dispositivo_id
            ORDER BY l.fecha_hora ASC, l.id ASC
        ) AS ruido_anterior,
        ROW_NUMBER() OVER (
            PARTITION BY l.dispositivo_id
            ORDER BY l.fecha_hora DESC, l.id DESC
        ) AS rn
    FROM lecturas_ruido l
),
ultima_lectura AS (
    SELECT
        lectura_id,
        dispositivo_id,
        ruido_promedio,
        ruido_maximo,
        picos_ruido,
        movimiento,
        fecha_hora,
        ruido_anterior,
        ROUND(ruido_promedio - ruido_anterior, 2) AS delta_ruido
    FROM lecturas_con_anterior
    WHERE rn = 1
)
SELECT
    d.id AS dispositivo_id,
    d.codigo_nodo,
    d.nombre_ubicacion,
    d.descripcion,
    d.activo,
    u.lectura_id,
    u.ruido_promedio,
    u.ruido_maximo,
    u.picos_ruido,
    u.movimiento,
    u.fecha_hora,
    u.ruido_anterior,
    u.delta_ruido,
    CASE
        WHEN u.delta_ruido > 2 THEN 'SUBIENDO'
        WHEN u.delta_ruido < -2 THEN 'BAJANDO'
        ELSE 'ESTABLE'
    END AS tendencia,
    CASE
        WHEN u.ruido_promedio IS NULL THEN 'SIN_DATOS'
        WHEN u.ruido_promedio >= d.umbral_ruido_alto THEN 'ALTO'
        WHEN u.ruido_promedio >= d.umbral_ruido_medio THEN 'MEDIO'
        ELSE 'BAJO'
    END AS nivel_ruido,
    COALESCE(u.ruido_promedio >= d.umbral_ruido_alto, FALSE) AS en_alerta_ruido,
    d.umbral_ruido_medio,
    d.umbral_ruido_alto,
    d.intervalo_envio_seg,
    d.ventana_muestreo_ms,
    d.pico_silencio_base,
    d.pico_ruido_fuerte,
    d.actualizado_en
FROM dispositivos d
LEFT JOIN ultima_lectura u
    ON u.dispositivo_id = d.id
WHERE d.activo = TRUE;

-- -----------------------------------------------------------------------------
-- 6. Vista: vw_estadisticas_ruido_horarias
-- Promedio, maximo, suma de picos y porcentaje de ocupacion por dispositivo y hora
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_estadisticas_ruido_horarias AS
SELECT
    l.dispositivo_id,
    d.codigo_nodo,
    d.nombre_ubicacion,
    date_trunc('hour', l.fecha_hora) AS hora,
    COUNT(*)::INTEGER AS total_lecturas,
    ROUND(AVG(l.ruido_promedio), 2) AS ruido_promedio,
    MAX(l.ruido_maximo) AS ruido_maximo,
    COALESCE(SUM(l.picos_ruido), 0)::INTEGER AS total_picos,
    ROUND(
        (COUNT(*) FILTER (WHERE l.movimiento IS TRUE)::NUMERIC * 100.0) / NULLIF(COUNT(*), 0),
        2
    ) AS porcentaje_ocupacion
FROM lecturas_ruido l
INNER JOIN dispositivos d
    ON d.id = l.dispositivo_id
GROUP BY
    l.dispositivo_id,
    d.codigo_nodo,
    d.nombre_ubicacion,
    date_trunc('hour', l.fecha_hora);

-- -----------------------------------------------------------------------------
-- 7. Vista: vw_resumen_ruido_diario
-- Promedio, maximo, suma de picos y porcentaje de ocupacion por dispositivo y dia
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_resumen_ruido_diario AS
SELECT
    l.dispositivo_id,
    d.codigo_nodo,
    d.nombre_ubicacion,
    date_trunc('day', l.fecha_hora) AS dia,
    COUNT(*)::INTEGER AS total_lecturas,
    ROUND(AVG(l.ruido_promedio), 2) AS ruido_promedio,
    MAX(l.ruido_maximo) AS ruido_maximo,
    COALESCE(SUM(l.picos_ruido), 0)::INTEGER AS total_picos,
    ROUND(
        (COUNT(*) FILTER (WHERE l.movimiento IS TRUE)::NUMERIC * 100.0) / NULLIF(COUNT(*), 0),
        2
    ) AS porcentaje_ocupacion
FROM lecturas_ruido l
INNER JOIN dispositivos d
    ON d.id = l.dispositivo_id
GROUP BY
    l.dispositivo_id,
    d.codigo_nodo,
    d.nombre_ubicacion,
    date_trunc('day', l.fecha_hora);


-- Agenda del CID (la hora se almacena con zona horaria).
CREATE TABLE IF NOT EXISTS eventos_cid (
  id SERIAL PRIMARY KEY,
  titulo VARCHAR(120) NOT NULL,
  inicio TIMESTAMPTZ NOT NULL,
  fin TIMESTAMPTZ NOT NULL CHECK (fin > inicio),
  espacio VARCHAR(40) NOT NULL CHECK (espacio IN ('Sala principal','Cubículo 1','Cubículo 2','Todo el CID')),
  impacto VARCHAR(20) NOT NULL CHECK (impacto IN ('Bajo','Moderado','Alto','Desconocido')),
  acceso VARCHAR(40) NOT NULL CHECK (acceso IN ('Sin restricciones','Acceso parcial','Reservado para el evento')),
  descripcion VARCHAR(1000) NOT NULL DEFAULT '',
  estado VARCHAR(20) NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','publicado','cancelado')),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS eventos_cid_inicio_idx ON eventos_cid (inicio);
CREATE INDEX IF NOT EXISTS eventos_cid_publicados_idx ON eventos_cid (fin,inicio) WHERE estado='publicado';
