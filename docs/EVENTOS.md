# Agenda del CID

La pestaña Eventos permite registrar y editar actividades, conservar borradores, publicar y cancelar. La vista pública consulta la agenda cada 10 segundos y muestra únicamente eventos publicados cuyo término aún no ha pasado. Los eventos en curso se distinguen de los próximos. Los datos se presentan en la hora local de Quintana Roo (UTC−05:00). El impacto sonoro es una estimación del encargado, no una predicción del sensor.

En modo MOCK los eventos se almacenan en memoria y se pierden al detener el servidor, al igual que las lecturas de prueba. No hay datos de eventos precargados.

Para una instalación nueva de PostgreSQL, ejecutar sql/schema.sql como parte de la instalación habitual. Para una base existente, aplicar únicamente la migración idempotente:

```sh
psql -h HOST -U USUARIO -d BASE_DE_DATOS -v ON_ERROR_STOP=1 -f sql/migrations/001_eventos_cid.sql
```

Sustituir HOST, USUARIO y BASE_DE_DATOS por los parámetros del servidor. No es necesario volver a ejecutar seed.sql ni borrar tablas o datos existentes. La cuenta de ejecución de la app debe disponer de permisos para consultar y modificar eventos_cid y utilizar su secuencia. La migración no crea eventos ficticios.

Endpoints: GET /api/public/eventos; GET, POST /api/admin/eventos; PUT /api/admin/eventos/:id; PATCH /api/admin/eventos/:id/cancelar. Las rutas administrativas requieren el JWT habitual.
