export type PreviewInstrumentId =
  | 'single'
  | 'harp'
  | 'harmonium'
  | 'custom'
  | 'piano'
  | 'drums'
  | 'tabla'
  | 'kalimba'
  | 'xylophone'
  | 'ukulele';

/**
 * Original procedural SVG instrument previews tailored to each instrument's visual identity.
 * No external stock imagery is used anywhere.
 */
export function InstrumentPreviewSvg({
  id,
  className = 'h-full w-full',
}: {
  id: PreviewInstrumentId | string;
  className?: string;
}) {
  if (id === 'piano') {
    const whites = Array.from({ length: 14 }, (_, i) => i);
    const blacks = [0, 1, 3, 4, 5, 7, 8, 10, 11, 12];
    return (
      <svg viewBox="0 0 280 140" fill="none" className={className} aria-hidden="true">
        <defs>
          <linearGradient id="pn-ebony" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1B1C22" />
            <stop offset="100%" stopColor="#0D0E12" />
          </linearGradient>
        </defs>
        <rect width="280" height="140" fill="#101116" />
        <rect x="18" y="18" width="244" height="104" rx="8" fill="url(#pn-ebony)" stroke="#DDB77A" strokeOpacity="0.32" />
        <rect x="28" y="29" width="224" height="3" fill="#DDB77A" fillOpacity="0.55" />
        {whites.map((i) => {
          const active = i === 4 || i === 6 || i === 8;
          return (
            <rect
              key={i}
              x={28 + i * 16}
              y={34}
              width="14.6"
              height="78"
              rx="2"
              fill={active ? '#DDB77A' : '#F3EFE6'}
              fillOpacity={active ? 0.94 : 0.94}
            />
          );
        })}
        {blacks.map((idx) => (
          <rect
            key={idx}
            x={28 + idx * 16 + 10.2}
            y={34}
            width="9.5"
            height="48"
            rx="1.5"
            fill="#141519"
            stroke="#34363E"
            strokeWidth="0.6"
          />
        ))}
      </svg>
    );
  }

  if (id === 'drums') {
    return (
      <svg viewBox="0 0 280 140" fill="none" className={className} aria-hidden="true">
        <rect width="280" height="140" fill="#101116" />
        <ellipse cx="140" cy="84" rx="115" ry="48" fill="#E9A36B" fillOpacity="0.06" />
        {/* Cymbals */}
        <ellipse cx="64" cy="40" rx="34" ry="12" fill="#9E7E43" fillOpacity="0.85" stroke="#DDB77A" strokeWidth="1.2" />
        <ellipse cx="64" cy="40" rx="7" ry="2.5" fill="#1B1917" />
        <ellipse cx="218" cy="42" rx="36" ry="13" fill="#8C6E39" fillOpacity="0.85" stroke="#DDB77A" strokeWidth="1.2" />
        <ellipse cx="218" cy="42" rx="7" ry="2.5" fill="#1B1917" />
        {/* Kick */}
        <circle cx="140" cy="90" r="34" fill="#1E2028" stroke="#8C96A8" strokeOpacity="0.55" strokeWidth="2.5" />
        <circle cx="140" cy="90" r="24" stroke="#E9A36B" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="3 3" />
        {/* Toms */}
        <ellipse cx="114" cy="54" rx="20" ry="12" fill="#2A2D36" stroke="#CBD2DE" strokeOpacity="0.45" strokeWidth="1.5" />
        <ellipse cx="166" cy="54" rx="22" ry="13" fill="#2A2D36" stroke="#CBD2DE" strokeOpacity="0.45" strokeWidth="1.5" />
        {/* Snare */}
        <ellipse cx="88" cy="86" rx="22" ry="13" fill="#E8E4DA" fillOpacity="0.92" stroke="#8C96A8" strokeWidth="2" />
        {/* Floor Tom */}
        <ellipse cx="196" cy="88" rx="25" ry="15" fill="#2A2D36" stroke="#CBD2DE" strokeOpacity="0.45" strokeWidth="1.5" />
        {/* Hi-hat */}
        <ellipse cx="48" cy="70" rx="22" ry="8" fill="#B69553" fillOpacity="0.9" stroke="#F0D4A2" strokeWidth="1" />
      </svg>
    );
  }

  if (id === 'tabla') {
    return (
      <svg viewBox="0 0 280 140" fill="none" className={className} aria-hidden="true">
        <defs>
          <radialGradient id="tb-glow" cx="50%" cy="55%" r="55%">
            <stop offset="0%" stopColor="#E9A36B" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#0D0E12" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="280" height="140" fill="#101116" />
        <ellipse cx="140" cy="74" rx="125" ry="56" fill="url(#tb-glow)" />
        {/* Bayan (larger left metal drum) */}
        <circle cx="96" cy="74" r="46" fill="#32353D" stroke="#B6B9C4" strokeOpacity="0.45" strokeWidth="2.5" />
        <circle cx="96" cy="74" r="39" fill="#E7D8BE" stroke="#5A3924" strokeWidth="3.5" />
        <circle cx="106" cy="68" r="15" fill="#181615" />
        {/* Dayan (smaller right wooden drum) */}
        <circle cx="192" cy="74" r="35" fill="#5A3520" stroke="#DDB77A" strokeOpacity="0.4" strokeWidth="2" />
        <circle cx="192" cy="74" r="29" fill="#EADBC2" stroke="#4D2D1B" strokeWidth="3" />
        <circle cx="192" cy="74" r="13" fill="#181615" />
      </svg>
    );
  }

  if (id === 'kalimba') {
    const tines = Array.from({ length: 11 }, (_, i) => {
      const dist = Math.abs(i - 5);
      const len = 84 - dist * 8;
      return { x: 84 + i * 11, len, active: i === 5 || i === 7 };
    });
    return (
      <svg viewBox="0 0 280 140" fill="none" className={className} aria-hidden="true">
        <rect width="280" height="140" fill="#101116" />
        <rect x="64" y="14" width="152" height="114" rx="18" fill="#5C3A24" stroke="#DDB77A" strokeOpacity="0.35" strokeWidth="1.5" />
        <circle cx="140" cy="86" r="22" fill="#1B120C" stroke="#8C6240" strokeWidth="2" />
        <rect x="74" y="26" width="132" height="6" rx="2" fill="#C9CDD6" fillOpacity="0.65" />
        {tines.map((t, i) => (
          <rect
            key={i}
            x={t.x - 3}
            y={24}
            width="6"
            height={t.len}
            rx="3"
            fill={t.active ? '#72D9C2' : '#D9DCE3'}
            fillOpacity={t.active ? 0.95 : 0.85}
          />
        ))}
      </svg>
    );
  }

  if (id === 'xylophone') {
    const colors = ['#E47878', '#E9A36B', '#DDB77A', '#8DD69E', '#72D9C2', '#82AEE6', '#A995EF', '#E58FB9'];
    return (
      <svg viewBox="0 0 280 140" fill="none" className={className} aria-hidden="true">
        <rect width="280" height="140" fill="#101116" />
        <line x1="36" y1="36" x2="246" y2="52" stroke="#5A5D66" strokeWidth="4" strokeLinecap="round" />
        <line x1="36" y1="104" x2="246" y2="88" stroke="#5A5D66" strokeWidth="4" strokeLinecap="round" />
        {colors.map((c, i) => {
          const h = 92 - i * 7;
          const y = (140 - h) / 2;
          return (
            <g key={c}>
              <rect x={36 + i * 27} y={y} width="21" height={h} rx="4" fill={c} fillOpacity="0.88" />
              <circle cx={46.5 + i * 27} cy={y + 12} r="2.2" fill="#17191F" />
              <circle cx={46.5 + i * 27} cy={y + h - 12} r="2.2" fill="#17191F" />
            </g>
          );
        })}
      </svg>
    );
  }

  if (id === 'ukulele') {
    return (
      <svg viewBox="0 0 280 140" fill="none" className={className} aria-hidden="true">
        <rect width="280" height="140" fill="#101116" />
        {/* Warm koa-inspired body */}
        <circle cx="96" cy="70" r="46" fill="#6E4022" stroke="#DDB77A" strokeOpacity="0.35" strokeWidth="1.5" />
        <circle cx="144" cy="70" r="31" fill="#6E4022" stroke="#DDB77A" strokeOpacity="0.25" strokeWidth="1" />
        <circle cx="132" cy="70" r="16" fill="#140E0A" stroke="#DDB77A" strokeOpacity="0.55" strokeWidth="2" />
        {/* Bridge */}
        <rect x="74" y="50" width="9" height="40" rx="2" fill="#2A190E" />
        {/* Neck / Fretboard */}
        <rect x="150" y="55" width="110" height="30" rx="3" fill="#2C1B12" stroke="#DDB77A" strokeOpacity="0.28" />
        {[168, 186, 204, 222, 240].map((fx) => (
          <line key={fx} x1={fx} y1="55" x2={fx} y2="85" stroke="#DDB77A" strokeOpacity="0.6" strokeWidth="1.2" />
        ))}
        {[61, 67, 73, 79].map((sy, i) => (
          <line
            key={sy}
            x1="78"
            y1={sy}
            x2="260"
            y2={sy}
            stroke={i === 1 ? '#72D9C2' : '#F3F0E9'}
            strokeOpacity={i === 1 ? 0.95 : 0.72}
            strokeWidth={1.3 - i * 0.12}
          />
        ))}
      </svg>
    );
  }

  if (id === 'single') {
    return (
      <svg viewBox="0 0 280 140" fill="none" className={className} aria-hidden="true">
        <defs>
          <radialGradient id="sg-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#72D9C2" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#0D0E12" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="280" height="140" fill="#12141A" />
        <ellipse cx="140" cy="70" rx="95" ry="62" fill="url(#sg-glow)" />
        <path d="M140 16 C160 44, 120 96, 140 124" stroke="#72D9C2" strokeOpacity="0.26" strokeWidth="6" strokeLinecap="round" />
        <path d="M140 16 C152 46, 128 94, 140 124" stroke="#72D9C2" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="140" y1="16" x2="140" y2="124" stroke="#F3F0E9" strokeOpacity="0.18" strokeDasharray="3 4" />
        <circle cx="140" cy="16" r="4" fill="#DDB77A" />
        <circle cx="140" cy="124" r="4" fill="#DDB77A" />
        <circle cx="145" cy="54" r="10" stroke="#72D9C2" strokeOpacity="0.4" strokeWidth="1" />
        <circle cx="145" cy="54" r="3" fill="#F3F0E9" />
      </svg>
    );
  }

  if (id === 'harp') {
    const strings = Array.from({ length: 8 }, (_, i) => ({
      x: 44 + i * 27.5,
      topY: 22 + i * 2.5,
      botY: 118 - i * 1.2,
      active: i === 2 || i === 5,
    }));
    return (
      <svg viewBox="0 0 280 140" fill="none" className={className} aria-hidden="true">
        <defs>
          <radialGradient id="hp-glow" cx="46%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#DDB77A" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#0D0E12" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="280" height="140" fill="#12141A" />
        <ellipse cx="140" cy="70" rx="125" ry="62" fill="url(#hp-glow)" />
        <path d="M36 22 Q140 16 244 42" stroke="#DDB77A" strokeOpacity="0.35" strokeWidth="1.5" />
        <path d="M36 118 L244 109" stroke="#DDB77A" strokeOpacity="0.22" strokeWidth="1.5" />
        {strings.map((s, idx) => (
          <g key={idx}>
            {s.active && (
              <line x1={s.x} y1={s.topY} x2={s.x} y2={s.botY} stroke="#72D9C2" strokeOpacity="0.28" strokeWidth="7" strokeLinecap="round" />
            )}
            <line
              x1={s.x}
              y1={s.topY}
              x2={s.x}
              y2={s.botY}
              stroke={s.active ? '#72D9C2' : '#DDB77A'}
              strokeOpacity={s.active ? 0.95 : 0.55 + idx * 0.04}
              strokeWidth={s.active ? 2 : 1.4}
              strokeLinecap="round"
            />
            <circle cx={s.x} cy={s.topY} r="2.6" fill="#F3F0E9" fillOpacity="0.7" />
            <circle cx={s.x} cy={s.botY} r="2.6" fill="#DDB77A" fillOpacity="0.75" />
          </g>
        ))}
      </svg>
    );
  }

  if (id === 'harmonium') {
    const whites = Array.from({ length: 12 }, (_, i) => i);
    const blacks = [0, 1, 3, 4, 5, 7, 8, 10];
    return (
      <svg viewBox="0 0 280 140" fill="none" className={className} aria-hidden="true">
        <defs>
          <linearGradient id="hm-wood" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3B2418" />
            <stop offset="100%" stopColor="#1D120D" />
          </linearGradient>
        </defs>
        <rect width="280" height="140" fill="#12141A" />
        <rect x="26" y="20" width="228" height="100" rx="10" fill="url(#hm-wood)" stroke="#DDB77A" strokeOpacity="0.3" />
        {[64, 92, 120, 160, 188, 216].map((cx, i) => (
          <g key={cx}>
            <circle cx={cx} cy="36" r="6" fill={i % 2 === 0 ? '#DDB77A' : '#806238'} stroke="#17100B" strokeWidth="1.5" />
            <circle cx={cx} cy="36" r="2.2" fill="#F3F0E9" fillOpacity="0.45" />
          </g>
        ))}
        <rect x="38" y="51" width="204" height="4" fill="#6E2020" />
        {whites.map((i) => (
          <rect
            key={i}
            x={38 + i * 17}
            y={55}
            width="15.5"
            height="55"
            rx="2"
            fill={i === 2 || i === 5 ? '#72D9C2' : '#EFE7D6'}
            fillOpacity={0.92}
          />
        ))}
        {blacks.map((idx) => (
          <rect
            key={idx}
            x={38 + idx * 17 + 11.2}
            y={55}
            width="10"
            height="34"
            rx="1.5"
            fill="#161514"
            stroke="#3C3730"
            strokeWidth="0.6"
          />
        ))}
      </svg>
    );
  }

  // Custom Studio
  return (
    <svg viewBox="0 0 280 140" fill="none" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="cs-glow" cx="50%" cy="50%" r="55%">
          <stop offset="0%" stopColor="#A995EF" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#0D0E12" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="280" height="140" fill="#12141A" />
      <ellipse cx="140" cy="70" rx="120" ry="60" fill="url(#cs-glow)" />
      <line x1="48" y1="30" x2="176" y2="108" stroke="#A995EF" strokeWidth="2" strokeLinecap="round" />
      <line x1="88" y1="112" x2="218" y2="28" stroke="#72D9C2" strokeWidth="2" strokeLinecap="round" />
      <line x1="126" y1="22" x2="236" y2="96" stroke="#DDB77A" strokeOpacity="0.8" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="56" y1="86" x2="156" y2="54" stroke="#F3F0E9" strokeOpacity="0.45" strokeWidth="1.4" strokeDasharray="4 4" strokeLinecap="round" />
      {[
        [48, 30, '#A995EF'],
        [176, 108, '#A995EF'],
        [88, 112, '#72D9C2'],
        [218, 28, '#72D9C2'],
        [126, 22, '#DDB77A'],
        [236, 96, '#DDB77A'],
      ].map(([cx, cy, color], i) => (
        <g key={i}>
          <circle cx={Number(cx)} cy={Number(cy)} r="7" stroke={String(color)} strokeOpacity="0.35" strokeWidth="1" />
          <circle cx={Number(cx)} cy={Number(cy)} r="3" fill="#F3F0E9" />
        </g>
      ))}
    </svg>
  );
}
