/* Espacio de trabajo del IDE — firmwares + sketches Arduino IDE */
import { TANK_FILES } from "./tankCode";
import { STATION_FILES } from "./stationCode";
import { STATION_ARDUINO_FILES } from "./arduinoCode";

export interface IdeFile {
  path: string; // "proyecto/carpeta/archivo.ext"
  content: string;
  note?: string;
}

const RAW = {
  "nodo_tanque/platformio.ini": String.raw`; =========================================================
;  platformio.ini — Nodo Tanque (ESP32 + HC-SR04 + SX1278)
; =========================================================
[env:esp32_tanque]
platform  = espressif32@6.5.0
board     = esp32dev
framework = arduino
monitor_speed = 115200

lib_deps =
    jgromes/RadioLib@^6.4.2

build_flags =
    -DCORE_DEBUG_LEVEL=3
    -DBOARD_HAS_PSRAM=0

; deep-sleep + RTC: mantener contadores entre ciclos
board_build.partitions = default.csv
`,

  "nodo_tanque/src/crc16.h": String.raw`/* crc16.h — CRC-16/Modbus (polinomio 0xA001) */
#ifndef CRC16_H
#define CRC16_H

#include <stdint.h>
#include <stddef.h>

static inline uint16_t crc16(const uint8_t* data, size_t len)
{
    uint16_t crc = 0xFFFF;
    for (size_t i = 0; i < len; i++) {
        crc ^= data[i];
        for (uint8_t b = 0; b < 8; b++)
            crc = (crc & 1) ? (crc >> 1) ^ 0xA001 : (crc >> 1);
    }
    return crc; /* low byte primero al aire */
}

#endif /* CRC16_H */
`,

  "nodo_tanque/README.md": String.raw`# Nodo Tanque — ESP32 + HC-SR04 + SX1278

Estación remota de nivel: mide con ultrasonido (mediana de **5 disparos
cada 8 s** para descartar ecos erráticos), lee batería y transmite por
**LoRa 915 MHz** cada 20 s. Entre ciclos entra en *deep-sleep*.

## Hardware

| Señal | GPIO |
|---|---|
| HC-SR04 TRIG / ECHO | 5 / 16 (divisor 1k/2k a 3.3 V) |
| Batería (div 2x) | 34 |
| SX1278 SCK/MISO/MOSI | 14 / 12 / 13 |
| SX1278 NSS/RST/DIO0 | 15 / 26 / 33 |

## Instalación

1. \`pio run -t upload -e esp32_tanque\` (o Arduino IDE, placa ESP32 Dev Module).
2. Calibrar \`DIST_EMPTY_CM\` / \`DIST_FULL_CM\` en \`src/config.h\` midiendo el tanque real.
3. Verificar RSSI/SNR en el panel y **orientar la antena** (objetivo > -90 dBm).

## Consumo

- Deep-sleep ~12 uA · ciclo completo ~1.1 s activo.
- Compatible con panel 10 W + LiFePO4 18650 + TP4056/TP5100.
`,

  "estacion_bombeo/CMakeLists.txt": String.raw`# =========================================================
#  Estación de Bombeo — Waveshare ESP32-S3-Touch-LCD-5
# =========================================================
cmake_minimum_required(VERSION 3.16)

# Partir de la demo LVGL oficial de Waveshare (drivers RGB + GT911)
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(invt_station)
`,

  "estacion_bombeo/sdkconfig.defaults": String.raw`# ---- Estación de Bombeo (ESP32-S3) ----
CONFIG_IDF_TARGET="esp32s3"

CONFIG_ESPTOOLPY_FLASHSIZE_16MB=y
CONFIG_PARTITION_TABLE_CUSTOM=y

CONFIG_FREERTOS_HZ=1000
CONFIG_LV_CONF_SKIP=y

CONFIG_ESP_TASK_WDT_TIMEOUT_S=30
CONFIG_COMPILER_OPTIMIZATION_PERF=y
`,

  "estacion_bombeo/main/CMakeLists.txt": String.raw`idf_component_register(
    SRCS "main.c" "modbus_rtu.c" "invt.c" "lora_link.c" "ui.c"
    INCLUDE_DIRS "."
    REQUIRES driver esp_timer nvs_flash
)
`,

  "estacion_bombeo/main/modbus_rtu.h": String.raw`/* modbus_rtu.h — maestro Modbus RTU minimalista (UART1 + MAX3485) */
#ifndef MODBUS_RTU_H
#define MODBUS_RTU_H

#include <stdint.h>
#include <stdbool.h>
#include "esp_err.h"

esp_err_t mb_init(void);
esp_err_t mb_read (uint8_t slave, uint16_t reg, uint8_t n, uint16_t* out);
esp_err_t mb_write(uint8_t slave, uint16_t reg, uint16_t val);

#endif /* MODBUS_RTU_H */
`,

  "estacion_bombeo/main/invt.h": String.raw`/* invt.h — capa de acceso al INVT GD100-011G-4-PV (esclavo 01) */
#ifndef INVT_H
#define INVT_H

#include <stdint.h>
#include <stdbool.h>
#include "esp_err.h"

typedef struct {
    float    out_freq_hz;   /* x0.01 Hz */
    float    bus_volt_v;    /* x0.1  V  */
    uint16_t out_volt_v;
    float    out_curr_a;    /* x0.1  A  */
    float    out_power_kw;  /* x0.1 kW  */
    bool     running;
} invt_data_t;

esp_err_t invt_read_telemetry(invt_data_t* d);
esp_err_t invt_set_running(bool on);
esp_err_t invt_set_freq(float hz);

#endif /* INVT_H */
`,

  "estacion_bombeo/main/lora_link.h": String.raw`/* lora_link.h — enlace LoRa con el nodo tanque (RX + watchdog 45 s) */
#ifndef LORA_LINK_H
#define LORA_LINK_H

#include <stdint.h>
#include <stdbool.h>
#include "esp_err.h"
#include "config.h"

esp_err_t lora_start(void);
bool      lora_get_packet(TankPacket* out, bool* fresh);
int       lora_last_rssi(void);
float     lora_last_snr(void);
bool      lora_node_alive(void);   /* false si > 45 s sin paquetes */

#endif /* LORA_LINK_H */
`,

  "estacion_bombeo/README.md": String.raw`# Estación de Bombeo — Waveshare ESP32-S3-Touch-LCD-5

HMI táctil junto al variador: **maestro Modbus RTU** hacia el INVT
GD100-011G-4-PV por RS485 (9600 8N1, esclavo 01), receptor **LoRa
915 MHz** del nodo tanque y **mando LOCAL de respaldo** si el nodo cae.

## Arquitectura

- \`modbus_rtu.c\` — FC 0x03 lectura / FC 0x06 escritura, control DE/RE.
- \`invt.c\` — telemetría escalada + marcha/paro + referencia de frecuencia.
- \`lora_link.c\` — RX con CRC16 y watchdog de 45 s ("nodo caído").
- \`main.c\` — lógica AUTO por histéresis (arranque <= 32 % · paro >= 92 %)
  y conmutación automática a LOCAL sin sensor.
- \`ui.c\` — pantallas LVGL (nivel, telemetría, MARCHA/PARO, presets Hz).

## Mapa de registros GD100 (verificar con manual Goodrive)

| Registro | FC | Significado |
|---|---|---|
| \`0x3000..0x3006\` | 0x03 | frecuencia, Vdc, Vac, corriente, potencia, estado |
| \`0x2000\` | 0x06 | 1 = marcha · 0 = paro |
| \`0x2001\` | 0x06 | referencia de frecuencia (x0.01 Hz) |

## Instalación

1. Clonar la demo **ESP32-S3-Touch-LCD-5** de Waveshare (driver RGB + GT911 + LVGL).
2. Sustituir \`main/\` por los archivos de esta entrega.
3. \`idf.py set-target esp32s3 && idf.py build && idf.py -p /dev/ttyACM0 flash monitor\`
4. Cablear MAX3485 al header de expansión y A/B al GD100 (ID esclavo 1).
`,
};

/* ---------- ensamblado del workspace ---------- */

export const IDE_WORKSPACE: IdeFile[] = [
  { path: "nodo_tanque/README.md", content: RAW["nodo_tanque/README.md"], note: "Guía del nodo" },
  { path: "nodo_tanque/platformio.ini", content: RAW["nodo_tanque/platformio.ini"], note: "Entorno PlatformIO" },
  { path: "nodo_tanque/src/crc16.h", content: RAW["nodo_tanque/src/crc16.h"], note: "CRC-16 del paquete" },
  ...TANK_FILES.map((f) => ({
    path: `nodo_tanque/src/${f.filename}`,
    content: f.code,
    note: f.note,
  })),
  { path: "estacion_bombeo/README.md", content: RAW["estacion_bombeo/README.md"], note: "Guía de la estación" },
  { path: "estacion_bombeo/CMakeLists.txt", content: RAW["estacion_bombeo/CMakeLists.txt"], note: "Proyecto ESP-IDF" },
  { path: "estacion_bombeo/sdkconfig.defaults", content: RAW["estacion_bombeo/sdkconfig.defaults"], note: "Config ESP32-S3" },
  { path: "estacion_bombeo/main/CMakeLists.txt", content: RAW["estacion_bombeo/main/CMakeLists.txt"], note: "Componente main" },
  { path: "estacion_bombeo/main/modbus_rtu.h", content: RAW["estacion_bombeo/main/modbus_rtu.h"], note: "API Modbus" },
  { path: "estacion_bombeo/main/invt.h", content: RAW["estacion_bombeo/main/invt.h"], note: "API del variador" },
  { path: "estacion_bombeo/main/lora_link.h", content: RAW["estacion_bombeo/main/lora_link.h"], note: "API LoRa" },
  ...STATION_FILES.map((f) => ({
    path: `estacion_bombeo/${f.filename}`,
    content: f.code,
    note: f.note,
  })),
  /* ---------- SKETCHES PARA ARDUINO IDE 2.x ---------- */
  ...TANK_FILES.map((f) => ({
    path: `sketches_arduino/tanque_nodo/${f.filename}`,
    content: f.code,
    note: f.note,
  })),
  ...STATION_ARDUINO_FILES.map((f) => ({
    path: `sketches_arduino/estacion_bombeo/${f.filename}`,
    content: f.code,
    note: f.note,
  })),
];

export const DEFAULT_OPEN = [
  "sketches_arduino/estacion_bombeo/estacion_bombeo.ino",
  "sketches_arduino/tanque_nodo/tanque_nodo.ino",
  "sketches_arduino/estacion_bombeo/LEEME.txt",
];

export const PROJECTS = [
  {
    id: "nodo_tanque",
    label: "nodo_tanque",
    chip: "ESP32 · Arduino/PlatformIO",
    accent: "#3fd8cf",
  },
  {
    id: "estacion_bombeo",
    label: "estacion_bombeo",
    chip: "ESP32-S3 · ESP-IDF + LVGL",
    accent: "#ffb63d",
  },
  {
    id: "sketches_arduino/tanque_nodo",
    label: "tanque_nodo · Arduino IDE",
    chip: "ESP32 DevKit",
    accent: "#45e08c",
  },
  {
    id: "sketches_arduino/estacion_bombeo",
    label: "estacion_bombeo · Arduino IDE",
    chip: "ESP32-S3 · 16MB OPI",
    accent: "#3fd8cf",
  },
];

/* ---------- guiones de compilación/flasheo (terminal) ---------- */

export const BUILD_SCRIPTS: Record<string, string[]> = {
  nodo_tanque: [
    "$ pio run -e esp32_tanque",
    "Processing esp32_tanque (platform: espressif32@6.5.0; board: esp32dev; framework: arduino)",
    "Verbose mode can be enabled via `-v, --verbose` option",
    "CONFIGURATION: https://docs.platformio.org/page/boards/espressif32/esp32dev.html",
    "LDF: Library Dependency Finder -> https://bit.ly/configure-pio-ldf",
    "Found 24 compatible libraries",
    "Scanning dependencies...",
    "Dependency Graph",
    "|-- RadioLib @ 6.4.2",
    "Building in release mode",
    "Compiling .pio/build/esp32_tanque/src/tanque_nodo.ino.cpp",
    "Compiling .pio/build/esp32_tanque/src/crc16.cpp",
    "Archiving .pio/build/esp32_tanque/libFrameworkArduino.a",
    "Linking .pio/build/esp32_tanque/firmware.elf",
    "Building .pio/build/esp32_tanque/firmware.bin",
    "esptool.py v4.5.1",
    "RAM:   [==        ]  17.4% (used 57036 bytes from 327680 bytes)",
    "Flash: [===       ]  31.2% (used 409124 bytes from 1310720 bytes)",
    "=== SUCCESS — firmware.bin listo (8.7 s) ===",
  ],
  estacion_bombeo: [
    "$ idf.py build",
    "Executing action: all (aliases: build)",
    "Building estacion_bombeo in directory /home/op/invt/estacion_bombeo",
    "Executing action: reconfigure",
    "-- Component directory .../lvgl does not contain a CMakeLists.txt",
    "-- Found suitable Python 3.11.6",
    "[  4%] Building C object esp-idf/main/CMakeFiles/__idf_main.dir/modbus_rtu.c.obj",
    "[ 17%] Building C object esp-idf/main/CMakeFiles/__idf_main.dir/invt.c.obj",
    "[ 31%] Building C object esp-idf/main/CMakeFiles/__idf_main.dir/lora_link.c.obj",
    "[ 58%] Building C object esp-idf/main/CMakeFiles/__idf_main.dir/ui.c.obj",
    "[ 79%] Building C object esp-idf/main/CMakeFiles/__idf_main.dir/main.c.obj",
    "[100%] Linking C executable invt_station.elf",
    "Generating binary image from built executable.",
    "Generated .../invt_station.bin",
    "Total sizes:",
    "Used static IRAM:     87123 bytes (  43821 remain,  66.7% used)",
    "Used static DRAM:     51276 bytes ( 129812 remain,  28.3% used)",
    "Flash code:          548123 bytes",
    "=== SUCCESS — invt_station.bin listo (14.2 s) ===",
  ],
  "sketches_arduino/tanque_nodo": [
    "$ arduino-cli compile --fqbn esp32:esp32:esp32 sketches_arduino/tanque_nodo",
    "Resolviendo dependencias de librerías...",
    "Usando la librería RadioLib en la versión 6.6.0",
    "Compilando el sketch...",
    "Compilando las librerías...",
    "Compilando el núcleo...",
    "Usando el núcleo precompilado: core-arduino-esp32.a",
    "Ensamblando todo junto...",
    "RAM:   [==        ]  17.8% (usados 58272 bytes de 327680 bytes)",
    "Flash: [===       ]  31.4% (usados 411520 bytes de 1310720 bytes)",
    "=== SUCCESS — tanque_nodo.ino compilado (9.4 s) ===",
  ],
  "sketches_arduino/estacion_bombeo": [
    "$ arduino-cli compile --fqbn esp32:esp32:esp32s3:PSRAM=opi,FlashMode=qio,FlashSize=16M sketches_arduino/estacion_bombeo",
    "Resolviendo dependencias de librerías...",
    "Usando la librería RadioLib en la versión 6.6.0",
    "Usando la librería lvgl en la versión 8.3.11",
    "Compilando el sketch...",
    "Compilando las librerías...",
    "Compilando el núcleo...",
    "Ensamblando todo junto...",
    "RAM:   [====      ]  41.2% (usados 540016 bytes de 1310720 bytes)",
    "Flash: [====      ]  44.7% (usados 7498312 bytes de 16777216 bytes)",
    "=== SUCCESS — estacion_bombeo.ino compilado (21.8 s) ===",
  ],
};

export const FLASH_SCRIPTS: Record<string, string[]> = {
  nodo_tanque: [
    "$ pio run -t upload -e esp32_tanque",
    "Retrieving maximum program size...",
    "Configuring upload protocol...",
    "AVAILABLE: espota, esptool",
    "CURRENT: upload_protocol = esptool",
    "Looking for upload port...",
    "Auto-detected: /dev/ttyUSB0",
    "esptool.py v4.5.1",
    "Serial port /dev/ttyUSB0",
    "Connecting...",
    "Chip is ESP32-D0WD-V3 (revision v3.1)",
    "Writing at 0x00010000... (11 %)",
    "Writing at 0x0003c000... (44 %)",
    "Writing at 0x00061000... (77 %)",
    "Writing at 0x00064000... (100 %)",
    "Wrote 409124 bytes in 5.1s (effective 638.5 kbit/s)...",
    "Hash of data verified.",
    "Hard resetting via RTS pin...",
    "=== SUCCESS — nodo tanque flasheado ===",
  ],
  estacion_bombeo: [
    "$ idf.py -p /dev/ttyACM0 flash",
    "Executing action: flash",
    "Serial port /dev/ttyACM0",
    "Connecting....",
    "Chip is ESP32-S3 (QFN56) (revision v0.2)",
    "Features: WiFi, BLE, Embedded PSRAM 8MB (AP_3v3)",
    "Crystal is 40MHz",
    "Writing at 0x00010000... (8 %)",
    "Writing at 0x00049000... (33 %)",
    "Writing at 0x0008c000... (58 %)",
    "Writing at 0x000c4000... (83 %)",
    "Writing at 0x000de000... (100 %)",
    "Wrote 548123 bytes in 6.9s (effective 634.2 kbit/s)...",
    "Hash of data verified.",
    "Leaving...",
    "Hard resetting via RTS pin...",
    "=== SUCCESS — estación flasheada · idf.py monitor para ver logs ===",
  ],
  "sketches_arduino/tanque_nodo": [
    "$ arduino-cli upload -p COM4 --fqbn esp32:esp32:esp32 sketches_arduino/tanque_nodo",
    "Esptool.py v4.5.1",
    "Puerto serie COM4",
    "Conectando....",
    "Chip is ESP32-D0WD-V3 (revision v3.1)",
    "Writing at 0x00010000... (11 %)",
    "Writing at 0x0003c000... (44 %)",
    "Writing at 0x00064000... (100 %)",
    "Wrote 411520 bytes in 5.3s (effective 620.4 kbit/s)...",
    "Hash of data verified.",
    "Hard resetting via RTS pin...",
    "",
    "$ arduino-cli monitor -p COM4 -c baudrate=115200",
    "[BOOT] nodo tanque — razón: timer",
    "[SENSOR] mediana de 5 disparos: 188 cm -> nivel 46.2%",
    "[BAT] 13.4 V",
    "[LoRa] TX 24 B · CRC ok · 17 dBm",
    "[RTC] deep-sleep 20 s",
    "=== SUCCESS — nodo flasheado y transmitiendo ===",
  ],
  "sketches_arduino/estacion_bombeo": [
    "$ arduino-cli upload -p COM7 --fqbn esp32:esp32:esp32s3:PSRAM=opi,FlashMode=qio,FlashSize=16M sketches_arduino/estacion_bombeo",
    "Esptool.py v4.5.1",
    "Puerto serie COM7",
    "Conectando....",
    "Chip is ESP32-S3 (QFN56) (revision v0.2)",
    "Features: WiFi, BLE, Embedded PSRAM 8MB (AP_3v3)",
    "Writing at 0x00010000... (8 %)",
    "Writing at 0x0008c000... (58 %)",
    "Writing at 0x000de000... (100 %)",
    "Wrote 7498312 bytes in 12.4s (effective 604.1 kbit/s)...",
    "Hash of data verified.",
    "Hard resetting via RTS pin...",
    "",
    "$ arduino-cli monitor -p COM7 -c baudrate=115200",
    "[BOOT] Estacion de bombeo — HMI Waveshare ESP32-S3",
    "[BOOT] modo restaurado: REMOTO",
    "[BOOT] LoRa 915 MHz OK (SF9/125k)",
    "[LoRa] nodo 1 seq=24 nivel=46.2% dist=188cm bat=13.40V",
    "[MB] telemetría GD100: 50.0 Hz · 592.0 V · 15.4 A · 7.5 kW",
    "=== SUCCESS — HMI en pantalla · toque MARCHA/PARO para modo LOCAL ===",
  ],
};

export const PROBLEMS: { sev: "warn" | "info"; file: string; line: number; msg: string }[] = [
  {
    sev: "warn",
    file: "estacion_bombeo/main/lora_link.c",
    line: 96,
    msg: "variable 'last_snr' set but not used [-Wunused-but-set-variable]",
  },
  {
    sev: "info",
    file: "estacion_bombeo/main/ui.c",
    line: 41,
    msg: "colores hardcodeados: considerar usar el tema LV_THEME para dark mode",
  },
  {
    sev: "info",
    file: "nodo_tanque/src/tanque_nodo.ino",
    line: 88,
    msg: "esp_sleep_enable_timer_wakeup usa RTC_DATA_ATTR: verificar retención en su placa",
  },
  {
    sev: "info",
    file: "sketches_arduino/estacion_bombeo/ui.h",
    line: 14,
    msg: "fuentes montserrat por defecto solo cubren ASCII: para acentos, generar fuente con lv_font_conv",
  },
];
