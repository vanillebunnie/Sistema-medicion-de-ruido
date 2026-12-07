# Administración del CID: credenciales y sincronización

## Acceso
En la primera autenticación se inicializa una cuenta con ADMIN_USER y ADMIN_PASS del .env. La cuenta se guarda en .cid-private/account.json (fuera de public), con hash scrypt, sal y versión de sesión. No se guardan nuevas contraseñas en texto plano. El directorio se excluye de Git. Las modificaciones desde Mi cuenta persisten al reiniciar Node.js y al cambiar de modo mock a PostgreSQL en el mismo servidor.

El archivo es específico de cada instalación; el nuevo servidor no hereda las credenciales de la Mac. Para producción, usa un directorio persistente privado (CID_ACCOUNT_DIR), permisos de acceso restringidos y respaldo seguro. No copies este archivo al directorio public ni a GitHub. Mantén JWT_SECRET e IOT_API_KEY únicos y aleatorios. Una vez inicializada la cuenta, cambiar ADMIN_USER o ADMIN_PASS en .env no cambia la cuenta existente. Eliminar el archivo restablecería el acceso inicial, por lo que no debe hacerse como parte de un despliegue normal. El mecanismo actual está pensado para una sola instancia de Node.js; si se despliegan varias instancias, se deberá migrar la cuenta y la limitación de intentos a un almacén compartido.

Al cambiar las credenciales se solicita la contraseña actual y se invalidan los JWT anteriores. Usa HTTPS antes de habilitar el acceso administrativo en una red no confiable. No se ha implementado MFA.

## Actualización de datos
La vista pública consulta cada 10 segundos y la administrativa cada 15 segundos. El ESP32 envía según intervalo_envio_seg (60 s por defecto). En modo mock, las lecturas de ejemplo se generan al inicio y cambian al insertar lecturas mediante el simulador, no se generan automáticamente cada vez que la página consulta. Los datos mock no se conservan al reiniciar. En producción deshabilita USE_MOCK_DB y configura PostgreSQL y el ESP32.

El aviso de simulación se retiró de la vista pública para el despliegue previsto. El modo de pruebas sigue visible en el administrador. No publiques las mediciones simuladas como reales.
