# Mediciones reales del ESP32

## Prueba local sin PostgreSQL

En .env, conserva la clave IoT que coincide con el firmware y configura:

```ini
PORT=3000
USE_MOCK_DB=true
MOCK_SEED_DATA=false
```

El nodo ESP32-BIBLIO-01 se registra en memoria. El servidor inicia sin mediciones ni alertas ficticias; el simulador está deshabilitado. Las lecturas, eventos y configuraciones del nodo en memoria se pierden al reiniciar. Inicia con npm run dev y consulta node scripts/check-esp32.js en otra terminal.

## Instalación permanente en PostgreSQL

En una base nueva y vacía, ejecuta schema.sql y después registrar_esp32.sql. No ejecutes seed.sql: contiene mediciones y alertas de demostración. Ejemplo (sustituye los parámetros por los del servidor):

```sh
psql -h HOST -U USUARIO -d BASE -v ON_ERROR_STOP=1 -f sql/schema.sql
psql -h HOST -U USUARIO -d BASE -v ON_ERROR_STOP=1 -f sql/registrar_esp32.sql
```

En una base existente con el esquema anterior, respalda primero y aplica sql/migrations/001_eventos_cid.sql si aún no tiene eventos_cid. registrar_esp32.sql es idempotente y no sobrescribe la configuración existente.

Configura USE_MOCK_DB=false, MOCK_SEED_DATA=false, PGHOST, PGPORT, PGDATABASE, PGUSER y PGPASSWORD en .env. Conserva la clave IoT y actualiza SERVER_BASE_URL en el firmware a la dirección del servidor Node.js si cambió. No se requiere que el ESP32 se conecte directamente a PostgreSQL.

Si la base ya contiene datos de seed.sql, no se pueden identificar con certeza los registros históricos ficticios: no tienen una columna de origen. No borres las tablas ni las mediciones existentes sin identificar su procedencia. Para una puesta en marcha limpia, usa una base nueva dedicada a mediciones reales y conserva el respaldo de la anterior.

## Verificación
El monitor serial debe mostrar HTTP 201 y la terminal del servidor debe registrar la recepción del nodo. Ambas interfaces consultan las mismas lecturas almacenadas, automáticamente. La gráfica pública solo muestra registros dentro del horario de atención. El estado inicial sin mediciones es Sin datos; el historial real se construye a medida que llegan lecturas. No publicar datos de demostración como reales.

La simulación se habilita únicamente con USE_MOCK_DB=true y MOCK_SEED_DATA=true, para pruebas aisladas sin hardware.
