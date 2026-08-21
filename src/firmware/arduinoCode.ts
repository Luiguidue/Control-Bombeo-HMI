/* Sketches listos para ARDUINO IDE 2.x (carpeta = nombre del .ino) */
import type { CodeFile } from "./tankCode";

/* ============================================================
 * SKETCH 1 — NODO TANQUE (ESP32 DevKit + HC-SR04 + SX1278)
 * Reutiliza los archivos Arduino originales sin cambios.
 * ============================================================ */

/* ============================================================
 * SKETCH 2 — ESTACIÓN DE BOMBEO (Waveshare ESP32-S3-Touch-LCD-5)
 * Versión Arduino del firmware HMI + maestro Modbus + LoRa.
 * ============================================================ */

export const STATION_ARDUINO_FILES: CodeFile[] = [
  {
    filename: "estacion_bombeo.ino",
    language: "C++",
    note: "Sketch principal: tareas Modbus y AUTO, UI LVGL, persistencia de modo en NVS.",
    code: String.raw`/* =========================================================
 *  estacion_bombeo.ino  —  ARDUINO IDE 2.x
 *  Waveshare ESP32-S3-Touch-LCD-5 (800x480, GT911)
 *
 *  HMI tactil + MAESTRO Modbus RTU hacia INVT GD100-011G-4
 *  + enlace LoRa con el nodo tanque + mando LOCAL de respaldo.
 *
 *  IMPORTANTE: este sketch se apoya en los drivers de la demo
 *  oficial de Waveshare (esp_lcd_init / esp_lcd_touch_init).
 *  Ver instrucciones en la pestana LEEME.txt.
 * ========================================================= */
#include <lvgl.h>
#include <Preferences.h>

#include "config.h"
#include "crc16.h"
#include "modbus_rtu.h"
#include "invt.h"
#include "lora_link.h"
#include "ui.h"

/* Provenientes de la demo Waveshare (copiar a esta carpeta) */
extern "C" {
#include "esp_lcd_init.h"
#include "esp_lcd_touch_init.h"
}

/* ---------- estado compartido (tareas -> UI) ---------- */
static InvtData      invt     = { 0, 0, 0, 0, 0, false };
static volatile bool invt_ok  = false;
static volatile bool pump_run = false;
static volatile float level_pct = 0.0f;
static volatile bool node_ok  = false;
static control_mode_t g_mode  = MODE_REMOTO;

/* ---------- comandos pendientes (UI -> tarea Modbus) ---------- */
static volatile int   cmd_run  = -1;    /* -1 nada · 1 marcha · 0 paro */
static volatile float cmd_freq = -1.0f;

static Preferences prefs;

/* ---------- API que usa ui.h (botones de la pantalla) ---------- */
void station_request_mode(control_mode_t m) {
  g_mode = m;
  prefs.putUChar("mode", (uint8_t)m);     /* sobrevive a reinicios */
  Serial.printf("[HMI] modo -> %s\n", m == MODE_LOCAL ? "LOCAL" : "REMOTO");
}

void station_request_run(bool run) { cmd_run = run ? 1 : 0; }

void station_request_freq(float hz) { cmd_freq = hz; }

/* =========================================================
 *  TAREA: maestro Modbus (poll 1 s + comandos pendientes)
 * ========================================================= */
static void modbus_task(void*) {
  for (;;) {
    if (invt_read(&invt)) { invt_ok = true; pump_run = invt.running; }
    else                  { invt_ok = false; }

    if (cmd_freq > 0.0f) {
      float f = cmd_freq; cmd_freq = -1.0f;
      if (invt_set_freq(f))
        Serial.printf("[MB] referencia %.0f Hz escrita (reg 0x2001)\n", f);
      else
        Serial.println("[MB] fallo escritura de frecuencia");
    }
    if (cmd_run >= 0) {
      bool r = (cmd_run == 1); cmd_run = -1;
      if (invt_set_running(r))
        Serial.printf("[MB] bomba -> %s (reg 0x2000)\n", r ? "MARCHA" : "PARO");
      else
        Serial.println("[MB] fallo comando marcha/paro");
    }
    vTaskDelay(pdMS_TO_TICKS(1000));
  }
}

/* =========================================================
 *  TAREA: logica AUTO por histéresis (solo modo REMOTO)
 * ========================================================= */
static void control_task(void*) {
  for (;;) {
    TankPacket p;
    if (lora_get_packet(&p)) {
      level_pct = p.levelPct;
      Serial.printf("[LoRa] nodo %d seq=%lu nivel=%.1f%% dist=%.0fcm bat=%.2fV\n",
                    p.node, (unsigned long)p.seq, p.levelPct, p.distanceCm, p.batteryV);
    }
    node_ok = lora_node_alive();

    /* AUTO: requiere mando remoto, nodo vivo y variador en linea */
    if (g_mode == MODE_REMOTO && node_ok && invt_ok) {
      bool run = invt.running;
      if (!run && level_pct <= AUTO_START_PCT && invt.bus_v > VDC_MIN_RUN) {
        Serial.printf("[AUTO] ARRANQUE: nivel %.1f%% <= %.0f%% · Vdc %.0fV\n",
                      level_pct, AUTO_START_PCT, invt.bus_v);
        invt_set_running(true);
      } else if (run && (level_pct >= AUTO_STOP_PCT || invt.bus_v < VDC_MIN_STOP)) {
        Serial.printf("[AUTO] PARO: nivel %.1f%% / Vdc %.0fV\n", level_pct, invt.bus_v);
        invt_set_running(false);
      }
    }
    vTaskDelay(pdMS_TO_TICKS(2000));
  }
}

/* ========================================================= */
void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("[BOOT] Estacion de bombeo — HMI Waveshare ESP32-S3");

  prefs.begin("invt_hmi", false);
  g_mode = (control_mode_t)prefs.getUChar("mode", (uint8_t)MODE_REMOTO);
  Serial.printf("[BOOT] modo restaurado: %s\n",
                g_mode == MODE_LOCAL ? "LOCAL" : "REMOTO");

  /* Pantalla RGB 800x480 + touch GT911 + puerto LVGL (demo Waveshare) */
  esp_lcd_init();
  esp_lcd_touch_init();

  /* Perifericos de campo */
  mb_begin();
  if (lora_begin()) Serial.println("[BOOT] LoRa 915 MHz OK (SF9/125k)");
  else              Serial.println("[BOOT] ERROR: radio LoRa no responde");

  /* Interfaz tactil */
  app_ui_build();
  app_ui_set_mode(g_mode);

  /* Tareas de campo en nucleo 0; LVGL corre en loop() (nucleo 1) */
  xTaskCreatePinnedToCore(modbus_task,  "mb",  4096, NULL, 5, NULL, 0);
  xTaskCreatePinnedToCore(control_task, "ctl", 4096, NULL, 4, NULL, 0);
}

void loop() {
  lv_timer_handler();   /* atiende animaciones y eventos tactiles */
  app_ui_refresh(&invt, invt_ok, level_pct, node_ok, g_mode, pump_run);
  delay(5);
}
`,
  },
  {
    filename: "config.h",
    language: "C",
    note: "Mapa de registros del GD100, pines RS485/LoRa, umbrales AUTO y paquete del nodo.",
    code: String.raw`/* =========================================================
 *  config.h — Estacion de bombeo (sketch Arduino IDE)
 * ========================================================= */
#ifndef CONFIG_H
#define CONFIG_H

#include <Arduino.h>

/* ---------- Modbus RTU -> INVT GD100-011G-4-PV ---------- */
#define MB_UART        Serial1       /* UART1 del ESP32-S3  */
#define MB_TX_PIN      17            /* DI del MAX3485      */
#define MB_RX_PIN      18            /* RO del MAX3485      */
#define MB_RTS_PIN     21            /* DE+RE (half-duplex) */
#define MB_BAUD        9600
#define MB_SLAVE_ID    0x01
#define MB_TIMEOUT_MS  800

/* ---- Mapa de registros del GD100 ----
 *  VERIFICAR contra el manual Modbus de su unidad
 *  (Goodrive100: la zona puede variar segun firmware)      */
#define REG_OUT_FREQ   0x3000        /* x0.01 Hz            */
#define REG_BUS_VOLT   0x3001        /* x0.1  V             */
#define REG_OUT_VOLT   0x3002        /* x1    V             */
#define REG_OUT_CURR   0x3003        /* x0.1  A             */
#define REG_OUT_POWER  0x3004        /* x0.1  kW            */
#define REG_RUN_STATE  0x3006        /* 1 = en marcha       */
#define REG_CONTROL    0x2000        /* 1=marcha  0=paro    */
#define REG_FREQ_REF   0x2001        /* x0.01 Hz            */

/* ---------- LoRa SX1278 (header de expansion) ----------
 *  HSPI del ESP32-S3: SCK 36 · MOSI 35 · MISO 37           */
#define LORA_SCK       36
#define LORA_MISO      37
#define LORA_MOSI      35
#define LORA_NSS       34
#define LORA_RST       33
#define LORA_DIO0      38
#define LORA_FREQ_MHZ  915.0         /* debe coincidir con el nodo */
#define LORA_BW_KHZ    125.0
#define LORA_SF        9
#define LORA_CR        7
#define LORA_TX_DBM    17
#define LORA_SYNC      0x53

#define TANK_NODE_ID   0x01          /* ID del nodo tanque  */
#define NODE_TIMEOUT_S 45            /* nodo "caido" sin RX */

/* ---------- Tanque y logica AUTO ---------- */
#define TANK_CAPACITY_L  200000UL    /* 200 000 L = 200 KL  */
#define AUTO_START_PCT   32.0f       /* arranque nivel <=   */
#define AUTO_STOP_PCT    92.0f       /* paro    nivel >=    */
#define VDC_MIN_RUN      380.0f      /* Vdc minimo p/arrancar */
#define VDC_MIN_STOP     340.0f      /* paro por Vdc bajo   */

/* Paquete del nodo tanque — DEBE coincidir con tanque_nodo.ino */
#define PKT_MAGIC 0xAA
struct __attribute__((packed)) TankPacket {
  uint8_t  magic;       /* 0xAA                          */
  uint8_t  node;        /* TANK_NODE_ID                  */
  uint32_t seq;         /* contador de envios            */
  float    distanceCm;  /* distancia sensor -> superficie*/
  float    levelPct;    /* nivel 0..100                  */
  float    batteryV;    /* tension bateria del nodo      */
  uint16_t crc;         /* CRC16-CCITT de lo anterior    */
};

typedef enum { MODE_REMOTO = 0, MODE_LOCAL = 1 } control_mode_t;

#endif /* CONFIG_H */
`,
  },
  {
    filename: "crc16.h",
    language: "C",
    note: "CRC16-CCITT idéntico al del nodo para validar los paquetes recibidos.",
    code: String.raw`/* =========================================================
 *  crc16.h — CRC16-CCITT (polinomio 0x1021)
 *  Mismo algoritmo que el nodo tanque: permite validar la
 *  integridad de cada paquete recibido por LoRa.
 * ========================================================= */
#ifndef CRC16_H
#define CRC16_H

#include <stdint.h>
#include <stddef.h>

static uint16_t crc16_ccitt(const uint8_t* data, size_t len) {
  uint16_t crc = 0xFFFF;
  for (size_t i = 0; i < len; i++) {
    crc ^= (uint16_t)data[i] << 8;
    for (uint8_t b = 0; b < 8; b++)
      crc = (crc & 0x8000) ? (uint16_t)((crc << 1) ^ 0x1021)
                           : (uint16_t)(crc << 1);
  }
  return crc;
}

#endif /* CRC16_H */
`,
  },
  {
    filename: "modbus_rtu.h",
    language: "C",
    note: "Maestro Modbus RTU minimalista sobre Serial1 con control DE/RE del MAX3485.",
    code: String.raw`/* =========================================================
 *  modbus_rtu.h — Maestro Modbus RTU (Arduino)
 *  FC 0x03 lectura de holding · FC 0x06 escritura simple
 *  Transceiver MAX3485 half-duplex controlado por MB_RTS_PIN
 * ========================================================= */
#ifndef MODBUS_RTU_H
#define MODBUS_RTU_H

#include "config.h"

/* CRC16 Modbus (polinomio reflejado 0xA001) */
static uint16_t mb_crc(const uint8_t* p, int n) {
  uint16_t crc = 0xFFFF;
  for (int i = 0; i < n; i++) {
    crc ^= p[i];
    for (int b = 0; b < 8; b++)
      crc = (crc & 0x0001) ? (uint16_t)((crc >> 1) ^ 0xA001)
                           : (uint16_t)(crc >> 1);
  }
  return crc;
}

static void mb_begin(void) {
  pinMode(MB_RTS_PIN, OUTPUT);
  digitalWrite(MB_RTS_PIN, LOW);          /* linea en recepcion */
  MB_UART.begin(MB_BAUD, SERIAL_8N1, MB_RX_PIN, MB_TX_PIN);
}

/* Envia peticion y espera la respuesta completa (con timeout) */
static int mb_exchange(const uint8_t* req, int reqLen,
                       uint8_t* resp, int respLen) {
  while (MB_UART.available()) MB_UART.read();   /* vaciar RX */

  digitalWrite(MB_RTS_PIN, HIGH);               /* TX enable */
  MB_UART.write(req, reqLen);
  MB_UART.flush();                              /* fin de TX */
  digitalWrite(MB_RTS_PIN, LOW);                /* RX enable */

  int len = 0;
  unsigned long t0 = millis();
  while (len < respLen && (millis() - t0) < MB_TIMEOUT_MS) {
    if (MB_UART.available()) resp[len++] = MB_UART.read();
  }
  return len;
}

/* FC 0x03: leer n registros desde reg (big-endian) */
static bool mb_read(uint8_t slave, uint16_t reg, uint8_t n, uint16_t* out) {
  uint8_t req[8];
  req[0] = slave; req[1] = 0x03;
  req[2] = reg >> 8; req[3] = reg & 0xFF;
  req[4] = 0x00;   req[5] = n;
  uint16_t c = mb_crc(req, 6);
  req[6] = c & 0xFF; req[7] = c >> 8;

  uint8_t resp[5 + 2 * 32];
  int len = mb_exchange(req, 8, resp, 5 + 2 * (int)n);
  if (len != 5 + 2 * (int)n)     return false;  /* timeout/eco corto */
  if (resp[0] != slave)          return false;
  if (resp[1] & 0x80)            return false;  /* excepcion Modbus  */
  if (resp[2] != 2 * n)          return false;
  uint16_t c2 = mb_crc(resp, len - 2);
  if (resp[len - 2] != (c2 & 0xFF) || resp[len - 1] != (c2 >> 8)) return false;

  for (int i = 0; i < n; i++)
    out[i] = (uint16_t)((resp[3 + 2 * i] << 8) | resp[4 + 2 * i]);
  return true;
}

/* FC 0x06: escribir un registro (el esclavo hace eco identico) */
static bool mb_write(uint8_t slave, uint16_t reg, uint16_t val) {
  uint8_t req[8];
  req[0] = slave; req[1] = 0x06;
  req[2] = reg >> 8; req[3] = reg & 0xFF;
  req[4] = val >> 8; req[5] = val & 0xFF;
  uint16_t c = mb_crc(req, 6);
  req[6] = c & 0xFF; req[7] = c >> 8;

  uint8_t resp[8];
  int len = mb_exchange(req, 8, resp, 8);
  if (len != 8) return false;
  return memcmp(req, resp, 8) == 0;       /* eco byte a byte */
}

#endif /* MODBUS_RTU_H */
`,
  },
  {
    filename: "invt.h",
    language: "C",
    note: "Telemetría y mando del INVT GD100 con escalas de registro aplicadas.",
    code: String.raw`/* =========================================================
 *  invt.h — Driver del variador INVT Goodrive100
 *  Lectura 0x3000..0x3006 (telemetria) · escritura 0x2000/0x2001
 * ========================================================= */
#ifndef INVT_H
#define INVT_H

#include "modbus_rtu.h"

typedef struct {
  float freq_hz;      /* frecuencia de salida           */
  float bus_v;        /* tension bus DC (array solar)   */
  float out_v;        /* tension AC de salida           */
  float curr_a;       /* corriente de salida            */
  float power_kw;     /* potencia entregada al motor    */
  bool  running;      /* estado de marcha               */
} InvtData;

/* Lee los 7 registros 0x3000..0x3006 en una sola trama */
static bool invt_read(InvtData* d) {
  uint16_t r[7];
  if (!mb_read(MB_SLAVE_ID, REG_OUT_FREQ, 7, r)) return false;

  d->freq_hz  = r[0] * 0.01f;          /* 5000 -> 50.00 Hz */
  d->bus_v    = r[1] * 0.1f;           /* 5920 -> 592.0 V  */
  d->out_v    = (float)r[2];
  d->curr_a   = r[3] * 0.1f;           /* 154  -> 15.4 A   */
  d->power_kw = r[4] * 0.1f;           /* 75   -> 7.5 kW   */
  d->running  = (r[6] != 0);
  return true;
}

/* Marcha / paro del motor (registro de control 0x2000) */
static bool invt_set_running(bool on) {
  return mb_write(MB_SLAVE_ID, REG_CONTROL, on ? 0x0001 : 0x0000);
}

/* Referencia de frecuencia 10..50 Hz (registro 0x2001, x0.01) */
static bool invt_set_freq(float hz) {
  if (hz < 10.0f) hz = 10.0f;
  if (hz > 50.0f) hz = 50.0f;
  return mb_write(MB_SLAVE_ID, REG_FREQ_REF, (uint16_t)(hz * 100.0f));
}

#endif /* INVT_H */
`,
  },
  {
    filename: "lora_link.h",
    language: "C",
    note: "Recepción LoRa asíncrona (DIO0 + tarea FreeRTOS), validación CRC y watchdog de nodo.",
    code: String.raw`/* =========================================================
 *  lora_link.h — Enlace LoRa con el nodo tanque (RadioLib)
 *  SX1278 sobre HSPI · recepcion por interrupcion DIO0
 * ========================================================= */
#ifndef LORA_LINK_H
#define LORA_LINK_H

#include <RadioLib.h>
#include "config.h"
#include "crc16.h"

static SPIClass loraSPI(HSPI);
static SX1278 loraRadio = new Module(LORA_NSS, LORA_DIO0, LORA_RST,
                                     RADIOLIB_NC, loraSPI);

static volatile bool loraIrq     = false;
static TankPacket    lastPacket  = {};
static volatile bool packetFresh = false;
static unsigned long lastRxMs    = 0;

static void ARDUINO_ISR_ATTR onLoraIrq(void) { loraIrq = true; }

/* Tarea: vacia la FIFO cada vez que DIO0 senala paquete completo */
static void loraRxTask(void*) {
  uint8_t buf[sizeof(TankPacket) + 8];
  for (;;) {
    if (loraIrq) {
      loraIrq = false;
      int state = loraRadio.readData(buf, sizeof(TankPacket));
      if (state == RADIOLIB_ERR_NONE) {
        TankPacket p;
        memcpy(&p, buf, sizeof(p));
        bool crcOk = (crc16_ccitt((const uint8_t*)&p, sizeof(p) - 2) == p.crc);
        if (p.magic == PKT_MAGIC && p.node == TANK_NODE_ID && crcOk) {
          lastPacket  = p;
          packetFresh = true;
          lastRxMs    = millis();
        } else {
          Serial.println("[LoRa] paquete descartado (CRC/ID invalido)");
        }
      }
      loraRadio.receive();              /* rearme de recepcion */
    }
    vTaskDelay(pdMS_TO_TICKS(2));
  }
}

static bool lora_begin(void) {
  loraSPI.begin(LORA_SCK, LORA_MISO, LORA_MOSI, LORA_NSS);
  int state = loraRadio.begin(LORA_FREQ_MHZ, LORA_BW_KHZ, LORA_SF,
                              LORA_CR, LORA_SYNC, LORA_TX_DBM);
  if (state != RADIOLIB_ERR_NONE) return false;

  loraRadio.setCRC(true);
  loraRadio.setDio0Action(onLoraIrq, RISING);
  loraRadio.receive();

  xTaskCreatePinnedToCore(loraRxTask, "lora", 4096, NULL, 5, NULL, 1);
  return true;
}

/* Devuelve true una sola vez por paquete nuevo recibido */
static bool lora_get_packet(TankPacket* out) {
  if (!packetFresh) return false;
  packetFresh = false;
  *out = lastPacket;
  return true;
}

/* Watchdog: el nodo se considera caido tras NODE_TIMEOUT_S sin RX */
static bool lora_node_alive(void) {
  return (lastRxMs > 0) &&
         ((millis() - lastRxMs) < (unsigned long)NODE_TIMEOUT_S * 1000UL);
}

#endif /* LORA_LINK_H */
`,
  },
  {
    filename: "ui.h",
    language: "C++",
    note: "Interfaz táctil LVGL 800×480 (tema SCADA): nivel, tiles del variador, MARCHA/PARO, modo y frecuencia.",
    code: String.raw`/* =========================================================
 *  ui.h — Interfaz tactil LVGL v8 (800x480)
 *  Corre sobre el puerto LVGL de la demo Waveshare.
 *  NOTA: textos en ASCII (fuentes montserrat por defecto).
 * ========================================================= */
#ifndef UI_H
#define UI_H

#include <lvgl.h>
#include "config.h"
#include "invt.h"

/* Definidas en estacion_bombeo.ino */
void station_request_mode(control_mode_t m);
void station_request_run(bool run);
void station_request_freq(float hz);

/* Paleta (identica al panel SCADA) */
#define C_BG      0x081527
#define C_CARD    0x0D2138
#define C_LINE    0x1C3A5E
#define C_TEXT    0xDCE9F8
#define C_DIM     0x587599
#define C_AQUA    0x3FD8CF
#define C_SOLAR   0xFFB63D
#define C_RUN     0x45E08C
#define C_ALARM   0xFF6B6B

static lv_obj_t *lbl_pct, *bar_level, *lbl_state;
static lv_obj_t *lbl_vdc, *lbl_hz, *lbl_amp, *lbl_kw;
static lv_obj_t *lbl_mode, *lbl_node, *lbl_pump;
static lv_obj_t *seg_rem, *seg_loc;

static void style_card(lv_obj_t* o) {
  lv_obj_set_style_bg_color(o, lv_color_hex(C_CARD), 0);
  lv_obj_set_style_bg_opa(o, LV_OPA_COVER, 0);
  lv_obj_set_style_radius(o, 10, 0);
  lv_obj_set_style_border_color(o, lv_color_hex(C_LINE), 0);
  lv_obj_set_style_border_width(o, 1, 0);
  lv_obj_clear_flag(o, LV_OBJ_FLAG_SCROLLABLE);
}

/* Tile con titulo + valor + unidad; devuelve el label de valor */
static lv_obj_t* make_tile(lv_obj_t* parent, lv_coord_t x, lv_coord_t y,
                           const char* title, const char* unit, uint32_t color) {
  lv_obj_t* card = lv_obj_create(parent);
  lv_obj_set_pos(card, x, y);
  lv_obj_set_size(card, 190, 96);
  style_card(card);

  lv_obj_t* t = lv_label_create(card);
  lv_label_set_text(t, title);
  lv_obj_set_style_text_color(t, lv_color_hex(C_DIM), 0);
  lv_obj_set_style_text_font(t, &lv_font_montserrat_14, 0);
  lv_obj_align(t, LV_ALIGN_TOP_LEFT, 12, 8);

  lv_obj_t* v = lv_label_create(card);
  lv_label_set_text(v, "--");
  lv_obj_set_style_text_color(v, lv_color_hex(color), 0);
  lv_obj_set_style_text_font(v, &lv_font_montserrat_28, 0);
  lv_obj_align(v, LV_ALIGN_LEFT_MID, 12, 10);

  lv_obj_t* u = lv_label_create(card);
  lv_label_set_text(u, unit);
  lv_obj_set_style_text_color(u, lv_color_hex(C_DIM), 0);
  lv_obj_align(u, LV_ALIGN_BOTTOM_LEFT, 12, -8);
  return v;
}

/* Boton tactil grande con color de acento */
static lv_obj_t* make_btn(lv_obj_t* parent, lv_coord_t x, lv_coord_t y,
                          lv_coord_t w, lv_coord_t h, const char* text,
                          uint32_t color, lv_event_cb_t cb, void* user) {
  lv_obj_t* b = lv_btn_create(parent);
  lv_obj_set_pos(b, x, y);
  lv_obj_set_size(b, w, h);
  lv_obj_set_style_bg_color(b, lv_color_hex(color), 0);
  lv_obj_set_style_bg_opa(b, LV_OPA_20, 0);
  lv_obj_set_style_border_color(b, lv_color_hex(color), 0);
  lv_obj_set_style_border_width(b, 2, 0);
  lv_obj_set_style_radius(b, 12, 0);
  lv_obj_add_event_cb(b, cb, LV_EVENT_CLICKED, user);

  lv_obj_t* l = lv_label_create(b);
  lv_label_set_text(l, text);
  lv_obj_set_style_text_color(l, lv_color_hex(color), 0);
  lv_obj_set_style_text_font(l, &lv_font_montserrat_22, 0);
  lv_obj_center(l);
  return b;
}

/* ---------- callbacks tactiles ---------- */
static void evt_run(lv_event_t* e) {
  (void)e;
  station_request_mode(MODE_LOCAL);   /* tocar MARCHA pasa a LOCAL */
  station_request_run(true);
}
static void evt_stop(lv_event_t* e) {
  (void)e;
  station_request_mode(MODE_LOCAL);
  station_request_run(false);
}
static void evt_mode(lv_event_t* e) {
  control_mode_t m = (control_mode_t)(uintptr_t)lv_event_get_user_data(e);
  station_request_mode(m);
}
static void evt_freq(lv_event_t* e) {
  float hz = (float)(uintptr_t)lv_event_get_user_data(e);
  station_request_freq(hz);
}

/* ---------- construccion de la pantalla ---------- */
void app_ui_build(void) {
  lv_obj_t* scr = lv_scr_act();
  lv_obj_set_style_bg_color(scr, lv_color_hex(C_BG), 0);
  lv_obj_set_style_bg_opa(scr, LV_OPA_COVER, 0);

  /* Cabecera */
  lv_obj_t* title = lv_label_create(scr);
  lv_label_set_text(title, "ESTACION DE BOMBEO  -  INVT GD100 11 kW");
  lv_obj_set_style_text_color(title, lv_color_hex(C_TEXT), 0);
  lv_obj_set_style_text_font(title, &lv_font_montserrat_22, 0);
  lv_obj_align(title, LV_ALIGN_TOP_LEFT, 20, 14);

  lv_obj_t* sub = lv_label_create(scr);
  lv_label_set_text(sub, "Bomba sumergible 10 HP  ·  25 000 L/h  ·  LoRa 915 MHz");
  lv_obj_set_style_text_color(sub, lv_color_hex(C_DIM), 0);
  lv_obj_align(sub, LV_ALIGN_TOP_LEFT, 20, 44);

  /* Chips de estado (arriba a la derecha) */
  lbl_node = lv_label_create(scr);
  lv_label_set_text(lbl_node, "NODO --");
  lv_obj_set_style_text_font(lbl_node, &lv_font_montserrat_16, 0);
  lv_obj_align(lbl_node, LV_ALIGN_TOP_RIGHT, -150, 18);

  lbl_mode = lv_label_create(scr);
  lv_label_set_text(lbl_mode, "REMOTO");
  lv_obj_set_style_text_font(lbl_mode, &lv_font_montserrat_16, 0);
  lv_obj_align(lbl_mode, LV_ALIGN_TOP_RIGHT, -20, 18);

  /* Columna izquierda: nivel del tanque */
  lv_obj_t* lvl = lv_obj_create(scr);
  lv_obj_set_pos(lvl, 20, 76);
  lv_obj_set_size(lvl, 340, 384);
  style_card(lvl);

  lv_obj_t* lt = lv_label_create(lvl);
  lv_label_set_text(lt, "NIVEL TANQUE  ·  200 KL");
  lv_obj_set_style_text_color(lt, lv_color_hex(C_DIM), 0);
  lv_obj_set_style_text_font(lt, &lv_font_montserrat_16, 0);
  lv_obj_align(lt, LV_ALIGN_TOP_LEFT, 16, 12);

  lbl_pct = lv_label_create(lvl);
  lv_label_set_text(lbl_pct, "--");
  lv_obj_set_style_text_color(lbl_pct, lv_color_hex(C_AQUA), 0);
  lv_obj_set_style_text_font(lbl_pct, &lv_font_montserrat_40, 0);
  lv_obj_align(lbl_pct, LV_ALIGN_CENTER, 0, -50);

  bar_level = lv_bar_create(lvl);
  lv_obj_set_size(bar_level, 290, 26);
  lv_obj_align(bar_level, LV_ALIGN_CENTER, 0, 20);
  lv_obj_set_style_bg_color(bar_level, lv_color_hex(0x14304E), 0);
  lv_obj_set_style_bg_color(bar_level, lv_color_hex(C_AQUA), LV_PART_INDICATOR);
  lv_bar_set_range(bar_level, 0, 100);

  lbl_state = lv_label_create(lvl);
  lv_label_set_text(lbl_state, "SIN DATOS DEL NODO");
  lv_obj_set_style_text_color(lbl_state, lv_color_hex(C_DIM), 0);
  lv_obj_align(lbl_state, LV_ALIGN_BOTTOM_MID, 0, -16);

  lbl_pump = lv_label_create(lvl);
  lv_label_set_text(lbl_pump, "BOMBA PARADA");
  lv_obj_set_style_text_font(lbl_pump, &lv_font_montserrat_16, 0);
  lv_obj_align(lbl_pump, LV_ALIGN_TOP_RIGHT, -16, 12);

  /* Columna derecha: tiles del variador */
  lbl_vdc = make_tile(scr, 380,  76, "VDC BUS SOLAR", "V",  C_SOLAR);
  lbl_hz  = make_tile(scr, 588,  76, "FRECUENCIA",    "Hz", C_AQUA);
  lbl_amp = make_tile(scr, 380, 188, "CORRIENTE",     "A",  0xFF9E64);
  lbl_kw  = make_tile(scr, 588, 188, "POTENCIA",      "kW", C_RUN);

  /* Botones de mando */
  make_btn(scr, 380, 300, 190, 86, "MARCHA", C_RUN,   evt_run,  NULL);
  make_btn(scr, 588, 300, 190, 86, "PARO",   C_ALARM, evt_stop, NULL);

  /* Modo + presets de frecuencia */
  seg_rem = make_btn(scr, 380, 400, 95, 60, "REMOTO", C_AQUA,
                     evt_mode, (void*)(uintptr_t)MODE_REMOTO);
  seg_loc = make_btn(scr, 485, 400, 95, 60, "LOCAL",  C_SOLAR,
                     evt_mode, (void*)(uintptr_t)MODE_LOCAL);

  /* Presets de frecuencia (chips compactos) */
  static const int freqs[4] = { 25, 35, 45, 50 };
  for (int i = 0; i < 4; i++) {
    char t[8];
    snprintf(t, sizeof(t), "%d", freqs[i]);
    lv_obj_t* b = lv_btn_create(scr);
    lv_obj_set_pos(b, (lv_coord_t)(588 + i * 48), 400);
    lv_obj_set_size(b, 44, 60);
    lv_obj_set_style_bg_color(b, lv_color_hex(C_CARD), 0);
    lv_obj_set_style_bg_opa(b, LV_OPA_COVER, 0);
    lv_obj_set_style_border_color(b, lv_color_hex(C_AQUA), 0);
    lv_obj_set_style_border_width(b, 1, 0);
    lv_obj_set_style_radius(b, 8, 0);
    lv_obj_add_event_cb(b, evt_freq, LV_EVENT_CLICKED,
                        (void*)(uintptr_t)freqs[i]);
    lv_obj_t* l1 = lv_label_create(b);
    lv_label_set_text(l1, t);
    lv_obj_set_style_text_color(l1, lv_color_hex(C_AQUA), 0);
    lv_obj_set_style_text_font(l1, &lv_font_montserrat_18, 0);
    lv_obj_align(l1, LV_ALIGN_CENTER, 0, -8);
    lv_obj_t* l2 = lv_label_create(b);
    lv_label_set_text(l2, "Hz");
    lv_obj_set_style_text_color(l2, lv_color_hex(C_DIM), 0);
    lv_obj_align(l2, LV_ALIGN_CENTER, 0, 12);
  }
}

void app_ui_set_mode(control_mode_t m) {
  bool local = (m == MODE_LOCAL);
  lv_obj_set_style_bg_opa(seg_loc, local ? LV_OPA_50 : LV_OPA_20, 0);
  lv_obj_set_style_bg_opa(seg_rem, local ? LV_OPA_20 : LV_OPA_50, 0);
  lv_label_set_text(lbl_mode, local ? "LOCAL" : "REMOTO");
  lv_obj_set_style_text_color(lbl_mode,
    lv_color_hex(local ? C_SOLAR : C_AQUA), 0);
}

/* Refresco a 2 Hz desde loop() */
void app_ui_refresh(const InvtData* inv, bool inv_ok, float level,
                    bool node_ok, control_mode_t m, bool running) {
  static unsigned long last = 0;
  unsigned long now = millis();
  if (now - last < 500) return;
  last = now;

  app_ui_set_mode(m);

  lv_label_set_text_fmt(lbl_pct, "%.1f%%", level);
  lv_bar_set_value(bar_level, (int32_t)level, LV_ANIM_ON);

  lv_obj_set_style_text_color(lbl_node,
    lv_color_hex(node_ok ? C_RUN : C_ALARM), 0);
  lv_label_set_text(lbl_node, node_ok ? "NODO OK" : "NODO SIN DATOS");

  lv_obj_set_style_text_color(lbl_pump,
    lv_color_hex(running ? C_RUN : C_DIM), 0);
  lv_label_set_text(lbl_pump, running ? "BOMBA EN MARCHA" : "BOMBA PARADA");

  if (node_ok) {
    lv_label_set_text(lbl_state, running ? "LLENANDO" : "CONSUMO DE RED");
    lv_obj_set_style_text_color(lbl_state,
      lv_color_hex(running ? C_RUN : C_DIM), 0);
  } else {
    lv_label_set_text(lbl_state, "SIN DATOS DEL NODO - MANDO LOCAL DISPONIBLE");
    lv_obj_set_style_text_color(lbl_state, lv_color_hex(C_ALARM), 0);
  }

  if (inv_ok) {
    lv_label_set_text_fmt(lbl_vdc, "%.0f", inv->bus_v);
    lv_label_set_text_fmt(lbl_hz,  "%.1f", inv->freq_hz);
    lv_label_set_text_fmt(lbl_amp, "%.1f", inv->curr_a);
    lv_label_set_text_fmt(lbl_kw,  "%.1f", inv->power_kw);
  } else {
    lv_label_set_text(lbl_vdc, "--");
    lv_label_set_text(lbl_hz,  "--");
    lv_label_set_text(lbl_amp, "--");
    lv_label_set_text(lbl_kw,  "--");
  }
}

#endif /* UI_H */
`,
  },
  {
    filename: "LEEME.txt",
    language: "text",
    note: "Instrucciones de instalación en Arduino IDE 2.x para la estación de bombeo.",
    code: String.raw`================================================================
 ESTACION DE BOMBEO — SKETCH PARA ARDUINO IDE 2.x
 Waveshare ESP32-S3-Touch-LCD-5 (800x480, touch GT911)
================================================================

1) ENTORNO
   - Arduino IDE 2.x
   - Preferencias -> URL del gestor de tarjetas, agregar:
     https://espressif.github.io/arduino-esp32/package_esp32_index.json
   - Instalar "esp32 by Espressif Systems" v2.0.14 o superior.

2) PLACA (Herramientas)
   - Board: "ESP32S3 Dev Module"
   - PSRAM: "OPI PSRAM"
   - Flash Size: "16MB (128Mb)"
   - USB CDC On Boot: "Enabled"
   - Partition Scheme: "Huge APP (3MB No OTA)"

3) LIBRERIAS (Gestor de bibliotecas)
   - RadioLib 6.6.0  (J. Gromes)
   - lvgl 8.3.x      (Kiss Gabor)
   - Preferences     (viene con el nucleo ESP32)

4) DRIVERS DE PANTALLA/TOUCH (demo oficial de Waveshare)
   Descargar el demo Arduino "ESP32-S3-Touch-LCD-5" desde la wiki
   de Waveshare y COPIAR a esta carpeta del sketch:
       esp_lcd_init.c   y   esp_lcd_init.h
       esp_lcd_touch_init.c  y  esp_lcd_touch_init.h
   (Solo esos 4 archivos. El .ino principal es este, no el del demo.)

5) ESTRUCTURA FINAL DE LA CARPETA  (nombre = estacion_bombeo)
   estacion_bombeo/
     estacion_bombeo.ino
     config.h        crc16.h      modbus_rtu.h
     invt.h          lora_link.h  ui.h
     esp_lcd_init.c / .h          (demo Waveshare)
     esp_lcd_touch_init.c / .h    (demo Waveshare)
     LEEME.txt

6) CABLEADO
   MAX3485 (RS485) -> variador INVT:
     DI  -> GPIO 17 · RO -> GPIO 18 · DE+RE -> GPIO 21
     A/B -> bornes 485+/485- del GD100 · GND comun
     ID esclavo del GD100: 1 · P00.04 = 2 (frecuencia por RS485)
     P00.01 = 2 y P00.02 = 2 (marcha/paro y ref. por RS485)
   LoRa SX1278 (header de expansion):
     SCK 36 · MISO 37 · MOSI 35 · NSS 34 · RST 33 · DIO0 38

7) IMPORTANTE
   - Verificar el mapa de registros 0x2000/0x2001/0x3000..0x3006
     contra el manual Modbus de SU unidad Goodrive100: algunos
     firmwares usan P00.03 para la referencia de frecuencia.
   - La radio del nodo y la de la estacion deben coincidir:
     915.0 MHz · BW 125 kHz · SF9 · CR 4/7 · sync 0x53.
   - Tocar MARCHA/PARO en la pantalla pasa a MODO LOCAL
     (respaldo si el nodo tanque queda sin enlace).
   - Monitor serie: 115200 baudios.
================================================================
`,
  },
];
