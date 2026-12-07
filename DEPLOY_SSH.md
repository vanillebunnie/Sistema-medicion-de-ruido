# Guía de Despliegue por SSH — `monitor-ruido-iot`

Guía paso a paso para desplegar el backend Node.js + Express con PostgreSQL en un servidor Linux universitario **sin permisos `sudo`**, validar la API de forma remota y cargar el firmware definitivo al ESP32.

---

## 1. Verificaciones previas por SSH

Conéctate al servidor desde la terminal integrada de VS Code:

```bash
ssh USUARIO@IP_SERVIDOR
```

Una vez dentro del servidor, comprueba las versiones disponibles y si el puerto `3000` (o el puerto asignado por tu universidad) está libre:

```bash
node -v          # Recomendado: v18.x o superior (para fetch nativo en scripts/verify-deploy.js)
npm -v
psql --version
```

Verificar si el puerto `3000` está ocupado (si está ocupado, elige otro como `3005`, `8080`, etc. en tu `.env`):

```bash
ss -tlnp 2>/dev/null | grep :3000 || echo "Puerto 3000 libre (o restringido por permisos)"
```

Comprobación rápida adicional con Node.js (funciona siempre sin `sudo`):

```bash
node -e "const s=require('net').createServer();s.once('error',e=>console.log('OCUPADO:',e.code));s.listen(3000,()=>{console.log('PUERTO 3000 DISPONIBLE');s.close();});"
```

---

## 2. Subir el proyecto al servidor

Crea primero la carpeta destino en el servidor (si aún no existe):

```bash
ssh USUARIO@IP_SERVIDOR "mkdir -p ~/monitor-ruido-iot"
```

### Opción A: Subida directa con `rsync` (desde tu PC local en la raíz del proyecto)

Excluye `node_modules/`, `.env`, `*.log` y `firmware/` para subir solo el código limpio:

```bash
rsync -avz --delete \
  --exclude 'node_modules/' \
  --exclude '.env' \
  --exclude '*.log' \
  --exclude 'firmware/' \
  --exclude '.git/' \
  ./ USUARIO@IP_SERVIDOR:~/monitor-ruido-iot/
```

> Nota: al volver a desplegar cambios futuros con `rsync`, `--exclude '.env'` protege el archivo `.env` de producción en el servidor para que nunca sea sobrescrito ni eliminado.

### Opción B: Mediante Git (`git clone` / `git pull`)

En el servidor por SSH:

```bash
# Primera vez
git clone URL_DE_TU_REPOSITORIO.git ~/monitor-ruido-iot
cd ~/monitor-ruido-iot

# Actualizaciones posteriores
cd ~/monitor-ruido-iot
git pull origin main
```

---

## 3. Configurar el archivo `.env` de producción

En el servidor por SSH, entra a la carpeta del proyecto y crea el archivo `.env` a partir de la plantilla:

```bash
cd ~/monitor-ruido-iot
cp .env.example .env
nano .env
```

Edita los valores con las credenciales reales del servidor y cambia **`USE_MOCK_DB=false`**:

```env
# Servidor y modo PostgreSQL real
PORT=3000
USE_MOCK_DB=false

# Conexion real a PostgreSQL del servidor universitario
PGHOST=localhost
PGPORT=5432
PGDATABASE=monitor_ruido
PGUSER=TU_USUARIO_PG
PGPASSWORD=TU_PASSWORD_PG_REAL
# Descomenta la siguiente linea SOLO si tu PostgreSQL exige SSL:
# PGSSL=true

# Credenciales seguras del Panel de Administracion (/admin.html)
ADMIN_USER=admin
ADMIN_PASS=CAMBIA_ESTA_CONTRASENA_SEGURA
JWT_SECRET=GENERA_UNA_CLAVE_LARGA_ALEATORIA_DE_32_CARACTERES

# Clave compartida con el ESP32 (debe coincidir exactamente con IOT_API_KEY en el .ino)
IOT_API_KEY=CAMBIA_ESTA_API_KEY_DEL_ESP32
```

Protege los permisos del archivo `.env` para que otros usuarios del servidor compartido no puedan leer tus contraseñas:

```bash
chmod 600 .env
```

> Consejo: puedes generar cadenas aleatorias seguras en el mismo servidor con:
> `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

---

## 4. Crear tablas, vistas y registrar el nodo real en PostgreSQL

Ejecuta primero `sql/schema.sql` para crear las tablas (`dispositivos`, `lecturas_ruido`, `alertas_ruido`), los índices y las vistas (`vw_estado_ruido_actual`, `vw_estadisticas_ruido_horarias`, `vw_resumen_ruido_diario`):

```bash
psql -h localhost -p 5432 -U TU_USUARIO_PG -d monitor_ruido -f sql/schema.sql
```

### Producción limpia: insertar únicamente el nodo físico real `'ESP32-BIBLIO-01'`

Para producción real (sin lecturas ficticias), registra solo tu nodo físico ejecutando:

```bash
psql -h localhost -p 5432 -U TU_USUARIO_PG -d monitor_ruido -c "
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
) VALUES (
    'ESP32-BIBLIO-01',
    'Biblioteca - Sala de estudio',
    'Sala principal de estudio silencioso.',
    40,
    70,
    60,
    50,
    80,
    1800,
    TRUE
) ON CONFLICT (codigo_nodo) DO NOTHING;
"
```

### Opcional (solo para pruebas con datos ficticios): `sql/seed.sql`

> **`sql/seed.sql` es opcional.** Úsalo únicamente si deseas precargar 24 horas de lecturas sintéticas y 2 alertas de ejemplo para probar las gráficas antes de conectar el ESP32:
> ```bash
> psql -h localhost -p 5432 -U TU_USUARIO_PG -d monitor_ruido -f sql/seed.sql
> ```

Comprobación rápida de que el nodo existe:

```bash
psql -h localhost -p 5432 -U TU_USUARIO_PG -d monitor_ruido -c "SELECT id, codigo_nodo, nombre_ubicacion, activo FROM dispositivos;"
```

---

## 5. Instalar dependencias y arrancar el servidor sin `sudo`

Instala únicamente las dependencias de producción (todas son JavaScript puro, sin compilación nativa):

```bash
cd ~/monitor-ruido-iot
npm install --omit=dev
```

Haz una prueba rápida en primer plano para confirmar que arranca en modo `PostgreSQL`:

```bash
node src/server.js
```

Debes ver:

```text
[monitor-ruido-iot] Servidor escuchando en http://localhost:3000 | Modo BD: PostgreSQL
```

Detén la prueba con `Ctrl + C` y arráncalo de forma persistente para que siga activo al cerrar tu sesión SSH.

### Opción A (recomendada): `tmux`

```bash
# Crear sesión persistente llamada "monitor-ruido"
tmux new -s monitor-ruido
cd ~/monitor-ruido-iot
node src/server.js
```

- **Desconectarte dejando el servidor corriendo:** presiona `Ctrl + B` y luego `D`.
- **Volver a ver la consola y logs en vivo:**
  ```bash
  tmux attach -t monitor-ruido
  ```
- **Reiniciar tras subir cambios:** entra con `tmux attach -t monitor-ruido`, presiona `Ctrl + C` y vuelve a ejecutar `node src/server.js` (o `Ctrl + B`, `D` para salir).

### Opción B (alternativa si el servidor no tiene `tmux`): `nohup`

```bash
cd ~/monitor-ruido-iot
nohup node src/server.js > app.log 2>&1 &
echo $! > app.pid
```

- **Ver logs en tiempo real:**
  ```bash
  tail -f ~/monitor-ruido-iot/app.log
  ```
- **Verificar si el proceso sigue activo:**
  ```bash
  ps -fp $(cat ~/monitor-ruido-iot/app.pid)
  ```
- **Reiniciar el servidor:**
  ```bash
  cd ~/monitor-ruido-iot
  kill $(cat app.pid) 2>/dev/null || pkill -f "node src/server.js"
  nohup node src/server.js > app.log 2>&1 &
  echo $! > app.pid
  ```

---

## 6. Validación remota antes de conectar el ESP32 físico

Primero valida dentro del propio servidor (usa el `.env` de producción automáticamente):

```bash
cd ~/monitor-ruido-iot
node scripts/verify-deploy.js http://localhost:3000
```

Luego valida **desde tu computadora local** apuntando a la IP pública/universitaria del servidor (pasando las credenciales de producción si cambiaron respecto a tu `.env` local):

```bash
IOT_API_KEY="TU_API_KEY_PROD" ADMIN_USER="admin" ADMIN_PASS="TU_ADMIN_PASS_PROD" \
  node scripts/verify-deploy.js http://IP_SERVIDOR:3000
```

Debes obtener **4/4 pruebas `PASS`**:
1. `[PASS] 1. GET /api/health` con `modo_bd=postgresql`.
2. `[PASS] 2. GET /api/public/status` con tus zonas activas.
3. `[PASS] 3. POST /api/admin/login` devolviendo JWT.
4. `[PASS] 4. POST /api/lecturas` devolviendo `HTTP 201` y `config.intervalo_envio_seg`.

Finalmente, abre en tu navegador:
- **Vista de Usuario Común:** `http://IP_SERVIDOR:3000/`
- **Panel de Administración:** `http://IP_SERVIDOR:3000/admin.html`

---

## 7. Configuración y carga del firmware en Arduino IDE (`firmware/monitor_ruido_esp32.ino`)

### A. Preparar Arduino IDE

1. Abre **Arduino IDE** → **Gestor de Tarjetas (Boards Manager)** → busca e instala **`esp32`** de **Espressif Systems**.
2. Selecciona tu placa en **Herramientas → Placa → esp32** (ej. *ESP32 Dev Module* o *DOIT ESP32 DEVKIT V1*) y el puerto serial (`COMx` o `/dev/ttyUSB0`).
3. Abre **Gestor de Bibliotecas (Library Manager)** → busca e instala **`ArduinoJson`** de **Benoit Blanchon** (**versión 7.x**).

### B. Conexiones físicas (6 cables directos)

| Componente | Pin sensor | Pin ESP32 | Notas |
| :--- | :--- | :--- | :--- |
| **KY-037** (sonido) | `+` | `3V3` | Alimentación limpia 3.3 V |
| **KY-037** (sonido) | `G` | `GND` | Tierra común |
| **KY-037** (sonido) | `AO` | `GPIO 34` | Entrada ADC1 (compatible con Wi-Fi) |
| **KY-037** (sonido) | `DO` | *(sin conectar)* | No se utiliza |
| **HC-SR501** (PIR) | `VCC` | `5V` / `VIN` | Requiere 5 V para estabilidad |
| **HC-SR501** (PIR) | `GND` | `GND` | Tierra común |
| **HC-SR501** (PIR) | `OUT` | `GPIO 33` | Señal digital 3.3 V |

### C. Editar constantes y subir

Abre `firmware/monitor_ruido_esp32.ino` y actualiza únicamente el bloque superior:

```cpp
const char* WIFI_SSID       = "NOMBRE_DE_TU_WIFI_2_4GHZ";
const char* WIFI_PASS       = "CONTRASENA_DE_TU_WIFI";
const char* SERVER_BASE_URL = "http://IP_DEL_SERVIDOR:3000";
const char* IOT_API_KEY     = "LA_MISMA_API_KEY_DEL_ENV_DE_PRODUCCION";
const char* CODIGO_NODO     = "ESP32-BIBLIO-01";
```

Sube el sketch al ESP32 y abre el **Monitor Serial a `115200` baudios**:
- **LED azul (`GPIO 2`) parpadeo rápido:** conectando a Wi-Fi.
- **LED azul 1 destello corto:** lectura enviada con éxito (`HTTP 201`) y configuración sincronizada.
- **LED azul 3 destellos rápidos:** error de Wi-Fi o respuesta HTTP fallida (revisa el código de error en el Monitor Serial).
- Los primeros **60 segundos** verás avisos no bloqueantes de estabilización del PIR HC-SR501.

### D. Checklist de problemas comunes en redes de campus universitario

- **Red Wi-Fi 5 GHz:** el ESP32 clásico **solo soporta Wi-Fi 2.4 GHz (802.11 b/g/n)**. Si tu red es únicamente 5 GHz, usa la banda 2.4 GHz del campus o un punto de acceso / hotspot 2.4 GHz para pruebas.
- **Portales cautivos y WPA2-Enterprise (`eduroam`):** el firmware usa WPA2-Personal (`SSID` + contraseña simple). Si la red universitaria exige inicio de sesión en navegador (portal cautivo) o usuario+certificado (`eduroam`), el ESP32 no podrá completar el acceso a Internet/servidor; solicita acceso a la red IoT/laboratorio o usa un router/AP puente autorizado.
- **Firewall o aislamiento de clientes (AP Isolation):** si `verify-deploy.js` funciona dentro del servidor (`localhost:3000`) pero falla desde tu PC o desde el ESP32 con `Connection refused` o timeout (`HTTP -1`), verifica con el administrador de red que el puerto (`3000` o el asignado) esté abierto en el firewall hacia la subred del Wi-Fi y que no exista bloqueo de tráfico entre clientes inalámbricos y servidores internos.
- **Error `HTTP 401` en Monitor Serial:** `IOT_API_KEY` en el `.ino` no coincide exactamente con `IOT_API_KEY` en el `.env` del servidor.
- **Error `HTTP 404` en Monitor Serial:** `CODIGO_NODO` no fue insertado en la tabla `dispositivos` de PostgreSQL (revisa el Paso 4).
- **Lecturas siempre en `0%` o `100%`:** ajusta el potenciómetro azul del módulo KY-037 y calibra `pico_silencio_base` y `pico_ruido_fuerte` de forma remota desde `/admin.html` → **Dispositivos y Calibración** (el ESP32 aplicará el cambio en su siguiente envío sin volver a flashear).
