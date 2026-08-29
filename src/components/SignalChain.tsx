interface Props {
  modbusOk: boolean;
  running: boolean;
  freqHz: number;
  vdc: number;
  rssi: number;
  snr: number;
  nodeOffline: boolean;
  hmiLocal: boolean;
}

function Node({
  x,
  w,
  name,
  sub,
  tag,
  led,
  ledPulse = true,
}: {
  x: number;
  w: number;
  name: string;
  sub: string;
  tag: string;
  led: string;
  ledPulse?: boolean;
}) {
  return (
    <g>
      <rect x={x} y="62" width={w} height="72" rx="8" fill="#0d2138" stroke="#1c3a5e" strokeWidth="1.2" />
      <rect x={x} y="62" width={w} height="72" rx="8" fill="none" stroke="#2e5a8e" strokeWidth="0.5" opacity="0.5" />
      <circle
        cx={x + w - 13}
        cy="75"
        r="3.4"
        fill={led}
        className={ledPulse ? "led-pulse" : ""}
        style={{ filter: `drop-shadow(0 0 4px ${led})` }}
      />
      <text x={x + 12} y="90" fontFamily="Chakra Petch" fontSize="11.5" fontWeight="600" fill="#dce9f8" letterSpacing="0.5">
        {name}
      </text>
      <text x={x + 12} y="106" fontFamily="IBM Plex Mono" fontSize="8.5" fill="#8fa9c9">
        {sub}
      </text>
      <line x1={x + 12} y1="115" x2={x + w - 12} y2="115" stroke="#1c3a5e" strokeWidth="1" />
      <text x={x + 12} y="126" fontFamily="IBM Plex Mono" fontSize="7" fill="#587599" letterSpacing="1.2">
        {tag}
      </text>
    </g>
  );
}

/**
 * Cadena viva: NODO TANQUE ESP32 ⇄ LoRa 915 MHz ⇄ HMI LOCAL (maestro Modbus) ⇄ RS485 ⇄ INVT GD100
 */
export default function SignalChain({
  modbusOk,
  running,
  freqHz,
  vdc,
  rssi,
  snr,
  nodeOffline,
  hmiLocal,
}: Props) {
  return (
    <svg viewBox="0 0 780 150" className="w-full" role="img" aria-label="Cadena de comunicación">
      <defs>
        <linearGradient id="dcGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffb63d" />
          <stop offset="100%" stopColor="#ffb63d" stopOpacity="0.25" />
        </linearGradient>
      </defs>

      {/* ---- Array solar sobre el variador ---- */}
      <rect x="612" y="6" width="142" height="38" rx="7" fill="#0d2138" stroke="#1c3a5e" strokeWidth="1.2" />
      <circle cx="742" cy="17" r="3" fill="#ffb63d" className="led-pulse" style={{ filter: "drop-shadow(0 0 4px #ffb63d)" }} />
      <text x="624" y="24" fontFamily="Chakra Petch" fontSize="10.5" fontWeight="600" fill="#ffb63d" letterSpacing="0.6">
        ARRAY SOLAR
      </text>
      <text x="624" y="37" fontFamily="IBM Plex Mono" fontSize="8" fill="#8fa9c9">
        MPPT · Vdc {vdc.toFixed(0)} V
      </text>
      <line x1="683" y1="44" x2="683" y2="62" stroke="url(#dcGrad)" strokeWidth="2.5" className={running ? "dash-flow" : ""} />
      <text x="690" y="56" fontFamily="IBM Plex Mono" fontSize="7" fill="#ffb63d">DC+</text>

      {/* ---- enlace LoRa (nodo tanque ⇄ HMI) ---- */}
      <line x1="176" y1="98" x2="300" y2="98" stroke={nodeOffline ? "#7a2c38" : "#1c3a5e"} strokeWidth="1.6" strokeDasharray={nodeOffline ? "4 5" : "none"} />
      {!nodeOffline && (
        <>
          <line x1="176" y1="98" x2="300" y2="98" stroke="#3fd8cf" strokeWidth="1.6" className="dash-slow" opacity="0.9" />
          <circle r="3.4" fill="#3fd8cf" style={{ filter: "drop-shadow(0 0 5px #3fd8cf)" }}>
            <animateMotion dur="1.5s" repeatCount="indefinite" path="M176 98 L300 98" />
          </circle>
          <circle r="2.6" fill="#bffff6">
            <animateMotion dur="1.5s" begin="0.75s" repeatCount="indefinite" path="M300 98 L176 98" />
          </circle>
          <text x="238" y="86" textAnchor="middle" fontFamily="Chakra Petch" fontSize="10" fontWeight="600" fill="#3fd8cf" letterSpacing="1.4">
            LoRa · 915 MHz
          </text>
          <text x="238" y="116" textAnchor="middle" fontFamily="IBM Plex Mono" fontSize="8" fill="#587599">
            RSSI {rssi} dBm · SNR {snr} dB
          </text>
        </>
      )}
      {nodeOffline && (
        <>
          <text x="238" y="86" textAnchor="middle" fontFamily="Chakra Petch" fontSize="10" fontWeight="600" fill="#ff6b6b" letterSpacing="1.4">
            LoRa · SIN PORTADORA
          </text>
          <text x="238" y="116" textAnchor="middle" fontFamily="IBM Plex Mono" fontSize="8" fill="#ff6b6b" className="blink">
            NODO CAÍDO — SIN RSSI
          </text>
        </>
      )}

      {/* ---- enlace RS485 (HMI ⇄ INVT) ---- */}
      <line x1="470" y1="98" x2="600" y2="98" stroke={modbusOk ? "#1c3a5e" : "#a03a48"} strokeWidth="1.6" strokeDasharray={modbusOk ? "none" : "5 5"} />
      {modbusOk ? (
        <>
          <line x1="470" y1="98" x2="600" y2="98" stroke="#ffb63d" strokeWidth="1.6" className="dash-slow" opacity="0.85" />
          <circle r="3.4" fill="#ffb63d" style={{ filter: "drop-shadow(0 0 5px #ffb63d)" }}>
            <animateMotion dur="1.15s" repeatCount="indefinite" path="M470 98 L600 98" />
          </circle>
          <circle r="2.6" fill="#ffe3ae">
            <animateMotion dur="1.15s" begin="0.6s" repeatCount="indefinite" path="M600 98 L470 98" />
          </circle>
          <text x="535" y="116" textAnchor="middle" fontFamily="IBM Plex Mono" fontSize="8" fill="#587599">
            9600 bps · 8N1 · ID 01
          </text>
        </>
      ) : (
        <text x="535" y="116" textAnchor="middle" fontFamily="IBM Plex Mono" fontSize="8" fill="#ff6b6b" className="blink">
          SIN RESPUESTA
        </text>
      )}
      <text x="535" y="86" textAnchor="middle" fontFamily="Chakra Petch" fontSize="10" fontWeight="600" fill="#ffb63d" letterSpacing="1.4">
        RS485 · MODBUS RTU
      </text>

      {/* ---- nodos ---- */}
      <Node
        x={14}
        w={162}
        name="NODO TANQUE"
        sub="ESP32 · HC-SR04 · Batt"
        tag={nodeOffline ? "FUERA DE LÍNEA" : "ESTACIÓN REMOTA"}
        led={nodeOffline ? "#ff6b6b" : "#45e08c"}
        ledPulse={!nodeOffline}
      />
      <Node
        x={300}
        w={170}
        name="HMI LOCAL"
        sub="ESP32-S3 · Touch-LCD-5"
        tag={hmiLocal ? "MAESTRO · MODO LOCAL" : "MAESTRO MODBUS RS485"}
        led={nodeOffline ? "#ffb63d" : hmiLocal ? "#ffb63d" : "#45e08c"}
      />
      <Node
        x={600}
        w={166}
        name="INVT GD100"
        sub={`${freqHz.toFixed(1)} Hz · ${running ? "EN MARCHA" : "STANDBY"}`}
        tag="011G-4-PV · 11 kW"
        led={running ? "#45e08c" : "#587599"}
        ledPulse={running}
      />
    </svg>
  );
}
