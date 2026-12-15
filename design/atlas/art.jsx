import { useId } from 'react';

export function Mark({ size = 29 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <path
        d="M28 9.6 17.5 3.4a3.1 3.1 0 0 0-3 0L4 9.5a3 3 0 0 0 0 5.2l10.5 6.1a3 3 0 0 0 3 0L28 14.6"
        stroke="#fa6439"
        strokeWidth="4.2"
        strokeLinejoin="round"
      />
      <path d="m4 18.6 10.5 6a3 3 0 0 0 3 0l10.5-6v5L17.5 29.7a3 3 0 0 1-3 0L4 23.6Z" fill="#eb5023" />
      <path d="M12 12.1 23.5 5.5 28 8.1l-11.5 6.6Z" fill="#fa6439" />
    </svg>
  );
}
export function North({ size = 28 }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 32 32">
      <rect width="32" height="32" rx="8" fill="#113e40" />
      <path d="M16 3 19 13 29 16 19 19 16 29 13 19 3 16 13 13Z" fill="#d9fa95" />
      <path d="M23.5 8.5 19 16 23.5 23.5 16 19 8.5 23.5 13 16 8.5 8.5 16 13Z" fill="#d9fa95" />
    </svg>
  );
}

// Five small, independent drawings for the layers of an operation.
export function Art({ layer }) {
  const uid = useId().replaceAll(':', '');
  const [white, light, mid, base, deep, ink] = [
    ['#ecf6ff', '#b9daff', '#76aaff', '#4988f4', '#3062d6', '#19439d'],
    ['#f6f1ff', '#dfd1ff', '#ba9cfe', '#9069ee', '#7548d6', '#452991'],
    ['#fff6df', '#ffe3a8', '#ffc86c', '#ffad3a', '#e7781c', '#b24b13'],
    ['#e1fff8', '#acede4', '#63d7c3', '#32b8a7', '#0a9187', '#056560'],
    ['#ffefea', '#ffcebc', '#ffa98d', '#ff805f', '#e85535', '#a63120'],
  ][layer];
  const p = (k) => 'url(#' + uid + k + ')';
  return (
    <svg
      className="art"
      aria-hidden
      viewBox="0 0 134 112"
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        {[
          [white, light, mid],
          [mid, base, deep],
          [light, mid, base],
          [base, deep, ink],
          ['#fff', white, light],
          ['#fff', '#f7faff', '#e4ebf5'],
        ].map((colors, i) => (
          <linearGradient
            key={i}
            id={uid + i}
            x1="0"
            x2={i === 1 || i === 3 ? '100%' : '88%'}
            y1="0"
            y2={i === 1 || i === 3 ? '20%' : '100%'}
          >
            {colors.map((stopColor, j) => (
              <stop key={j} offset={j * 0.5} stopColor={stopColor} />
            ))}
          </linearGradient>
        ))}
        <filter id={uid + 's'} x="-70%" y="-80%" height="270%" width="240%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>
      <ellipse cx="68" cy="94" rx="40" ry="7" fill={ink} opacity=".16" filter={p('s')} />
      {layer === 0 && (
        <g>
          <path d="M20 28 88 8Q92 7 96 10l5 3-8 62-65 20-8-5q-3-2-3-6V35q0-6 3-7Z" fill={p(2)} stroke={base} />
          <g transform="matrix(1 -.29 0 1 23 32)">
            <rect width="80" height="66" rx="6" fill={p(1)} stroke={deep} />
            <rect x="2.5" y="13" width="75" height="50" rx="3.5" fill={p(5)} />
            {[8, 14, 20].map((x) => (
              <circle key={x} cx={x} cy="7" r="1.6" fill="white" />
            ))}
            <rect x="32" y="5" width="41" height="4" rx="2" fill="white" opacity=".46" />
            <rect x="8" y="19" width="18" height="38" rx="2" fill={light} />
            <path d="M12 25h10m-10 6h7m-7 6h9" stroke={base} strokeWidth="2" />
            <path d="M33 22h23" stroke={deep} strokeWidth="4" />
            <path d="M33 31h36m-36 6h26" stroke={mid} strokeWidth="2.8" />
            <rect x="32" y="45" width="29" height="9" rx="2.4" fill={base} />
          </g>
          <path
            d="M82 57 111 71 103 75 112 88 104 93 95 79 87 86Z"
            fill={deep}
            stroke={ink}
            strokeWidth="2.2"
          />
          <path
            d="M85 55 114 69 104 73 113 86 106 90 97 76 90 83Z"
            fill={p(4)}
            stroke={deep}
            strokeWidth="1.6"
          />
        </g>
      )}
      {layer === 1 &&
        [2, 1, 0].map((n) => (
          <g key={n} transform={'translate(0 ' + n * 21 + ')'}>
            <path
              d="M24 27v12q0 3 4 5l35 15q4 2 8 0l35-15q4-2 4-5V27Z"
              fill={p(1)}
              stroke={deep}
              strokeWidth=".8"
            />
            <path d="M67 43v17l40-17q3-1 3-4V27Z" fill={p(3)} />
            <path
              d="m27 23 35-15q5-2 10 0l35 15q6 3 0 6L72 45q-5 2-10 0L27 29q-6-3 0-6Z"
              fill={p(n === 0 ? 0 : 2)}
              stroke={n === 0 ? mid : base}
              strokeWidth="1.1"
            />
            <path d="m26 29 36 16q5 2 10 0l36-16" stroke="white" opacity=".8" />
            <path d="m32 39 20 9" stroke={ink} strokeWidth="3" opacity=".65" />
            {[89, 95, 101].map((x) => (
              <circle
                key={x}
                cx={x}
                cy={47 - (x - 89) * 0.45}
                r="1.65"
                fill={x === 101 ? '#a9ffdf' : '#f7f1ff'}
              />
            ))}
            {!n && <path d="m57 20-13 2 4 6m29-6 12 6-12 3M60 33l13-14" stroke={deep} strokeWidth="3.8" />}
          </g>
        ))}
      {layer === 2 && (
        <g>
          {[13, 0].map((y, i) => (
            <g key={y} transform={'translate(0 ' + y + ')'}>
              <path d="M18 45v8q0 3 5 6l38 22q6 4 12 0l38-22q5-3 5-6v-8Z" fill={p(i ? 1 : 2)} stroke={deep} />
              <path d="M67 72v11l44-24q5-3 5-6v-8Z" fill={p(i ? 3 : 1)} />
              <path
                d="M22 40 61 17q6-4 12 0l39 23q8 5 0 10L73 73q-6 4-12 0L22 50q-8-5 0-10Z"
                fill={p(i ? 0 : 4)}
                stroke={i ? base : mid}
                strokeWidth="1.3"
              />
              <path d="m21 49 40 24q6 4 12 0l40-24" stroke="#fff" opacity=".9" />
            </g>
          ))}
          <path d="M67 60V44M45 37v2q0 5 7 5h30q7 0 7-5v-2M67 44V31" stroke={ink} strokeWidth="4" />
          <path d="M67 59V43M45 36v2q0 5 7 5h30q7 0 7-5v-2M67 43V30" stroke="white" strokeWidth="3.3" />
          {[
            [45, 34],
            [89, 34],
            [67, 26],
            [67, 59],
          ].map(([x, y], i) => (
            <g key={i}>
              <ellipse cx={x} cy={y + 2} rx="7" ry="4.5" fill={deep} />
              <ellipse cx={x} cy={y - 1} rx="7" ry="4.5" fill={i === 3 ? deep : '#fff'} stroke={base} />
            </g>
          ))}
        </g>
      )}
      {layer === 3 &&
        [2, 1, 0].map((n) => (
          <g key={n} transform={'translate(0 ' + n * 24 + ')'}>
            <path d="M28 25v15a39 15 0 0 0 78 0V25Z" fill={p(1)} stroke={deep} />
            <path d="M34 34v12m6-9v12" opacity=".25" stroke="white" strokeWidth="3" />
            <ellipse
              cx="67"
              cy="25"
              rx="39"
              ry="15.5"
              fill={p(n === 0 ? 4 : 0)}
              stroke={base}
              strokeWidth="1.1"
            />
            <ellipse cx="67" cy="24" rx="32" ry="11" fill={p(0)} stroke="white" strokeWidth=".8" />
            <path d="M30 29c10 16 66 16 74 0" stroke={white} strokeWidth="1.6" />
            <circle cx="94" cy="43" r="2.3" fill="white" />
          </g>
        ))}
      {layer === 4 && (
        <g>
          <path d="M48 19C30 24 20 48 23 69s17 32 35 29l14-5 13-72-13-5q-9-3-24 3Z" fill={p(1)} stroke={deep} />
          <g transform="matrix(1 -.24 0 1 34 26)">
            <ellipse cx="36" cy="38" rx="36" ry="39" fill={p(2)} stroke={deep} />
            <ellipse cx="37" cy="38" rx="30" ry="33" fill={p(5)} stroke={deep} strokeWidth="2" />
            {[0, 90, 180, 270].map((v) => (
              <path key={v} d="M37 10v4" transform={'rotate(' + v + ' 37 38)'} stroke={mid} strokeWidth="3" />
            ))}
            <path d="M37 19v19l-13 8" stroke={ink} strokeWidth="4" />
            <circle cx="37" cy="38" r="4" fill={base} />
          </g>
          <g transform="matrix(1 -.26 0 1 75 72)">
            <rect width="43" height="30" rx="5" fill={p(1)} stroke={deep} />
            <path d="m2 3 17 14q3 2 6 0L41 3" stroke="#fff" strokeWidth="2.4" />
            <path d="m3 27 12-12m14 0 11 12" stroke={light} strokeWidth="1.7" />
          </g>
        </g>
      )}
    </svg>
  );
}

export function ProductArt() {
  return (
    <svg width="84" height="92" viewBox="0 0 84 92" aria-hidden>
      <defs>
        <linearGradient id="case">
          <stop stopColor="#5e7a6b" />
          <stop offset=".32" stopColor="#b7c7b2" />
          <stop offset="1" stopColor="#819889" />
        </linearGradient>
      </defs>
      <rect width="84" height="92" rx="10" fill="#f0f1eb" />
      <ellipse cx="42" cy="81" rx="25" ry="3" fill="#294d3c" opacity=".15" />
      <path d="M34 24V9h16v15" stroke="#516354" strokeWidth="2" fill="none" />
      <path d="M32 9h20M27 77v3m30-3v3" stroke="#263e36" strokeWidth="5" strokeLinecap="round" />
      <rect x="18" y="20" width="48" height="57" rx="9" fill="url(#case)" stroke="#516b57" />
      {[25, 32, 39, 46, 53, 60].map((x) => (
        <path
          key={x}
          d={'M' + x + ' 27v43'}
          stroke="#374b3d"
          opacity=".3"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      ))}
      <rect x="37" y="29" width="10" height="5" rx="1" fill="#274437" />
    </svg>
  );
}
