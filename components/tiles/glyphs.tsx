import type { ReactElement } from 'react'
import type { GlyphKey } from './glyph-match'

/**
 * Topic pictures for a gap tile: flat filled shapes drawn in code, centred on
 * 50,50 in a 100x100 box. `c` is the main colour (the glaze's ink on a set
 * piece, the clay's shadow in an empty slot); `sub` is a darker accent for the
 * small inner details.
 */
type Draw = (c: string, sub: string) => ReactElement

const sw = (c: string, w = 7) => ({ fill: 'none', stroke: c, strokeWidth: w, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const })

export const GLYPHS: Record<GlyphKey, Draw> = {
  cells: (c, sub) => (
    <>
      <rect x="24" y="27" width="52" height="46" rx="12" fill={c} />
      <circle cx="41" cy="45" r="8.5" fill={sub} />
      <circle cx="39" cy="43" r="3" fill={c} opacity=".6" />
      <ellipse cx="61" cy="38" rx="6.5" ry="4" transform="rotate(20 61 38)" fill={sub} opacity=".8" />
      <ellipse cx="63" cy="59" rx="6.5" ry="4" transform="rotate(-25 63 59)" fill={sub} opacity=".8" />
      <ellipse cx="36" cy="62" rx="6.5" ry="4" transform="rotate(10 36 62)" fill={sub} opacity=".8" />
    </>
  ),
  enzymes: (c) => (
    <>
      <path d="M46 30 A20 20 0 1 0 64.6 57.5 L54 50 L64.6 42.5 A20 20 0 0 0 46 30 Z" fill={c} />
      <path d="M82 39 L68 50 L82 61 Z" fill={c} stroke={c} strokeWidth="3" strokeLinejoin="round" />
    </>
  ),
  photosynthesis: (c, sub) => (
    <>
      <path d="M30 72 C30 46 46 30 74 30 C74 56 58 72 30 72 Z" fill={c} />
      <path d="M35 67 L64 38" stroke={sub} strokeWidth="4" strokeLinecap="round" opacity=".55" />
      <circle cx="30" cy="31" r="8" fill={c} />
    </>
  ),
  genetics: (c) => (
    <>
      <path d="M36 20 C36 40 64 40 64 50 C64 60 36 60 36 80" {...sw(c, 7)} />
      <path d="M64 20 C64 40 36 40 36 50 C36 60 64 60 64 80" {...sw(c, 7)} />
      <path d="M41 30 H59 M41 70 H59" {...sw(c, 5)} />
    </>
  ),
  body: (c, sub) => (
    <>
      <path d="M50 78 C30 64 20 54 20 40 C20 30 28 23 37 23 C43 23 47 26 50 31 C53 26 57 23 63 23 C72 23 80 30 80 40 C80 54 70 64 50 78 Z" fill={c} />
      <path d="M30 46 H40 L45 37 L52 55 L57 46 H70" {...sw(sub, 4)} opacity=".6" />
    </>
  ),
  matter: (c, sub) => (
    <>
      <path d="M46 22 C46 22 29 44 29 57 A17 17 0 0 0 63 57 C63 44 46 22 46 22 Z" fill={c} />
      <path d="M68 50 C68 50 60 60 60 66 A8 8 0 0 0 76 66 C76 60 68 50 68 50 Z" fill={c} />
      <path d="M38 56 Q38 64 44 67" stroke={sub} strokeWidth="4" strokeLinecap="round" fill="none" opacity=".5" />
    </>
  ),
  atoms: (c) => (
    <>
      <ellipse cx="50" cy="50" rx="30" ry="12" {...sw(c, 5)} />
      <ellipse cx="50" cy="50" rx="30" ry="12" transform="rotate(60 50 50)" {...sw(c, 5)} />
      <ellipse cx="50" cy="50" rx="30" ry="12" transform="rotate(-60 50 50)" {...sw(c, 5)} />
      <circle cx="50" cy="50" r="8" fill={c} />
    </>
  ),
  reactivity: (c, sub) => (
    <>
      <path d="M50 20 C59 33 71 42 69 58 C68 71 59 80 50 80 C41 80 31 71 31 58 C31 47 40 43 42 32 C46 39 48 43 50 46 C53 37 53 29 50 20 Z" fill={c} />
      <path d="M50 52 C55 58 59 62 58 69 C57 74 54 76 50 76 C46 76 42 73 42 68 C42 63 47 60 50 52 Z" fill={sub} opacity=".55" />
    </>
  ),
  enquiry: (c, sub) => (
    <>
      <path d="M42 22 H58 V27 H55 V43 L70 67 A6 6 0 0 1 65 76 H35 A6 6 0 0 1 30 67 L45 43 V27 H42 Z" fill={c} />
      <path d="M38 60 H62 L68 69 A3 3 0 0 1 65 73 H35 A3 3 0 0 1 32 69 Z" fill={sub} opacity=".5" />
    </>
  ),
  electricity: (c) => <path d="M57 20 L31 55 L47 55 L41 80 L69 43 L53 43 Z" fill={c} stroke={c} strokeWidth="3" strokeLinejoin="round" />,
  magnet: (c, sub) => (
    <>
      <path d="M28 26 H42 V54 A8 8 0 0 0 58 54 V26 H72 V54 A22 22 0 0 1 28 54 Z" fill={c} />
      <rect x="28" y="26" width="14" height="10" fill={sub} opacity=".5" />
      <rect x="58" y="26" width="14" height="10" fill={sub} opacity=".5" />
    </>
  ),
  forces: (c) => (
    <>
      <path d="M34 42 H56 V31 L76 50 L56 69 V58 H34 Z" fill={c} stroke={c} strokeWidth="3" strokeLinejoin="round" />
      <rect x="18" y="40" width="11" height="6" rx="3" fill={c} />
      <rect x="14" y="54" width="15" height="6" rx="3" fill={c} />
    </>
  ),
  waves: (c) => (
    <>
      <path d="M16 42 C24 30 32 30 40 42 C48 54 56 54 64 42 C72 30 80 30 86 40" {...sw(c, 7)} />
      <path d="M16 62 C24 50 32 50 40 62 C48 74 56 74 64 62 C72 50 80 50 86 60" {...sw(c, 7)} opacity=".6" />
    </>
  ),
  energy: (c, sub) => (
    <>
      <circle cx="50" cy="50" r="15" fill={c} />
      <g {...sw(c, 6)}>
        <path d="M50 20 V27 M50 73 V80 M20 50 H27 M73 50 H80 M29 29 L34 34 M66 66 L71 71 M71 29 L66 34 M34 66 L29 71" />
      </g>
      <circle cx="45" cy="45" r="4" fill={sub} opacity=".4" />
    </>
  ),
  space: (c, sub) => (
    <>
      <circle cx="50" cy="50" r="17" fill={c} />
      <ellipse cx="50" cy="52" rx="33" ry="9" transform="rotate(-18 50 52)" {...sw(c, 5)} />
      <path d="M38 44 A13 13 0 0 1 48 36" stroke={sub} strokeWidth="4" strokeLinecap="round" fill="none" opacity=".45" />
    </>
  ),
  earth: (c, sub) => (
    <>
      <circle cx="50" cy="50" r="28" fill={c} />
      <path d="M33 38 C40 34 44 40 50 38 C55 36 54 30 60 30 C64 34 58 42 62 46 C66 50 72 46 74 52 C70 60 62 56 58 62 C54 68 58 74 52 77 C46 70 44 62 38 60 C32 58 26 52 26 46 C28 42 30 40 33 38 Z" fill={sub} opacity=".55" />
    </>
  ),
  fractions: (c, sub) => (
    <>
      <path d="M50 50 L50 22 A28 28 0 1 1 22 50 Z" fill={c} />
      <path d="M46 46 L46 24 A24 24 0 0 0 24 46 Z" fill={sub} opacity=".5" transform="translate(-4 -4)" />
    </>
  ),
  algebra: (c) => (
    <>
      <path d="M22 30 L46 62 M46 30 L22 62" {...sw(c, 8)} />
      <path d="M58 40 H80 M58 54 H80" {...sw(c, 8)} />
    </>
  ),
  geometry: (c, sub) => (
    <>
      <path d="M24 76 L24 24 L76 76 Z" fill={c} stroke={c} strokeWidth="4" strokeLinejoin="round" />
      <path d="M24 64 H36 V76" stroke={sub} strokeWidth="4" fill="none" opacity=".6" />
    </>
  ),
  data: (c) => (
    <>
      <rect x="22" y="52" width="13" height="26" rx="3" fill={c} />
      <rect x="43" y="36" width="13" height="42" rx="3" fill={c} />
      <rect x="64" y="22" width="13" height="56" rx="3" fill={c} />
    </>
  ),
  measure: (c, sub) => (
    <>
      <rect x="14" y="38" width="72" height="24" rx="5" fill={c} transform="rotate(-20 50 50)" />
      <g transform="rotate(-20 50 50)" stroke={sub} strokeWidth="3.5" strokeLinecap="round" opacity=".6">
        <path d="M24 38 V48 M34 38 V44 M44 38 V48 M54 38 V44 M64 38 V48 M74 38 V44" />
      </g>
    </>
  ),
  number: (c) => (
    <>
      <path d="M30 22 V44 M19 33 H41" {...sw(c, 7)} />
      <path d="M60 33 H82" {...sw(c, 7)} />
      <path d="M22 59 L38 75 M38 59 L22 75" {...sw(c, 7)} />
      <path d="M60 67 H82" {...sw(c, 7)} />
      <circle cx="71" cy="58" r="4" fill={c} />
      <circle cx="71" cy="76" r="4" fill={c} />
    </>
  ),
  money: (c, sub) => (
    <>
      <circle cx="50" cy="50" r="28" fill={c} />
      <circle cx="50" cy="50" r="20" fill="none" stroke={sub} strokeWidth="3.5" opacity=".5" />
      <path d="M57 40 C54 36 44 36 43 42 C42 48 58 48 57 56 C56 63 45 63 42 59 M50 32 V68" stroke={sub} strokeWidth="4.5" strokeLinecap="round" fill="none" opacity=".75" />
    </>
  ),
  computing: (c, sub) => (
    <>
      <rect x="18" y="24" width="64" height="42" rx="7" fill={c} />
      <path d="M40 38 L33 45 L40 52 M60 38 L67 45 L60 52" stroke={sub} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity=".75" />
      <rect x="38" y="70" width="24" height="7" rx="3.5" fill={c} />
    </>
  ),
  reading: (c, sub) => (
    <>
      <path d="M50 32 C42 26 30 24 18 26 V72 C30 70 42 72 50 78 C58 72 70 70 82 72 V26 C70 24 58 26 50 32 Z" fill={c} />
      <path d="M50 34 V76" stroke={sub} strokeWidth="4" opacity=".55" />
    </>
  ),
  writing: (c, sub) => (
    <>
      <path d="M26 74 L30 58 L64 24 L76 36 L42 70 Z" fill={c} stroke={c} strokeWidth="3" strokeLinejoin="round" />
      <path d="M26 74 L30 58 L42 70 Z" fill={sub} opacity=".55" />
      <path d="M58 30 L70 42" stroke={sub} strokeWidth="3.5" opacity=".5" />
    </>
  ),
  history: (c, sub) => (
    <>
      <path d="M20 36 L50 20 L80 36 Z" fill={c} />
      <rect x="26" y="40" width="9" height="30" rx="2" fill={c} />
      <rect x="45.5" y="40" width="9" height="30" rx="2" fill={c} />
      <rect x="65" y="40" width="9" height="30" rx="2" fill={c} />
      <rect x="20" y="72" width="60" height="7" rx="2" fill={c} />
      <circle cx="50" cy="30" r="3" fill={sub} opacity=".5" />
    </>
  ),
  squares: (c) => (
    <g fill={c}>
      <rect x="24" y="24" width="23" height="23" rx="6" />
      <rect x="53" y="24" width="23" height="23" rx="6" opacity=".6" />
      <rect x="24" y="53" width="23" height="23" rx="6" opacity=".6" />
      <rect x="53" y="53" width="23" height="23" rx="6" />
    </g>
  ),
}
