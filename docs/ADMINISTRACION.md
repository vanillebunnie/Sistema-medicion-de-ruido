# Administración del CID: credenciales y sincronización

## Acceso
En la primera autenticación se inicializa una cuenta con ADMIN_USER y ADMIN_PASS del .env. La cuenta se guarda en .cid-private/account.json (fuera de public), con hash scrypt, sal y versión de sesión. No se guardan nuevas contraseñas en texto plano. El directorio se excluye de Git. Las modificaciones desde Mi cuenta persisten al reiniciar Node.js y al cambiar de modo mock a PostgreSQL en el mismo servidor.

El archivo es específico de cada instalación; el nuevo servidor no hereda las credenciales de la Mac. Para producción, usa un directorio persistente privado (CID_ACCOUNT_DIR), permisos de acceso restringidos y respaldo seguro. No copies este archivo al directorio public ni a GitHub. Mantén JWT_SECRET e IOT_API_KEY únicos y aleatorios. Una vez inicializada la cuenta, cambiar ADMIN_USER o ADMIN_PASS en .env no cambia la cuenta existente. Eliminar el archivo restablecería el acceso inicial, por lo que no debe hacerse como parte de un despliegue normal. El mecanismo actual está pensado para una sola instancia de Node.js; si se despliegan varias instancias, se deberá migrar la cuenta y la limitación de intentos a un almacén compartido.

Al cambiar las credenciales se solicita la contraseña actual y se invalidan los JWT anteriores. Usa HTTPS antes de habilitar el acceso administrativo en una red no confiable. No se ha implementado MFA.

## Actualización de datos
La vista pública consulta cada 10 segundos y la administrativa cada 15 segundos. El ESP32 envía según intervalo_envio_seg (60 s por defecto). En modo de almacenamiento temporal (USE_MOCK_DB=true), el servidor inicia sin mediciones ficticias por defecto y recibe lecturas del ESP32 por la API. Solo si MOCK_SEED_DATA=true explícitamente se generan datos de ejemplo y se habilita el simulador; no usar esa opción con hardware real. Las lecturas y eventos en memoria no se conservan al reiniciar. En producción configura USE_MOCK_DB=false y PostgreSQL. Consulta docs/DATOS_REALES.md.

El aviso de simulación se retiró de la vista pública para el despliegue previsto. El modo de pruebas sigue visible en el administrador. No publiques las mediciones simuladas como reales.
