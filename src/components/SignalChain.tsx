interface Props {
  modbusOk: boolean;
  running: boolean;
  freqHz: number;
  vdc: number;
  rssi: number;
  snr: number;
}

function Node({
  x,
  w,
  name,
  sub,
  led,
  ledPulse = true,
}: {
  x: number;
  w: number;
  name: string;
  sub: string;
  led: string;
  ledPulse?: boolean;
}) {
  return (
    <g>
      <rect x={x} y="62" width={w} height="70" rx="8" fill="#0d2138" stroke="#1c3a5e" strokeWidth="1.2" />
      <rect x={x} y="62" width={w} height="70" rx="8" fill="none" stroke="#2e5a8e" strokeWidth="0.5" opacity="0.5" />
      <circle cx={x + w - 13} cy="75" r="3.4" fill={led} className={ledPulse ? "led-pulse" : ""} style={{ filter: `drop-shadow(0 0 4px ${led})` }} />
      <text x={x + 12} y="90" fontFamily="Chakra Petch" fontSize="12" fontWeight="600" fill="#dce9f8" letterSpacing="0.5">
        {name}
      </text>
      <text x={x + 12} y="106" fontFamily="IBM Plex Mono" fontSize="8.5" fill="#8fa9c9">
        {sub}
      </text>
      <line x1={x + 12} y1="115" x2={x + w - 12} y2="115" stroke="#1c3a5e" strokeWidth="1" />
      <text x={x + 12} y="125" fontFamily="IBM Plex Mono" fontSize="7" fill="#587599" letterSpacing="1">
        {x < 200 ? "NODO REMOTO" : x < 500 ? "PUENTE RADIO" : "VARIADOR"}
      </text>
    </g>
  );
}

/** Diagrama vivo: ESP32 → LoRa → Conversor → RS485 → INVT GD100 ← Array solar */
export default function SignalChain({ modbusOk, running, freqHz, vdc, rssi, snr }: Props) {
  const linkColor = modbusOk ? "#1c3a5e" : "#7a2c38";
  return (
    <svg viewBox="0 0 780 148" className="w-full" role="img" aria-label="Cadena de comunicación">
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

      {/* ---- enlaces ---- */}
      {/* LoRa */}
      <line x1="176" y1="97" x2="300" y2="97" stroke={linkColor} strokeWidth="1.6" />
      <line x1="176" y1="97" x2="300" y2="97" stroke="#3fd8cf" strokeWidth="1.6" className="dash-slow" opacity="0.9" />
      {modbusOk && (
        <>
          <circle r="3.4" fill="#3fd8cf" style={{ filter: "drop-shadow(0 0 5px #3fd8cf)" }}>
            <animateMotion dur="1.5s" repeatCount="indefinite" path="M176 97 L300 97" />
          </circle>
          <circle r="2.6" fill="#bffff6">
            <animateMotion dur="1.5s" begin="0.75s" repeatCount="indefinite" path="M300 97 L176 97" />
          </circle>
        </>
      )}
      <text x="238" y="86" textAnchor="middle" fontFamily="Chakra Petch" fontSize="10" fontWeight="600" fill="#3fd8cf" letterSpacing="1.4">
        LoRa · 915 MHz
      </text>
      <text x="238" y="114" textAnchor="middle" fontFamily="IBM Plex Mono" fontSize="8" fill="#587599">
        RSSI {rssi} dBm · SNR {snr} dB
      </text>

      {/* RS485 */}
      <line x1="470" y1="97" x2="600" y2="97" stroke={modbusOk ? "#1c3a5e" : "#a03a48"} strokeWidth="1.6" strokeDasharray={modbusOk ? "none" : "5 5"} />
      {modbusOk ? (
        <>
          <line x1="470" y1="97" x2="600" y2="97" stroke="#ffb63d" strokeWidth="1.6" className="dash-slow" opacity="0.85" />
          <circle r="3.4" fill="#ffb63d" style={{ filter: "drop-shadow(0 0 5px #ffb63d)" }}>
            <animateMotion dur="1.15s" repeatCount="indefinite" path="M470 97 L600 97" />
          </circle>
          <circle r="2.6" fill="#ffe3ae">
            <animateMotion dur="1.15s" begin="0.6s" repeatCount="indefinite" path="M600 97 L470 97" />
          </circle>
          <text x="535" y="114" textAnchor="middle" fontFamily="IBM Plex Mono" fontSize="8" fill="#587599">
            9600 bps · 8N1 · ID 01
          </text>
        </>
      ) : (
        <text x="535" y="114" textAnchor="middle" fontFamily="IBM Plex Mono" fontSize="8" fill="#ff6b6b" className="blink">
          SIN RESPUESTA
        </text>
      )}
      <text x="535" y="86" textAnchor="middle" fontFamily="Chakra Petch" fontSize="10" fontWeight="600" fill="#ffb63d" letterSpacing="1.4">
        RS485 · MODBUS RTU
      </text>

      {/* ---- nodos ---- */}
      <Node x={14} w={162} name="ESTACIÓN ESP32" sub="Nivel · Batería · Lógica" led={modbusOk ? "#45e08c" : "#ffb63d"} />
      <Node x={300} w={170} name="CONVERSOR LoRa" sub="RS485 ⇄ radio 915 MHz" led={modbusOk ? "#45e08c" : "#ff6b6b"} />
      <Node
        x={600}
        w={166}
        name="INVT GD100"
        sub={`${freqHz.toFixed(1)} Hz · ${running ? "EN MARCHA" : "STANDBY"}`}
        led={running ? "#45e08c" : "#587599"}
        ledPulse={running}
      />
    </svg>
  );
}
