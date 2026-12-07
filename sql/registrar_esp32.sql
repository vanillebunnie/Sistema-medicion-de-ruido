-- Registro del ESP32 real, sin lecturas ni alertas de ejemplo.
-- Ejecutar después de schema.sql. No modifica la configuración de nodos existentes.
INSERT INTO dispositivos (codigo_nodo, nombre_ubicacion, descripcion)
VALUES ('ESP32-BIBLIO-01', 'CID - Sala principal',
        'Sensor de sonido KY-037 y sensor de movimiento HC-SR501.')
ON CONFLICT (codigo_nodo) DO NOTHING;
