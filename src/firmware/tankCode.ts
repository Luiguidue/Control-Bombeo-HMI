/* Firmware del NODO TANQUE — ESP32 + HC-SR04 + SX1278 (LoRa 915 MHz) */

export const TANK_META = {
  name: "NODO TANQUE",
  board: "ESP32 DevKit v1 (WROOM-32)",
  role: "Sensor remoto de nivel y batería · transmisor LoRa",
  ide: "Arduino IDE / PlatformIO · placa “ESP32 Dev Module”",
  accent: "#3fd8cf",
  libs: [
    { name: "RadioLib 6.x", use: "Driver SX1278 LoRa (SPI)" },
    { name: "Arduino core ESP32", use: "ADC, deep-sleep, RTC" },
  ],
  flash: [
    "Conectar el ESP32 por USB y seleccionar placa “ESP32 Dev Module”.",
    "Instalar la librería RadioLib (Gestor de bibliotecas → “RadioLib”, J. Gromes).",
    "Crear carpeta tanque_nodo/ con tanque_nodo.ino y config.h (pega ambos archivos).",
    "Ajustar DIST_EMPTY_CM / DIST_FULL_CM midiendo el tanque real con una cinta.",
    "Compilar y subir. Al despertar transmite y vuelve a dormir (LED 2 parpadea).",
  ],
  wiring: [
    ["HC-SR04 VCC", "VIN (5 V)"],
    ["HC-SR04 GND", "GND"],
    ["HC-SR04 TRIG", "GPIO 5"],
    ["HC-SR04 ECHO", "GPIO 16 (divisor 1kΩ/2kΩ a 3.3 V)"],
    ["Batería +", "GPIO 34 vía divisor 2× (100kΩ/100kΩ)"],
    ["SX1278 SCK", "GPIO 14 (HSPI)"],
    ["SX1278 MISO", "GPIO 12"],
    ["SX1278 MOSI", "GPIO 13"],
    ["SX1278 NSS", "GPIO 15"],
    ["SX1278 RST", "GPIO 26"],
    ["SX1278 DIO0", "GPIO 33"],
  ],
};

export interface CodeFile {
  filename: string;
  language: string;
  note: string;
  code: string;
}

export const TANK_FILES: CodeFile[] = [
  {
    filename: "config.h",
    language: "C",
    note: "Pines, parámetros de radio, calibración del tanque y ciclo de sueño.",
    code: String.raw`/* =========================================================
 *  config.h — Nodo Tanque (ESP32 + HC-SR04 + SX1278)
 * ========================================================= */
#ifndef CONFIG_H
#define CONFIG_H

/* ---------- Identidad ---------- */
#define NODE_ID            0x01      /* ID del nodo tanque    */
#define PKT_MAGIC          0xAA      /* cabecera del paquete  */

/* ---------- Pines ESP32 ---------- */
#define TRIG_PIN           5         /* HC-SR04 TRIG          */
#define ECHO_PIN           16        /* HC-SR04 ECHO (3.3 V)  */
#define BAT_PIN            34        /* ADC batería (div 2x)  */
#define LED_PIN            2         /* LED integrado         */

/* ---------- SX1278 (bus HSPI) ---------- */
#define LORA_SCK           14
#define LORA_MISO          12
#define LORA_MOSI          13
#define LORA_NSS           15
#define LORA_RST           26
#define LORA_DIO0          33

/* ---------- Radio (debe coincidir con la estación) ---------- */
#define LORA_FREQ_MHZ      915.0
#define LORA_BW_KHZ        125.0
#define LORA_SF            9         /* spreading factor      */
#define LORA_CR            7         /* coding rate 4/7       */
#define LORA_TX_DBM        17        /* potencia de salida    */
#define LORA_SYNC          0x53      /* palabra de sincronía  */

/* ---------- Tanque (calibrar con cinta métrica) ---------- */
#define TANK_CAPACITY_L    200000UL  /* 200 000 L = 200 KL    */
#define DIST_EMPTY_CM      345.0f    /* distancia al fondo    */
#define DIST_FULL_CM       25.0f     /* distancia a nivel máx */

/* ---------- Medición ultrasónica (anti-errática) ---------- */
#define SAMPLES_MEDIAN     5         /* mediana de 5 disparos */
#define SAMPLE_GAP_MS      60        /* pausa entre disparos  */
#define MAX_VALID_CM       450.0f    /* descarta fuera de rango */

/* ---------- Batería ---------- */
#define BAT_DIVIDER        2.0f      /* divisor resistivo 2x  */

/* ---------- Ciclo de energía ---------- */
#define SLEEP_SECONDS      20ULL     /* deep-sleep entre envíos */
#define uS_TO_S            1000000ULL

#endif /* CONFIG_H */
`,
  },
  {
    filename: "tanque_nodo.ino",
    language: "C++",
    note: "Sketch principal: mide con mediana, arma el paquete con CRC16, transmite por LoRa y duerme.",
    code: String.raw`/* =========================================================
 *  tanque_nodo.ino — Estación de Bombeo Solar
 *  ESP32 + HC-SR04 + SX1278 · LoRa 915 MHz
 *
 *  Ciclo: despertar -> medir (mediana de 5) -> leer batería
 *         -> transmitir -> deep-sleep 20 s
 * ========================================================= */
#include <RadioLib.h>
#include <esp_sleep.h>
#include "config.h"

/* SX1278 sobre HSPI */
SPIClass hspi(HSPI);
SX1278 radio = new Module(LORA_NSS, LORA_DIO0, LORA_RST, RADIOLIB_NC, hspi);

/* Contador de tramas persistido en memoria RTC (sobrevive al sueño) */
RTC_DATA_ATTR uint32_t seqCounter = 0;

/* ---------- Paquete de telemetría ---------- */
struct __attribute__((packed)) TankPacket {
  uint8_t  magic;       /* 0xAA                          */
  uint8_t  node;        /* NODE_ID                       */
  uint32_t seq;         /* contador de envíos            */
  float    distanceCm;  /* última distancia válida       */
  float    levelPct;    /* nivel 0..100                  */
  float    batteryV;    /* tensión de batería            */
  uint16_t crc;         /* CRC16 de los campos previos   */
};

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, HIGH);

  initRadio();

  float distance = readUltrasonicMedian();
  float level    = distanceToLevel(distance);
  float battery  = readBatteryV();

  TankPacket pkt = {};
  pkt.magic      = PKT_MAGIC;
  pkt.node       = NODE_ID;
  pkt.seq        = ++seqCounter;
  pkt.distanceCm = distance;
  pkt.levelPct   = level;
  pkt.batteryV   = battery;
  pkt.crc        = crc16((const uint8_t*)&pkt, sizeof(pkt) - 2);

  bool ok = transmit(pkt);

  Serial.printf("nivel=%.1f%%  dist=%.0fcm  bat=%.2fV  tx=%s  seq=%lu\n",
                level, distance, battery, ok ? "OK" : "FALLO", pkt.seq);

  digitalWrite(LED_PIN, LOW);
  enterDeepSleep();
}

void loop() { /* nunca se ejecuta: se usa deep-sleep */ }

/* ---------- Radio ---------- */
void initRadio() {
  hspi.begin(LORA_SCK, LORA_MISO, LORA_MOSI, LORA_NSS);
  int state = radio.begin(LORA_FREQ_MHZ, LORA_BW_KHZ, LORA_SF, LORA_CR,
                          LORA_SYNC, LORA_TX_DBM);
  if (state != RADIOLIB_ERR_NONE) {
    Serial.printf("ERROR: SX1278 no responde (code %d)\n", state);
    while (true) { digitalWrite(LED_PIN, !digitalRead(LED_PIN)); delay(120); }
  }
  radio.setCRC(true);
}

bool transmit(const TankPacket& pkt) {
  /* 3 reintentos antes de rendirse */
  for (int i = 0; i < 3; i++) {
    int state = radio.transmit((const uint8_t*)&pkt, sizeof(pkt));
    if (state == RADIOLIB_ERR_NONE) return true;
    delay(40);
  }
  return false;
}

/* ---------- Ultrasonido con filtro de mediana ---------- */
float readUltrasonicMedian() {
  float buf[SAMPLES_MEDIAN];
  uint8_t valid = 0;

  for (uint8_t i = 0; i < SAMPLES_MEDIAN; i++) {
    float d = singlePing();
    if (d > 0.0f && d < MAX_VALID_CM) buf[valid++] = d;
    delay(SAMPLE_GAP_MS);
  }
  if (valid == 0) return DIST_EMPTY_CM;      /* sin eco: tratar como vacío */

  /* ordenar y tomar la mediana: descarta ecos erráticos */
  for (uint8_t i = 0; i < valid - 1; i++)
    for (uint8_t j = i + 1; j < valid; j++)
      if (buf[j] < buf[i]) { float t = buf[i]; buf[i] = buf[j]; buf[j] = t; }

  return buf[valid / 2];
}

float singlePing() {
  digitalWrite(TRIG_PIN, LOW);  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH); delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  unsigned long us = pulseIn(ECHO_PIN, HIGH, 30000UL); /* timeout 30 ms */
  if (us == 0) return -1.0f;
  return (float)us * 0.0343f / 2.0f;                  /* cm (v=343 m/s) */
}

/* ---------- Conversión distancia -> nivel ---------- */
float distanceToLevel(float d) {
  float span = DIST_EMPTY_CM - DIST_FULL_CM;
  float level = (DIST_EMPTY_CM - d) / span * 100.0f;
  if (level < 0.0f) level = 0.0f;
  if (level > 100.0f) level = 100.0f;
  return level;
}

/* ---------- Batería ---------- */
float readBatteryV() {
  uint32_t acc = 0;
  for (uint8_t i = 0; i < 16; i++) acc += analogRead(BAT_PIN);
  float v = (acc / 16.0f) * (3.3f / 4095.0f) * BAT_DIVIDER;
  return v;
}

/* ---------- CRC16 (CCITT, poly 0x1021) ---------- */
uint16_t crc16(const uint8_t* data, size_t len) {
  uint16_t crc = 0xFFFF;
  for (size_t i = 0; i < len; i++) {
    crc ^= (uint16_t)data[i] << 8;
    for (uint8_t b = 0; b < 8; b++)
      crc = (crc & 0x8000) ? (uint16_t)((crc << 1) ^ 0x1021) : (uint16_t)(crc << 1);
  }
  return crc;
}

/* ---------- Deep-sleep ---------- */
void enterDeepSleep() {
  esp_sleep_enable_timer_wakeup(SLEEP_SECONDS * uS_TO_S);
  esp_deep_sleep_start();
}
`,
  },
];
