import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

const base = (p: P) => {
  const { size = 16, ...rest } = p;
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    ...rest,
  };
};

export const IconSun = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M19.4 4.6l-1.8 1.8M6.4 17.6l-1.8 1.8" />
  </svg>
);

export const IconDrop = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3.2S6 10 6 14.5a6 6 0 0 0 12 0C18 10 12 3.2 12 3.2Z" />
    <path d="M9.2 14.8a2.8 2.8 0 0 0 2.6 2.9" />
  </svg>
);

export const IconPump = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    <path d="M12 4a8 8 0 0 1 8 8M12 20a8 8 0 0 1-8-8" opacity=".45" />
    <path d="M12 10.4c.9-2 2.6-2.6 4.4-2.2M13.6 12c2 .9 2.6 2.6 2.2 4.4M12 13.6c-.9 2-2.6 2.6-4.4 2.2M10.4 12c-2-.9-2.6-2.6-2.2-4.4" />
  </svg>
);

export const IconChip = (p: P) => (
  <svg {...base(p)}>
    <rect x="6" y="6" width="12" height="12" rx="2" />
    <rect x="10" y="10" width="4" height="4" />
    <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
  </svg>
);

export const IconRadio = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    <path d="M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M5.6 18.4a9 9 0 0 1 0-12.8M18.4 5.6a9 9 0 0 1 0 12.8" />
  </svg>
);

export const IconGateway = (p: P) => (
  <svg {...base(p)}>
    <rect x="3" y="7" width="18" height="10" rx="2" />
    <path d="M7 11h4M7 13.5h2.5" />
    <circle cx="16.5" cy="12" r="1.2" fill="currentColor" stroke="none" />
  </svg>
);

export const IconDrive = (p: P) => (
  <svg {...base(p)}>
    <rect x="4" y="3" width="16" height="18" rx="2" />
    <rect x="7" y="6" width="10" height="4" rx="0.8" />
    <path d="M7 14h2M11 14h2M15 14h2M7 17.5h2M11 17.5h6" />
  </svg>
);

export const IconBolt = (p: P) => (
  <svg {...base(p)}>
    <path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H13L13 2Z" />
  </svg>
);

export const IconGauge = (p: P) => (
  <svg {...base(p)}>
    <path d="M4.5 18.5a8.5 8.5 0 1 1 15 0" />
    <path d="M12 13.8 15.5 9" />
    <circle cx="12" cy="14.5" r="1.4" fill="currentColor" stroke="none" />
  </svg>
);

export const IconBattery = (p: P) => (
  <svg {...base(p)}>
    <rect x="2.5" y="8" width="17" height="9" rx="1.6" />
    <path d="M22 11v3" />
    <path d="M6 11v3M9.5 11v3M13 11v3" />
  </svg>
);

export const IconRuler = (p: P) => (
  <svg {...base(p)}>
    <rect x="9" y="2.5" width="6" height="19" rx="1.2" />
    <path d="M9 6.5h2.6M9 10h4M9 13.5h2.6M9 17h4" />
  </svg>
);

export const IconWaves = (p: P) => (
  <svg {...base(p)}>
    <path d="M2 8c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2" />
    <path d="M2 13c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2" />
    <path d="M2 18c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2" />
  </svg>
);

export const IconAuto = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 12a8 8 0 0 1 13.6-5.7M20 12a8 8 0 0 1-13.6 5.7" />
    <path d="M17.8 3v3.6h-3.6M6.2 21v-3.6h3.6" />
    <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
  </svg>
);

export const IconWrench = (p: P) => (
  <svg {...base(p)}>
    <path d="M14.2 6.3a4.4 4.4 0 0 0-5.9 5.5L3 17.1a2 2 0 1 0 2.9 2.9l5.3-5.3a4.4 4.4 0 0 0 5.5-5.9L13.6 12l-2.5-2.5 3.1-3.2Z" />
  </svg>
);

export const IconPlay = (p: P) => (
  <svg {...base(p)}>
    <path d="M7 4.8v14.4L19 12 7 4.8Z" fill="currentColor" stroke="none" />
  </svg>
);

export const IconStop = (p: P) => (
  <svg {...base(p)}>
    <rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none" />
  </svg>
);

export const IconRefresh = (p: P) => (
  <svg {...base(p)}>
    <path d="M20 12a8 8 0 1 1-2.9-6.2" />
    <path d="M20 3v4.5h-4.5" />
  </svg>
);

export const IconTerminal = (p: P) => (
  <svg {...base(p)}>
    <path d="m5 7 5 5-5 5M12.5 17.5H19" />
  </svg>
);

export const IconAlert = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3.5 2.5 20h19L12 3.5Z" />
    <path d="M12 10v4.5" />
    <circle cx="12" cy="17.2" r="0.9" fill="currentColor" stroke="none" />
  </svg>
);

export const IconPanel = (p: P) => (
  <svg {...base(p)}>
    <rect x="3" y="4" width="8" height="16" rx="1" transform="skewX(-8)" />
    <rect x="13" y="4" width="8" height="16" rx="1" transform="skewX(-8)" />
    <path d="M6.5 8.5h2M16.5 8.5h2" />
  </svg>
);

export const IconSignal = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 19.5v-4M9.3 19.5v-8M14.6 19.5V6.5M20 19.5v-16" />
  </svg>
);

export const IconClock = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);

export const IconLock = (p: P) => (
  <svg {...base(p)}>
    <rect x="5" y="10.5" width="14" height="10" rx="2" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </svg>
);
