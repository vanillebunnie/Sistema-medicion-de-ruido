/*
 * =============================================================================
 * monitor-ruido-iot — Firmware ESP32 (KY-037 + HC-SR501)
 * =============================================================================
 *
 * REQUISITOS EN ARDUINO IDE:
 * 1. Gestor de Tarjetas (Boards Manager):
 *    - Instalar el paquete "esp32" de Espressif Systems.
 *    - Placa recomendada: "ESP32 Dev Module" o "DOIT ESP32 DEVKIT V1".
 * 2. Gestor de Bibliotecas (Library Manager):
 *    - Instalar "ArduinoJson" de Benoit Blanchon (version 7.x).
 *    - Las librerias <WiFi.h> y <HTTPClient.h> vienen incluidas con el paquete esp32.
 *
 * CONEXIONES FISICAS (6 cables directos, sin LCD ni LEDs externos):
 *   Sensor de sonido KY-037 (4 pines):
 *     - '+'  -> 3V3 (ESP32)
 *     - 'G'  -> GND (ESP32)
 *     - 'AO' -> GPIO 34 (ADC1, entrada analogica segura con Wi-Fi activo)
 *     - 'DO' -> Sin conectar
 *
 *   Sensor PIR HC-SR501 (3 pines):
 *     - 'VCC' -> 5V / VIN (ESP32)
 *     - 'GND' -> GND (ESP32)
 *     - 'OUT' -> GPIO 33 (salida digital 3.3V)
 *
 *   LED azul integrado del ESP32 (GPIO 2):
 *     - Parpadeo rapido continuo : conectando a Wi-Fi
 *     - 1 destello corto         : POST /api/lecturas exitoso (201 / 200)
 *     - 3 destellos rapidos      : fallo de Wi-Fi o error HTTP
 *
 * MONITOR SERIAL: 115200 baudios.
 * =============================================================================
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

// =============================================================================
// PARAMETROS CONFIGURABLES (editar antes de cargar al ESP32)
// =============================================================================
const char* WIFI_SSID       = "NOMBRE_DE_TU_WIFI_2_4GHZ";
const char* WIFI_PASS       = "CONTRASENA_DE_TU_WIFI";
const char* SERVER_BASE_URL = "http://IP_DEL_SERVIDOR:3000"; // Sin diagonal final
const char* IOT_API_KEY     = "esp32_clave_segura_2026";     // Debe coincidir con .env
const char* CODIGO_NODO     = "ESP32-BIBLIO-01";             // Debe existir en PostgreSQL

// =============================================================================
// PINES DE HARDWARE
// =============================================================================
constexpr uint8_t PIN_SONIDO_AO  = 34; // ADC1_CH6 (solo entrada, compatible con Wi-Fi)
constexpr uint8_t PIN_PIR_OUT    = 33; // Salida digital del HC-SR501
constexpr uint8_t PIN_LED_ESTADO = 2;  // LED azul integrado del ESP32

// =============================================================================
// CONFIGURACION REMOTA EN MEMORIA (valores iniciales por defecto)
// Se actualizan al arrancar via GET /api/iot/config/:codigo_nodo y tras cada POST
// =============================================================================
int intervaloEnvioSeg = 60;    // Rango valido: 5..3600 s
int ventanaMuestreoMs = 50;    // Rango valido: 20..500 ms
int umbralRuidoMedio  = 40;    // Rango valido: 0..99 %
int umbralRuidoAlto   = 70;    // Rango valido: 1..100 % (> umbralRuidoMedio)
int picoSilencioBase  = 80;    // Amplitud ADC pico a pico en silencio (>= 0)
int picoRuidoFuerte   = 1800;  // Amplitud ADC pico a pico fuerte (> picoSilencioBase)

// =============================================================================
// ACUMULADORES DE TELEMETRIA Y ESTADO DEL BUCLE
// =============================================================================
constexpr unsigned long TIEMPO_ESTABILIZACION_PIR_MS = 60000UL;
constexpr float HISTERESIS_PICO_PCT = 5.0f;

unsigned long tiempoArranqueMs      = 0;
unsigned long ultimoEnvioMs         = 0;
unsigned long ultimoAvisoPirMs      = 0;
bool pirEstabilizadoNotificado      = false;

double sumaRuidoPorcentaje          = 0.0;
unsigned long totalVentanasMuestra  = 0;
int ruidoMaximoIntervalo            = 0;
int picosRuidoIntervalo             = 0;
bool movimientoEnIntervalo          = false;
bool enEstadoPico                   = false; // Histeresis de -5% para conteo de picos

// =============================================================================
// INDICADORES VISUALES CON LED INTEGRADO (GPIO 2)
// =============================================================================
void destelloExito() {
  digitalWrite(PIN_LED_ESTADO, HIGH);
  delay(120);
  digitalWrite(PIN_LED_ESTADO, LOW);
}

void destelloError() {
  for (int i = 0; i < 3; i++) {
    digitalWrite(PIN_LED_ESTADO, HIGH);
    delay(80);
    digitalWrite(PIN_LED_ESTADO, LOW);
    if (i < 2) {
      delay(80);
    }
  }
}

// =============================================================================
// GESTION DE CONEXION WI-FI
// =============================================================================
bool conectarWiFi(unsigned long timeoutMs = 20000UL) {
  if (WiFi.status() == WL_CONNECTED) {
    return true;
  }

  Serial.print("[WiFi] Conectando a ");
  Serial.println(WIFI_SSID);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  unsigned long inicio = millis();
  bool ledEncendido = false;

  while (WiFi.status() != WL_CONNECTED && (millis() - inicio) < timeoutMs) {
    ledEncendido = !ledEncendido;
    digitalWrite(PIN_LED_ESTADO, ledEncendido ? HIGH : LOW);
    delay(150);
    Serial.print(".");
  }
  Serial.println();

  digitalWrite(PIN_LED_ESTADO, LOW);

  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("[WiFi] Conectado. IP local: ");
    Serial.println(WiFi.localIP());
    return true;
  }

  Serial.println("[WiFi] No se pudo conectar dentro del tiempo limite.");
  destelloError();
  return false;
}

// =============================================================================
// APLICAR CONFIGURACION REMOTA RECIBIDA DEL SERVIDOR
// =============================================================================
void aplicarConfigRemota(JsonObjectConst cfg) {
  if (cfg.isNull()) {
    return;
  }

  bool huboCambios = false;

  int nuevoIntervalo = cfg["intervalo_envio_seg"] | intervaloEnvioSeg;
  int nuevaVentana   = cfg["ventana_muestreo_ms"] | ventanaMuestreoMs;
  int nuevoMedio     = cfg["umbral_ruido_medio"]  | umbralRuidoMedio;
  int nuevoAlto      = cfg["umbral_ruido_alto"]   | umbralRuidoAlto;
  int nuevoBase      = cfg["pico_silencio_base"]  | picoSilencioBase;
  int nuevoFuerte    = cfg["pico_ruido_fuerte"]   | picoRuidoFuerte;

  if (nuevoIntervalo >= 5 && nuevoIntervalo <= 3600 && nuevoIntervalo != intervaloEnvioSeg) {
    Serial.printf("[Config] intervalo_envio_seg: %d -> %d s\n", intervaloEnvioSeg, nuevoIntervalo);
    intervaloEnvioSeg = nuevoIntervalo;
    huboCambios = true;
  }

  if (nuevaVentana >= 20 && nuevaVentana <= 500 && nuevaVentana != ventanaMuestreoMs) {
    Serial.printf("[Config] ventana_muestreo_ms: %d -> %d ms\n", ventanaMuestreoMs, nuevaVentana);
    ventanaMuestreoMs = nuevaVentana;
    huboCambios = true;
  }

  if (nuevoMedio >= 0 && nuevoMedio <= 99 && nuevoAlto >= 1 && nuevoAlto <= 100 && nuevoAlto > nuevoMedio) {
    if (nuevoMedio != umbralRuidoMedio) {
      Serial.printf("[Config] umbral_ruido_medio: %d -> %d %%\n", umbralRuidoMedio, nuevoMedio);
      umbralRuidoMedio = nuevoMedio;
      huboCambios = true;
    }
    if (nuevoAlto != umbralRuidoAlto) {
      Serial.printf("[Config] umbral_ruido_alto: %d -> %d %%\n", umbralRuidoAlto, nuevoAlto);
      umbralRuidoAlto = nuevoAlto;
      huboCambios = true;
    }
  }

  if (nuevoBase >= 0 && nuevoFuerte > nuevoBase && nuevoFuerte <= 4095) {
    if (nuevoBase != picoSilencioBase) {
      Serial.printf("[Config] pico_silencio_base: %d -> %d\n", picoSilencioBase, nuevoBase);
      picoSilencioBase = nuevoBase;
      huboCambios = true;
    }
    if (nuevoFuerte != picoRuidoFuerte) {
      Serial.printf("[Config] pico_ruido_fuerte: %d -> %d\n", picoRuidoFuerte, nuevoFuerte);
      picoRuidoFuerte = nuevoFuerte;
      huboCambios = true;
    }
  }

  if (huboCambios) {
    Serial.println("[Config] Parametros remotos actualizados en memoria.");
  }
}

// =============================================================================
// DESCARGAR CONFIGURACION INICIAL: GET /api/iot/config/:codigo_nodo
// =============================================================================
void descargarConfiguracionInicial() {
  if (WiFi.status() != WL_CONNECTED) {
    return;
  }

  String url = String(SERVER_BASE_URL) + "/api/iot/config/" + String(CODIGO_NODO);
  Serial.print("[Config] Consultando configuracion inicial en: ");
  Serial.println(url);

  HTTPClient http;
  http.setTimeout(8000);
  if (!http.begin(url)) {
    Serial.println("[Config] No se pudo inicializar HTTPClient.");
    destelloError();
    return;
  }

  http.addHeader("x-api-key", IOT_API_KEY);
  http.addHeader("Accept", "application/json");

  int httpCode = http.GET();
  if (httpCode == HTTP_CODE_OK) {
    String respuesta = http.getString();
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, respuesta);

    if (!err && doc["config"].is<JsonObject>()) {
      aplicarConfigRemota(doc["config"].as<JsonObjectConst>());
      Serial.printf(
        "[Config] Vigente -> intervalo=%ds, ventana=%dms, umbrales=%d/%d%%, ADC=%d..%d\n",
        intervaloEnvioSeg,
        ventanaMuestreoMs,
        umbralRuidoMedio,
        umbralRuidoAlto,
        picoSilencioBase,
        picoRuidoFuerte
      );
    } else {
      Serial.print("[Config] Error al parsear JSON de configuracion: ");
      Serial.println(err.c_str());
    }
  } else {
    Serial.printf("[Config] Fallo GET config (HTTP %d). Se usaran valores por defecto.\n", httpCode);
    destelloError();
  }

  http.end();
}

// =============================================================================
// MUESTREO DE VENTANA DE SONIDO (KY-037) Y LECTURA PIR (HC-SR501)
// =============================================================================
void muestrearVentana() {
  int valorMin = 4095;
  int valorMax = 0;

  unsigned long inicioVentana = millis();
  while ((millis() - inicioVentana) < static_cast<unsigned long>(ventanaMuestreoMs)) {
    int lecturaAdc = analogRead(PIN_SONIDO_AO);
    if (lecturaAdc < valorMin) valorMin = lecturaAdc;
    if (lecturaAdc > valorMax) valorMax = lecturaAdc;

    if (digitalRead(PIN_PIR_OUT) == HIGH) {
      movimientoEnIntervalo = true;
    }

    yield(); // Evita disparo del watchdog si ventanaMuestreoMs es alta
  }

  int amplitudPicoAPico = valorMax - valorMin;
  float rangoCalibracion = static_cast<float>(picoRuidoFuerte - picoSilencioBase);
  float nivelPorcentaje = 0.0f;

  if (rangoCalibracion > 0.0f) {
    nivelPorcentaje = (static_cast<float>(amplitudPicoAPico - picoSilencioBase) * 100.0f) / rangoCalibracion;
  }
  nivelPorcentaje = constrain(nivelPorcentaje, 0.0f, 100.0f);

  sumaRuidoPorcentaje += static_cast<double>(nivelPorcentaje);
  totalVentanasMuestra++;

  int nivelEntero = static_cast<int>(roundf(nivelPorcentaje));
  if (nivelEntero > ruidoMaximoIntervalo) {
    ruidoMaximoIntervalo = nivelEntero;
  }

  // Conteo de picos con histeresis de -5% para evitar multiples conteos del mismo evento
  float umbralReinicio = static_cast<float>(umbralRuidoAlto) - HISTERESIS_PICO_PCT;
  if (umbralReinicio < 0.0f) {
    umbralReinicio = 0.0f;
  }

  if (!enEstadoPico && nivelPorcentaje >= static_cast<float>(umbralRuidoAlto)) {
    picosRuidoIntervalo++;
    enEstadoPico = true;
  } else if (enEstadoPico && nivelPorcentaje <= umbralReinicio) {
    enEstadoPico = false;
  }
}

void reiniciarAcumuladores() {
  sumaRuidoPorcentaje  = 0.0;
  totalVentanasMuestra = 0;
  ruidoMaximoIntervalo = 0;
  picosRuidoIntervalo  = 0;
  movimientoEnIntervalo = (digitalRead(PIN_PIR_OUT) == HIGH);
}

// =============================================================================
// ENVIO DE TELEMETRIA: POST /api/lecturas
// =============================================================================
void enviarLecturaAlServidor() {
  if (totalVentanasMuestra == 0) {
    return;
  }

  // Verificar Wi-Fi y reconectar automaticamente si se perdio la conexion
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[WiFi] Conexion perdida. Intentando reconectar...");
    if (!conectarWiFi(15000UL)) {
      Serial.println("[HTTP] Envio omitido por falta de Wi-Fi.");
      reiniciarAcumuladores();
      return;
    }
  }

  float ruidoPromedio = static_cast<float>(sumaRuidoPorcentaje / static_cast<double>(totalVentanasMuestra));
  ruidoPromedio = constrain(roundf(ruidoPromedio * 100.0f) / 100.0f, 0.0f, 100.0f);
  int ruidoMaximo = constrain(ruidoMaximoIntervalo, 0, 100);
  int picos = picosRuidoIntervalo < 0 ? 0 : picosRuidoIntervalo;
  bool movimiento = movimientoEnIntervalo;

  // Construir payload JSON exacto esperado por src/routes/iot.js
  JsonDocument payloadDoc;
  payloadDoc["codigo_nodo"]    = CODIGO_NODO;
  payloadDoc["ruido_promedio"] = ruidoPromedio;
  payloadDoc["ruido_maximo"]   = ruidoMaximo;
  payloadDoc["picos_ruido"]    = picos;
  payloadDoc["movimiento"]     = movimiento;

  String cuerpoJson;
  serializeJson(payloadDoc, cuerpoJson);

  String url = String(SERVER_BASE_URL) + "/api/lecturas";
  Serial.print("[HTTP] POST ");
  Serial.print(url);
  Serial.print(" -> ");
  Serial.println(cuerpoJson);

  HTTPClient http;
  http.setTimeout(8000);

  if (!http.begin(url)) {
    Serial.println("[HTTP] Error al inicializar la conexion HTTP.");
    destelloError();
    reiniciarAcumuladores();
    return;
  }

  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-api-key", IOT_API_KEY);

  int httpCode = http.POST(cuerpoJson);

  if (httpCode == HTTP_CODE_CREATED || httpCode == HTTP_CODE_OK) {
    String respuesta = http.getString();
    Serial.printf("[HTTP] Envio exitoso (HTTP %d).\n", httpCode);
    destelloExito();

    // Leer configuracion vigente devuelta por el backend y aplicarla en memoria
    JsonDocument respDoc;
    DeserializationError err = deserializeJson(respDoc, respuesta);
    if (!err) {
      if (respDoc["config"].is<JsonObject>()) {
        aplicarConfigRemota(respDoc["config"].as<JsonObjectConst>());
      }
      if (!respDoc["alerta_generada"].isNull() && respDoc["alerta_generada"]["tipo"].is<const char*>()) {
        Serial.print("[Alerta] El servidor registro una alerta: ");
        Serial.println(respDoc["alerta_generada"]["tipo"].as<const char*>());
      }
    } else {
      Serial.print("[HTTP] Advertencia: no se pudo parsear JSON de respuesta: ");
      Serial.println(err.c_str());
    }
  } else {
    Serial.printf("[HTTP] Error al enviar lectura (codigo %d): %s\n",
                  httpCode,
                  http.errorToString(httpCode).c_str());
    String cuerpoError = http.getString();
    if (cuerpoError.length() > 0) {
      Serial.print("[HTTP] Detalle servidor: ");
      Serial.println(cuerpoError);
    }
    destelloError();
  }

  http.end();
  reiniciarAcumuladores();
}

// =============================================================================
// AVISO NO BLOQUEANTE DE ESTABILIZACION DEL SENSOR PIR (PRIMEROS 60 SEGUNDOS)
// =============================================================================
void verificarEstabilizacionPir() {
  if (pirEstabilizadoNotificado) {
    return;
  }

  unsigned long transcurrido = millis() - tiempoArranqueMs;
  if (transcurrido >= TIEMPO_ESTABILIZACION_PIR_MS) {
    pirEstabilizadoNotificado = true;
    Serial.println("[PIR] Sensor HC-SR501 estabilizado (60s completados). Lecturas de movimiento confiables.");
    return;
  }

  if ((millis() - ultimoAvisoPirMs) >= 15000UL) {
    ultimoAvisoPirMs = millis();
    unsigned long restantes = (TIEMPO_ESTABILIZACION_PIR_MS - transcurrido + 999UL) / 1000UL;
    Serial.printf("[PIR] Estabilizando sensor HC-SR501... restan ~%lu s (el muestreo continua activo).\n", restantes);
  }
}

// =============================================================================
// SETUP Y LOOP PRINCIPAL
// =============================================================================
void setup() {
  Serial.begin(115200);
  delay(300);

  Serial.println();
  Serial.println("====================================================");
  Serial.println("  monitor-ruido-iot — Nodo ESP32 (KY-037 + HC-SR501)");
  Serial.println("====================================================");
  Serial.print("Codigo de nodo: ");
  Serial.println(CODIGO_NODO);

  pinMode(PIN_LED_ESTADO, OUTPUT);
  digitalWrite(PIN_LED_ESTADO, LOW);

  pinMode(PIN_PIR_OUT, INPUT);
  pinMode(PIN_SONIDO_AO, INPUT);

  // Configurar ADC de 12 bits (0..4095) con atenuacion 11 dB (~0 a 3.3 V)
  analogReadResolution(12);
  analogSetAttenuation(ADC_11db);

  tiempoArranqueMs = millis();
  ultimoAvisoPirMs = tiempoArranqueMs;
  Serial.println("[PIR] Aviso: el sensor HC-SR501 requiere ~60 s de estabilizacion inicial (no bloqueante).");

  if (conectarWiFi()) {
    descargarConfiguracionInicial();
  }

  ultimoEnvioMs = millis();
  reiniciarAcumuladores();
}

void loop() {
  verificarEstabilizacionPir();
  muestrearVentana();

  unsigned long intervaloMs = static_cast<unsigned long>(intervaloEnvioSeg) * 1000UL;
  if ((millis() - ultimoEnvioMs) >= intervaloMs) {
    ultimoEnvioMs = millis();
    enviarLecturaAlServidor();
  }
}
