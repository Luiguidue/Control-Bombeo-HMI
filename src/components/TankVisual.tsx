interface Props {
  level: number; // 0..100 (nivel filtrado por mediana)
  running: boolean;
  distanceCm: number;
  sampling: boolean; // ventana de disparo del sensor
}

const WAVE =
  "M0 6 Q12.5 0 25 6 T50 6 T75 6 T100 6 T125 6 T150 6 T175 6 T200 6 T225 6 T250 6 T275 6 T300 6 L300 42 L0 42 Z";

/** Tanque 200 KL con superficie ondulada, sensor ultrasónico HC-SR04 y tuberías animadas */
export default function TankVisual({ level, running, distanceCm, sampling }: Props) {
  const top = 42;
  const bottom = 280;
  const h = bottom - top;
  const waterY = bottom - (Math.min(100, Math.max(0, level)) / 100) * h;
  const ticks = [0, 25, 50, 75, 100];

  return (
    <svg viewBox="0 0 250 330" className="h-60 w-auto sm:h-64" role="img" aria-label="Nivel del tanque">
      <defs>
        <linearGradient id="waterGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#46e5d9" stopOpacity="0.92" />
          <stop offset="45%" stopColor="#1a8fbf" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#0e5f92" stopOpacity="0.95" />
        </linearGradient>
        <linearGradient id="tankGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#12294a" />
          <stop offset="50%" stopColor="#0b1d37" />
          <stop offset="100%" stopColor="#12294a" />
        </linearGradient>
        <clipPath id="tankClip">
          <rect x="66" y={top} width="118" height={h} rx="10" />
        </clipPath>
      </defs>

      {/* sombra base */}
      <ellipse cx="125" cy="308" rx="78" ry="7" fill="#000" opacity="0.35" />

      {/* tubería impulsión (bomba → tanque) */}
      <text x="8" y="50" fontFamily="IBM Plex Mono" fontSize="7" fill="#587599" letterSpacing="1.5">
        IMPULSIÓN
      </text>
      <rect x="6" y="56" width="60" height="11" rx="2" fill="#14304e" stroke="#1c3a5e" />
      {running ? (
        <line x1="8" y1="61.5" x2="64" y2="61.5" stroke="#3fd8cf" strokeWidth="3" className="dash-flow" />
      ) : (
        <line x1="8" y1="61.5" x2="64" y2="61.5" stroke="#24466e" strokeWidth="3" strokeDasharray="2 6" />
      )}

      {/* tubería consumo (salida a red) */}
      <text x="242" y="246" textAnchor="end" fontFamily="IBM Plex Mono" fontSize="7" fill="#587599" letterSpacing="1.5">
        CONSUMO
      </text>
      <rect x="184" y="252" width="60" height="11" rx="2" fill="#14304e" stroke="#1c3a5e" />
      <line x1="186" y1="257.5" x2="242" y2="257.5" stroke="#8fa9c9" strokeWidth="3" className="dash-slow" opacity="0.8" />

      {/* patas */}
      <rect x="78" y="286" width="11" height="18" rx="2" fill="#14304e" stroke="#1c3a5e" />
      <rect x="161" y="286" width="11" height="18" rx="2" fill="#14304e" stroke="#1c3a5e" />

      {/* cuerpo del tanque */}
      <rect x="54" y="30" width="142" height="9" rx="3.5" fill="#16304f" stroke="#2e5a8e" strokeWidth="0.8" />
      <rect x="60" y="36" width="130" height="250" rx="12" fill="url(#tankGrad)" stroke="#2e5a8e" strokeWidth="1.4" />

      {/* agua */}
      <g clipPath="url(#tankClip)">
        <rect x="66" y={waterY} width="118" height={bottom - waterY + 4} fill="url(#waterGrad)" />
        <g transform={`translate(66 ${waterY - 6})`}>
          <path d={WAVE} fill="#bffff6" opacity="0.28" className="anim-wave-b" />
        </g>
        <g transform={`translate(66 ${waterY - 6})`}>
          <path d={WAVE} fill="#5ff0e4" opacity="0.85" className="anim-wave-a" />
        </g>
        {/* burbujas cuando la bomba impulsa */}
        {running && (
          <g fill="#d8fffb">
            <circle cx="92" cy="276" r="2.2" className="bubble" style={{ animationDelay: "0s" }} />
            <circle cx="118" cy="278" r="3" className="bubble" style={{ animationDelay: "1.3s" }} />
            <circle cx="146" cy="275" r="1.8" className="bubble" style={{ animationDelay: "2.2s" }} />
            <circle cx="164" cy="277" r="2.6" className="bubble" style={{ animationDelay: "3.1s" }} />
          </g>
        )}
      </g>

      {/* regla de nivel */}
      {ticks.map((t) => {
        const y = bottom - (t / 100) * h;
        return (
          <g key={t}>
            <line x1="186" y1={y} x2="193" y2={y} stroke="#2e5a8e" strokeWidth="1" />
            <text x="197" y={y + 2.5} fontFamily="IBM Plex Mono" fontSize="7.5" fill="#587599">
              {t}
            </text>
          </g>
        );
      })}

      {/* sensor ultrasónico + cono de medición */}
      <rect x="101" y="12" width="48" height="17" rx="4" fill="#14304e" stroke="#2e5a8e" />
      <circle cx="115" cy="20.5" r="4" fill="#0b1d37" stroke="#3fd8cf" strokeWidth="1" />
      <circle cx="135" cy="20.5" r="4" fill="#0b1d37" stroke="#3fd8cf" strokeWidth="1" />
      <text x="125" y="8" textAnchor="middle" fontFamily="IBM Plex Mono" fontSize="7" fill="#587599" letterSpacing="1">
        HC-SR04
      </text>
      <path d={`M125 32 L109 ${waterY} L141 ${waterY} Z`} fill="#3fd8cf" opacity={sampling ? 0.14 : 0.06} />
      <line x1="125" y1="32" x2="125" y2={waterY} stroke="#3fd8cf" strokeWidth="1.2" className={sampling ? "dash-flow" : "dash-slow"} opacity="0.8" />

      {/* arcos de eco durante la ventana de disparo (mediana de 5) */}
      {sampling && (
        <g stroke="#3fd8cf" fill="none" strokeWidth="1.3">
          <path d="M117 40 a8 8 0 0 0 16 0" className="led-fast" opacity="0.9" />
          <path d="M112 44 a13 13 0 0 0 26 0" className="led-fast" opacity="0.65" style={{ animationDelay: "0.25s" }} />
          <path d="M107 48 a18 18 0 0 0 36 0" className="led-fast" opacity="0.4" style={{ animationDelay: "0.5s" }} />
        </g>
      )}

      <text x="52" y="20" textAnchor="end" fontFamily="IBM Plex Mono" fontSize="10" fill="#3fd8cf" fontWeight="600">
        {distanceCm.toFixed(0)} cm
      </text>
      <text x="52" y="29" textAnchor="end" fontFamily="IBM Plex Mono" fontSize="6.5" fill="#587599">
        distancia
      </text>

      {/* placa de identificación */}
      <rect x="96" y="290" width="58" height="12" rx="2" fill="#0b1d37" stroke="#1c3a5e" />
      <text x="125" y="298.5" textAnchor="middle" fontFamily="Chakra Petch" fontSize="7" fill="#8fa9c9" letterSpacing="1.2">
        TK-01 · 200 KL
      </text>
    </svg>
  );
}
