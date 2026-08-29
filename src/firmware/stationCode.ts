/* Firmware de la ESTACIÓN DE BOMBEO — Waveshare ESP32-S3-Touch-LCD-5 */
import type { CodeFile } from "./tankCode";

export const STATION_META = {
  name: "ESTACIÓN DE BOMBEO",
  board: "Waveshare ESP32-S3-Touch-LCD-5 (800×480, GT911)",
  role: "HMI táctil · maestro Modbus al INVT GD100 · enlace LoRa · mando local de respaldo",
  ide: "ESP-IDF v5.x + LVGL v8 · partir de la demo LVGL oficial de Waveshare",
  accent: "#ffb63d",
  libs: [
    { name: "ESP-IDF 5.x", use: "FreeRTOS, UART, NVS, esp_timer" },
    { name: "LVGL v8.3", use: "Interfaz táctil (driver de pantalla de la demo Waveshare)" },
    { name: "RadioLib 6.x", use: "Recepción SX1278/SX1262 (componente ESP-IDF)" },
  ],
  flash: [
    "Clonar la demo “ESP32-S3-Touch-LCD-5” de Waveshare (incluye driver RGB + GT911 + LVGL).",
    "Sustituir el contenido de main/ por los archivos de esta entrega.",
    "Cablear el transceptor MAX3485 (RS485) al header de expansión hacia A/B del GD100.",
    "Montar el módulo LoRa en el header y verificar los pines en config.h.",
    "idf.py set-target esp32s3 && idf.py menuconfig (partición con NVS) && idf.py flash monitor.",
  ],
  wiring: [
    ["MAX3485 DI (TX)", "GPIO 17 (UART1_TX)"],
    ["MAX3485 RO (RX)", "GPIO 18 (UART1_RX)"],
    ["MAX3485 DE+RE", "GPIO 21"],
    ["MAX3485 A / B", "GD100 485+ / 485− (ID esclavo 1)"],
    ["LoRa SCK", "GPIO 36 (expansión SPI)"],
    ["LoRa MISO", "GPIO 37"],
    ["LoRa MOSI", "GPIO 35"],
    ["LoRa NSS", "GPIO 34"],
    ["LoRa RST / DIO", "GPIO 33 / GPIO 38"],
  ],
};

export const STATION_FILES: CodeFile[] = [
  {
    filename: "main/config.h",
    language: "C",
    note: "Mapa de registros del INVT GD100, pines RS485/LoRa, umbrales AUTO y estructura de paquete compartida.",
    code: String.raw`/* =========================================================
 *  config.h — Estación de Bombeo (ESP32-S3-Touch-LCD-5)
 * ========================================================= */
#ifndef CONFIG_H
#define CONFIG_H

/* ---------- Modbus RTU hacia INVT GD100 ---------- */
#define MB_UART            UART_NUM_1
#define MB_TX_PIN          17
#define MB_RX_PIN          18
#define MB_RTS_PIN         21
#define MB_BAUD            9600
#define MB_SLAVE_ID        0x01
#define MB_TIMEOUT_MS      800

/* ---- Mapa de registros GD100 (verificar manual Goodrive) ----
 *  Lectura  (FC 0x03, zona 0x30xx)  : valores con escala
 *  Escritura(FC 0x06, zona 0x20xx)  : control y referencia
 * ------------------------------------------------------------------ */
#define REG_OUT_FREQ       0x3000   /* x0.01 Hz  -> 5000 = 50.00 Hz */
#define REG_BUS_VOLT       0x3001   /* x0.1  V   -> 5920 = 592.0 V  */
#define REG_OUT_VOLT       0x3002   /* x1    V                        */
#define REG_OUT_CURR       0x3003   /* x0.1  A   -> 154 = 15.4 A    */
#define REG_OUT_POWER      0x3004   /* x0.1 kW                        */
#define REG_RUN_STATE      0x3006   /* 1 = en marcha                  */
#define REG_CONTROL        0x2000   /* 1=run  0=stop                  */
#define REG_FREQ_REF       0x2001   /* x0.01 Hz                       */

/* ---------- LoRa (módulo en header de expansión) ---------- */
#define LORA_SCK           36
#define LORA_MISO          37
#define LORA_MOSI          35
#define LORA_NSS           34
#define LORA_RST           33
#define LORA_DIO           38
#define LORA_FREQ_MHZ      915.0
#define LORA_BW_KHZ        125.0
#define LORA_SF            9
#define LORA_CR            7
#define LORA_SYNC          0x53

/* ---------- Nodo tanque ---------- */
#define NODE_ID            0x01
#define PKT_MAGIC          0xAA
#define NODE_WATCHDOG_S    45        /* sin paquetes -> nodo caído   */

/* ---------- Lógica AUTO (histéresis) ---------- */
#define AUTO_START_PCT     32.0f     /* arrancar si nivel <= 32%     */
#define AUTO_STOP_PCT      92.0f     /* parar    si nivel >= 92%     */
#define VDC_MIN_START      380.0f    /* bus mínimo para arrancar     */
#define VDC_MIN_RUN        340.0f    /* bus mínimo para seguir       */
#define AUTO_TICK_MS       1000

/* ---------- Paquete del nodo tanque (idéntico al emisor) ---------- */
struct __attribute__((packed)) TankPacket {
  uint8_t  magic;
  uint8_t  node;
  uint32_t seq;
  float    distanceCm;
  float    levelPct;
  float    batteryV;
  uint16_t crc;
};

#endif /* CONFIG_H */
`,
  },
  {
    filename: "main/modbus_rtu.c",
    language: "C",
    note: "Maestro Modbus RTU minimalista sobre UART1 con control de dirección (DE/RE) y CRC16.",
    code: String.raw`/* =========================================================
 *  modbus_rtu.c — Maestro RTU (FC 0x03 lectura / 0x06 escritura)
 * ========================================================= */
#include <string.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/uart.h"
#include "driver/gpio.h"
#include "esp_log.h"
#include "modbus_rtu.h"
#include "config.h"

static const char* TAG = "mbus";

static uint16_t crc16(const uint8_t* d, int len) {
  uint16_t crc = 0xFFFF;
  for (int i = 0; i < len; i++) {
    crc ^= (uint16_t)d[i] << 8;
    for (int b = 0; b < 8; b++)
      crc = (crc & 0x8000) ? (uint16_t)((crc << 1) ^ 0x1021) : (uint16_t)(crc << 1);
  }
  return crc; /* ya en orden de bytes Modbus (bajo primero) al escribir LE */
}

esp_err_t mb_init(void) {
  uart_config_t cfg = {
    .baud_rate = MB_BAUD, .data_bits = UART_DATA_8_BITS,
    .parity = UART_PARITY_DISABLE, .stop_bits = UART_STOP_BITS_1,
    .flow_ctrl = UART_HW_FLOWCTRL_DISABLE,
  };
  ESP_RETURN_ON_ERROR(uart_driver_install(MB_UART, 256, 256, 0, NULL, 0), TAG, "install");
  ESP_RETURN_ON_ERROR(uart_param_config(MB_UART, &cfg), TAG, "param");
  ESP_RETURN_ON_ERROR(uart_set_pin(MB_UART, MB_TX_PIN, MB_RX_PIN, MB_RTS_PIN, UART_PIN_NO_CHANGE), TAG, "pin");
  ESP_RETURN_ON_ERROR(uart_set_mode(MB_UART, UART_MODE_RS485_HALF_DUPLEX), TAG, "mode");
  return ESP_OK;
}

/* Lectura de N registros (FC 0x03). Devuelve ESP_OK si la trama es válida. */
esp_err_t mb_read(uint8_t slave, uint16_t reg, uint8_t n, uint16_t* out) {
  uint8_t req[8];
  req[0] = slave; req[1] = 0x03;
  req[2] = reg >> 8; req[3] = reg & 0xFF;
  req[4] = 0; req[5] = n;
  uint16_t c = crc16(req, 6);
  req[6] = c & 0xFF; req[7] = c >> 8;

  uart_flush_input(MB_UART);
  uart_write_bytes(MB_UART, (const char*)req, 8);

  uint8_t resp[64];
  int len = uart_read_bytes(MB_UART, resp, sizeof(resp), pdMS_TO_TICKS(MB_TIMEOUT_MS));
  int expect = 5 + n * 2; /* addr+fc+count+data+crc */
  if (len < expect) { ESP_LOGW(TAG, "timeout (rx=%d)", len); return ESP_ERR_TIMEOUT; }
  if (resp[1] & 0x80) { ESP_LOGW(TAG, "excepción 0x%02X", resp[2]); return ESP_FAIL; }
  uint16_t rc = crc16(resp, len - 2);
  if (resp[len-2] != (rc & 0xFF) || resp[len-1] != (rc >> 8)) return ESP_ERR_INVALID_CRC;
  for (int i = 0; i < n; i++)
    out[i] = (uint16_t)((resp[3 + i*2] << 8) | resp[4 + i*2]);
  return ESP_OK;
}

/* Escritura de un registro (FC 0x06). */
esp_err_t mb_write(uint8_t slave, uint16_t reg, uint16_t val) {
  uint8_t req[8];
  req[0] = slave; req[1] = 0x06;
  req[2] = reg >> 8; req[3] = reg & 0xFF;
  req[4] = val >> 8; req[5] = val & 0xFF;
  uint16_t c = crc16(req, 6);
  req[6] = c & 0xFF; req[7] = c >> 8;

  uart_flush_input(MB_UART);
  uart_write_bytes(MB_UART, (const char*)req, 8);

  uint8_t resp[16];
  int len = uart_read_bytes(MB_UART, resp, sizeof(resp), pdMS_TO_TICKS(MB_TIMEOUT_MS));
  if (len < 8) return ESP_ERR_TIMEOUT;
  return memcmp(req, resp, 8) == 0 ? ESP_OK : ESP_FAIL;
}
`,
  },
  {
    filename: "main/invt.c",
    language: "C",
    note: "Capa de acceso tipado al GD100: lee telemetría escalada y comanda marcha/paro y frecuencia.",
    code: String.raw`/* =========================================================
 *  invt.c — Acceso al variador INVT GD100
 * ========================================================= */
#include "invt.h"
#include "modbus_rtu.h"
#include "config.h"

esp_err_t invt_read_telemetry(invt_data_t* d) {
  uint16_t r[6];
  esp_err_t e = mb_read(MB_SLAVE_ID, REG_OUT_FREQ, 6, r);
  if (e != ESP_OK) return e;
  d->freq_hz   = r[0] / 100.0f;
  d->vdc       = r[1] / 10.0f;
  d->vac       = (float)r[2];
  d->current_a = r[3] / 10.0f;
  d->power_kw  = r[4] / 10.0f;
  d->running   = (r[5] & 0x01) != 0;
  return ESP_OK;
}

esp_err_t invt_set_running(bool on) {
  return mb_write(MB_SLAVE_ID, REG_CONTROL, on ? 1 : 0);
}

esp_err_t invt_set_freq(float hz) {
  if (hz < 10.0f) hz = 10.0f;
  if (hz > 50.0f) hz = 50.0f;
  return mb_write(MB_SLAVE_ID, REG_FREQ_REF, (uint16_t)(hz * 100.0f));
}
`,
  },
  {
    filename: "main/lora_link.c",
    language: "C",
    note: "Tarea de recepción LoRa: valida CRC y actualiza el último paquete del nodo tanque con marca de tiempo.",
    code: String.raw`/* =========================================================
 *  lora_link.c — Enlace LoRa con el nodo tanque
 * ========================================================= */
#include <RadioLib.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_timer.h"
#include "esp_log.h"
#include "lora_link.h"
#include "config.h"

static const char* TAG = "lora";
static SX1278 radio = new Module(LORA_NSS, LORA_DIO, LORA_RST, RADIOLIB_NC);

static TankPacket  lastPkt;
static int64_t     lastSeenUs = 0;
static portMUX_TYPE mtx = portMUX_INITIALIZER_UNLOCKED;

static uint16_t crc16(const uint8_t* d, int len) {
  uint16_t crc = 0xFFFF;
  for (int i = 0; i < len; i++) {
    crc ^= (uint16_t)d[i] << 8;
    for (int b = 0; b < 8; b++)
      crc = (crc & 0x8000) ? (uint16_t)((crc << 1) ^ 0x1021) : (uint16_t)(crc << 1);
  }
  return crc;
}

static void rx_task(void*) {
  radio.begin(LORA_FREQ_MHZ, LORA_BW_KHZ, LORA_SF, LORA_CR, LORA_SYNC);
  radio.setCRC(true);
  ESP_LOGI(TAG, "receptor LoRa activo @ %.1f MHz", LORA_FREQ_MHZ);

  for (;;) {
    int state = radio.receive((uint8_t*)&lastPkt, sizeof(lastPkt));
    if (state != RADIOLIB_ERR_NONE) continue;

    uint16_t calc = crc16((const uint8_t*)&lastPkt, sizeof(lastPkt) - 2);
    if (lastPkt.magic != PKT_MAGIC || lastPkt.node != NODE_ID || calc != lastPkt.crc) {
      ESP_LOGW(TAG, "paquete inválido (crc/magic)");
      continue;
    }
    portENTER_CRITICAL(&mtx);
    lastSeenUs = esp_timer_get_time();
    portEXIT_CRITICAL(&mtx);
    ESP_LOGI(TAG, "nivel=%.1f%% bat=%.2fV seq=%lu", lastPkt.levelPct, lastPkt.batteryV, lastPkt.seq);
  }
}

esp_err_t lora_start(void) {
  return xTaskCreate(rx_task, "lora_rx", 4096, NULL, 5, NULL) == pdPASS ? ESP_OK : ESP_FAIL;
}

bool lora_get_packet(TankPacket* out, bool* fresh) {
  portENTER_CRITICAL(&mtx);
  *out = lastPkt;
  *fresh = (esp_timer_get_time() - lastSeenUs) < (int64_t)NODE_WATCHDOG_S * 1000000;
  portEXIT_CRITICAL(&mtx);
  return lastSeenUs != 0;
}
`,
  },
  {
    filename: "main/main.c",
    language: "C",
    note: "Bucle de control AUTO (histéresis + protección Vdc), tarea de sondeo Modbus y arranque de la UI.",
    code: String.raw`/* =========================================================
 *  main.c — Estación de Bombeo Solar
 *  Waveshare ESP32-S3-Touch-LCD-5 + INVT GD100 (RS485)
 * ========================================================= */
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_log.h"
#include "config.h"
#include "modbus_rtu.h"
#include "invt.h"
#include "lora_link.h"
#include "ui.h"

static const char* TAG = "main";

/* Estado global compartido con la UI */
station_state_t g_state;

/* Modo de mando: REMOTO (AUTO por nivel) o LOCAL (operador en pantalla) */
static control_mode_t mode = MODE_AUTO;

/* Tarea: sondeo Modbus + lógica AUTO cada AUTO_TICK_MS */
static void control_task(void*) {
  mb_init();
  invt_set_freq(AUTO_START_PCT > 0 ? 50.0f : 50.0f); /* referencia inicial 50 Hz */

  for (;;) {
    /* 1) leer telemetría del variador */
    invt_data_t d;
    g_state.mb_ok = (invt_read_telemetry(&d) == ESP_OK);
    if (g_state.mb_ok) g_state.inv = d;

    /* 2) leer nodo tanque por LoRa */
    TankPacket p; bool fresh;
    g_state.node_ok = lora_get_packet(&p, &fresh);
    if (g_state.node_ok && fresh) g_state.node = p;

    /* 3) lógica AUTO solo si hay sensor fresco y mando remoto */
    if (mode == MODE_AUTO && g_state.node_ok && fresh && g_state.mb_ok) {
      float lv = g_state.node.levelPct;
      if (!g_state.inv.running && lv <= AUTO_START_PCT && g_state.inv.vdc > VDC_MIN_START) {
        invt_set_running(true);
        ESP_LOGI(TAG, "AUTO: arranque (nivel %.1f%%)", lv);
      } else if (g_state.inv.running && (lv >= AUTO_STOP_PCT || g_state.inv.vdc < VDC_MIN_RUN)) {
        invt_set_running(false);
        ESP_LOGI(TAG, "AUTO: paro (nivel %.1f%% / vdc %.0f)", lv, g_state.inv.vdc);
      }
    }

    ui_refresh();          /* repinta etiquetas LVGL */
    vTaskDelay(pdMS_TO_TICKS(AUTO_TICK_MS));
  }
}

/* Llamado desde los botones táctiles de la UI */
void station_set_mode(control_mode_t m) { mode = m; }
control_mode_t station_get_mode(void)   { return mode; }

void station_local_cmd(bool run) {
  if (g_state.mb_ok) invt_set_running(run);
}
void station_local_freq(float hz) {
  if (g_state.mb_ok) invt_set_freq(hz);
}

void app_main(void) {
  ESP_LOGI(TAG, "Estación de Bombeo — HMI ESP32-S3");
  lora_start();
  ui_init();                                   /* driver pantalla + pantallas LVGL */
  xTaskCreate(control_task, "ctrl", 4096, NULL, 6, NULL);
}
`,
  },
  {
    filename: "main/ui.c",
    language: "C",
    note: "Pantalla LVGL: nivel, telemetría del GD100, arranque/paro táctil, selector de frecuencia y conmutador REMOTO/LOCAL.",
    code: String.raw`/* =========================================================
 *  ui.c — Interfaz táctil LVGL (simplificada, LVGL v8)
 *  NOTA: el driver de pantalla RGB + GT911 viene de la demo
 *  oficial Waveshare; aquí solo se construyen los widgets.
 * ========================================================= */
#include "lvgl.h"
#include "ui.h"
#include "config.h"

static lv_obj_t *lbl_level, *lbl_vdc, *lbl_freq, *lbl_curr, *lbl_pwr;
static lv_obj_t *lbl_node, *lbl_mb, *bar_level;
static lv_obj_t *btn_run, *btn_stop, *sw_mode;

static void on_run(lv_event_t* e)  { (void)e; station_set_mode(MODE_LOCAL); station_local_cmd(true);  }
static void on_stop(lv_event_t* e) { (void)e; station_set_mode(MODE_LOCAL); station_local_cmd(false); }
static void on_mode(lv_event_t* e) {
  bool local = lv_obj_has_state(lv_event_get_target(e), LV_STATE_CHECKED);
  station_set_mode(local ? MODE_LOCAL : MODE_AUTO);
}
static void on_freq(lv_event_t* e) {
  int v = (int)(intptr_t)lv_event_get_user_data(e);
  station_set_mode(MODE_LOCAL);
  station_local_freq((float)v);
}

void ui_init(void) {
  lv_obj_t* scr = lv_scr_act();
  lv_obj_set_style_bg_color(scr, lv_color_hex(0x081527), 0);

  /* título */
  lv_obj_t* title = lv_label_create(scr);
  lv_label_set_text(title, "BOMBEO SOLAR · INVT GD100");
  lv_obj_align(title, LV_ALIGN_TOP_MID, 0, 10);

  /* nivel del tanque */
  lbl_level = lv_label_create(scr);
  lv_obj_align(lbl_level, LV_ALIGN_TOP_LEFT, 20, 60);
  bar_level = lv_bar_create(scr);
  lv_obj_set_size(bar_level, 300, 24);
  lv_obj_align(bar_level, LV_ALIGN_TOP_LEFT, 20, 100);

  /* telemetría */
  lbl_vdc   = lv_label_create(scr); lv_obj_align(lbl_vdc,   LV_ALIGN_TOP_LEFT, 20, 150);
  lbl_freq  = lv_label_create(scr); lv_obj_align(lbl_freq,  LV_ALIGN_TOP_LEFT, 20, 180);
  lbl_curr  = lv_label_create(scr); lv_obj_align(lbl_curr,  LV_ALIGN_TOP_LEFT, 20, 210);
  lbl_pwr   = lv_label_create(scr); lv_obj_align(lbl_pwr,   LV_ALIGN_TOP_LEFT, 20, 240);

  /* estado de enlaces */
  lbl_node = lv_label_create(scr); lv_obj_align(lbl_node, LV_ALIGN_TOP_RIGHT, -20, 60);
  lbl_mb   = lv_label_create(scr); lv_obj_align(lbl_mb,   LV_ALIGN_TOP_RIGHT, -20, 90);

  /* mando táctil */
  btn_run  = lv_btn_create(scr); lv_obj_set_size(btn_run, 160, 70);
  lv_obj_align(btn_run, LV_ALIGN_BOTTOM_LEFT, 20, -20);
  lv_obj_add_event_cb(btn_run, on_run, LV_EVENT_CLICKED, NULL);
  lv_obj_t* lr = lv_label_create(btn_run); lv_label_set_text(lr, "MARCHA");

  btn_stop = lv_btn_create(scr); lv_obj_set_size(btn_stop, 160, 70);
  lv_obj_align(btn_stop, LV_ALIGN_BOTTOM_LEFT, 200, -20);
  lv_obj_add_event_cb(btn_stop, on_stop, LV_EVENT_CLICKED, NULL);
  lv_obj_t* ls = lv_label_create(btn_stop); lv_label_set_text(ls, "PARO");

  /* selector de frecuencia */
  int presets[4] = {25, 35, 45, 50};
  for (int i = 0; i < 4; i++) {
    lv_obj_t* b = lv_btn_create(scr);
    lv_obj_set_size(b, 70, 48);
    lv_obj_align(b, LV_ALIGN_BOTTOM_RIGHT, -20 - (3-i)*80, -20);
    lv_obj_add_event_cb(b, on_freq, LV_EVENT_CLICKED, (void*)(intptr_t)presets[i]);
    char txt[8]; snprintf(txt, sizeof(txt), "%d Hz", presets[i]);
    lv_obj_t* l = lv_label_create(b); lv_label_set_text(l, txt);
  }

  /* conmutador REMOTO / LOCAL */
  sw_mode = lv_switch_create(scr);
  lv_obj_align(sw_mode, LV_ALIGN_TOP_RIGHT, -20, 130);
  lv_obj_add_event_cb(sw_mode, on_mode, LV_EVENT_VALUE_CHANGED, NULL);
}

void ui_refresh(void) {
  static char buf[64];
  snprintf(buf, sizeof(buf), "NIVEL  %.1f %%", g_state.node.levelPct);
  lv_label_set_text(lbl_level, buf);
  lv_bar_set_value(bar_level, (int)g_state.node.levelPct, LV_ANIM_ON);

  snprintf(buf, sizeof(buf), "Vdc  %.0f V", g_state.inv.vdc);   lv_label_set_text(lbl_vdc,  buf);
  snprintf(buf, sizeof(buf), "Freq %.2f Hz", g_state.inv.freq_hz); lv_label_set_text(lbl_freq, buf);
  snprintf(buf, sizeof(buf), "Corr %.1f A", g_state.inv.current_a); lv_label_set_text(lbl_curr, buf);
  snprintf(buf, sizeof(buf), "Pot  %.1f kW", g_state.inv.power_kw); lv_label_set_text(lbl_pwr,  buf);

  lv_label_set_text(lbl_node, g_state.node_ok ? "LoRa  OK" : "LoRa  SIN NODO");
  lv_label_set_text(lbl_mb,   g_state.mb_ok   ? "RS485 OK" : "RS485 FALLO");
}
`,
  },
  {
    filename: "main/state.h",
    language: "C",
    note: "Tipos compartidos entre control y UI (referenciados por ui.h / main.c).",
    code: String.raw`/* =========================================================
 *  state.h — Estado compartido + tipos de control
 * ========================================================= */
#ifndef STATE_H
#define STATE_H
#include <stdbool.h>
#include "config.h"

typedef struct {
  float freq_hz, vdc, vac, current_a, power_kw;
  bool  running;
} invt_data_t;

typedef enum { MODE_AUTO = 0, MODE_LOCAL = 1 } control_mode_t;

typedef struct {
  invt_data_t inv;
  TankPacket  node;
  bool        mb_ok;
  bool        node_ok;
} station_state_t;

extern station_state_t g_state;

void station_set_mode(control_mode_t m);
control_mode_t station_get_mode(void);
void station_local_cmd(bool run);
void station_local_freq(float hz);

#endif /* STATE_H */
`,
  },
];
