-- =============================================================================
-- monitor-ruido-iot - Datos de prueba opcionales (PostgreSQL)
-- Inserta el nodo principal ESP32-BIBLIO-01, 24 horas de lecturas realistas
-- usando generate_series y 2 alertas de ejemplo.
-- =============================================================================

BEGIN;

-- 1. Insertar nodo principal (idempotente por codigo_nodo)
INSERT INTO dispositivos (
    codigo_nodo,
    nombre_ubicacion,
    descripcion,
    umbral_ruido_medio,
    umbral_ruido_alto,
    intervalo_envio_seg,
    ventana_muestreo_ms,
    pico_silencio_base,
    pico_ruido_fuerte,
    activo
)
VALUES (
    'ESP32-BIBLIO-01',
    'Biblioteca - Sala de estudio',
    'Nodo principal con sensor de sonido KY-037 (4 pines) y sensor de ocupacion PIR HC-SR501.',
    40,
    70,
    60,
    50,
    80,
    1800,
    TRUE
)
ON CONFLICT (codigo_nodo) DO NOTHING;

-- 2. Insertar 24 horas de lecturas realistas cada 10 minutos (145 registros)
-- Solo inserta si el nodo aun no cuenta con lecturas para evitar duplicados.
WITH nodo AS (
    SELECT id
    FROM dispositivos
    WHERE codigo_nodo = 'ESP32-BIBLIO-01'
),
serie AS (
    SELECT
        gs.ts AS fecha_hora,
        EXTRACT(HOUR FROM gs.ts)::INTEGER AS hora,
        EXTRACT(MINUTE FROM gs.ts)::INTEGER AS minuto,
        SIN(EXTRACT(EPOCH FROM gs.ts)::DOUBLE PRECISION / 1800.0) AS onda_lenta,
        COS(EXTRACT(EPOCH FROM gs.ts)::DOUBLE PRECISION / 420.0) AS onda_rapida
    FROM generate_series(
        date_trunc('minute', NOW()) - INTERVAL '24 hours',
        date_trunc('minute', NOW()),
        INTERVAL '10 minutes'
    ) AS gs(ts)
),
datos_calculados AS (
    SELECT
        n.id AS dispositivo_id,
        s.fecha_hora,
        CASE
            -- Evento de ruido alto con presencia activa en horario pico
            WHEN s.hora = 14 AND s.minuto BETWEEN 20 AND 29 THEN
                ROUND((76.5 + s.onda_rapida * 3.0)::NUMERIC, 2)
            -- Evento puntual de ruido externo durante madrugada con sala vacia
            WHEN s.hora = 3 AND s.minuto BETWEEN 10 AND 19 THEN
                ROUND((72.8 + s.onda_rapida * 2.5)::NUMERIC, 2)
            -- Madrugada / noche: ambiente silencioso
            WHEN s.hora >= 22 OR s.hora < 7 THEN
                ROUND(LEAST(100, GREATEST(0, 16.0 + s.onda_lenta * 3.5 + s.onda_rapida * 2.0))::NUMERIC, 2)
            -- Manana: actividad moderada creciente
            WHEN s.hora BETWEEN 7 AND 10 THEN
                ROUND(LEAST(100, GREATEST(0, 34.0 + s.onda_lenta * 7.0 + s.onda_rapida * 4.5))::NUMERIC, 2)
            -- Mediodia y tarde: mayor afluencia de estudiantes
            WHEN s.hora BETWEEN 11 AND 17 THEN
                ROUND(LEAST(100, GREATEST(0, 52.0 + s.onda_lenta * 10.0 + s.onda_rapida * 6.5))::NUMERIC, 2)
            -- Tarde-noche: disminucion gradual
            ELSE
                ROUND(LEAST(100, GREATEST(0, 36.0 + s.onda_lenta * 6.5 + s.onda_rapida * 4.0))::NUMERIC, 2)
        END AS ruido_promedio,
        CASE
            WHEN s.hora = 14 AND s.minuto BETWEEN 20 AND 29 THEN TRUE
            WHEN s.hora = 3 AND s.minuto BETWEEN 10 AND 19 THEN FALSE
            WHEN s.hora >= 22 OR s.hora < 7 THEN FALSE
            WHEN s.hora BETWEEN 11 AND 17 THEN TRUE
            WHEN s.hora BETWEEN 7 AND 10 THEN (s.onda_rapida > -0.45)
            ELSE (s.onda_lenta > -0.20)
        END AS movimiento,
        s.hora,
        s.minuto,
        s.onda_rapida
    FROM nodo n
    CROSS JOIN serie s
    WHERE NOT EXISTS (
        SELECT 1
        FROM lecturas_ruido lr
        WHERE lr.dispositivo_id = n.id
    )
)
INSERT INTO lecturas_ruido (
    dispositivo_id,
    ruido_promedio,
    ruido_maximo,
    picos_ruido,
    movimiento,
    fecha_hora
)
SELECT
    d.dispositivo_id,
    d.ruido_promedio,
    LEAST(
        100,
        GREATEST(
            CEIL(d.ruido_promedio)::INTEGER,
            ROUND((d.ruido_promedio + 8.0 + ABS(d.onda_rapida) * 11.0)::NUMERIC)::INTEGER
        )
    ) AS ruido_maximo,
    CASE
        WHEN d.hora = 14 AND d.minuto BETWEEN 20 AND 29 THEN 6
        WHEN d.hora = 3 AND d.minuto BETWEEN 10 AND 19 THEN 3
        WHEN d.ruido_promedio >= 60 THEN 4
        WHEN d.ruido_promedio >= 45 THEN 2
        WHEN d.ruido_promedio >= 30 THEN 1
        ELSE 0
    END AS picos_ruido,
    d.movimiento,
    d.fecha_hora
FROM datos_calculados d
ORDER BY d.fecha_hora ASC;

-- 3. Insertar 2 alertas de ejemplo vinculadas a lecturas reales del nodo
WITH nodo AS (
    SELECT id
    FROM dispositivos
    WHERE codigo_nodo = 'ESP32-BIBLIO-01'
),
lectura_ocupado AS (
    SELECT l.id, l.ruido_promedio, l.fecha_hora
    FROM lecturas_ruido l
    INNER JOIN nodo n ON n.id = l.dispositivo_id
    WHERE l.movimiento = TRUE
    ORDER BY l.ruido_promedio DESC, l.fecha_hora DESC
    LIMIT 1
),
lectura_vacio AS (
    SELECT l.id, l.ruido_promedio, l.fecha_hora
    FROM lecturas_ruido l
    INNER JOIN nodo n ON n.id = l.dispositivo_id
    WHERE l.movimiento = FALSE
    ORDER BY l.ruido_promedio DESC, l.fecha_hora DESC
    LIMIT 1
)
INSERT INTO alertas_ruido (dispositivo_id, lectura_id, tipo, mensaje, atendida, creada_en)
SELECT
    n.id,
    lo.id,
    'RUIDO_ALTO_OCUPADO',
    'Nivel de ruido elevado (' || lo.ruido_promedio || '/100) detectado en Biblioteca - Sala de estudio con ocupacion activa.',
    FALSE,
    lo.fecha_hora
FROM nodo n
INNER JOIN lectura_ocupado lo ON TRUE
WHERE NOT EXISTS (
    SELECT 1
    FROM alertas_ruido a
    WHERE a.dispositivo_id = n.id
)
UNION ALL
SELECT
    n.id,
    lv.id,
    'RUIDO_EXTERNO_VACIO',
    'Ruido externo inusual (' || lv.ruido_promedio || '/100) registrado en sala sin movimiento detectado por el sensor PIR.',
    TRUE,
    lv.fecha_hora
FROM nodo n
INNER JOIN lectura_vacio lv ON TRUE
WHERE NOT EXISTS (
    SELECT 1
    FROM alertas_ruido a
    WHERE a.dispositivo_id = n.id
);

COMMIT;
