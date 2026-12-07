'use client'

import { useId } from 'react'
import { poseProps, type KanaBeak, type KanaEyes, type KanaPose, type KanaProps, type KanaWing } from '@/lib/studylab/kana/poses'

const C = { body: '#14A9EA', light: '#2ACBF2', mid: '#0E92D6', brand: '#0C86CE', deep: '#0B7CC4', deeper: '#0A6AA8', ink: '#0F3A5C', white: '#FFFFFF', blush: '#FF9AA2' }

const WING_RAISE: Record<KanaWing, number> = { down: 0, up: 1, point: 0.7, wave: 0.75 }
const BEAK_OPEN: Record<KanaBeak, number> = { closed: 0, smile: 0.25, open: 0.9 }

const SILHOUETTE = 'M200 64 C268 64 300 116 298 176 C296 230 312 270 304 314 C294 366 252 382 200 382 C148 382 106 366 96 314 C88 270 104 230 102 176 C100 116 132 64 200 64 Z'
const EAR_L = 'M122 122 C104 98 98 70 104 48 C126 58 148 74 162 92 Z'
const EAR_R = 'M278 122 C296 98 302 70 296 48 C274 58 252 74 238 92 Z'
const FACE_DISC = 'M200 136 C178 104 108 106 106 168 C104 222 152 244 200 240 C248 244 296 222 294 168 C292 106 222 104 200 136 Z'
const WING_RAISED = 'M282 238 C318 218 350 176 360 122 C364 102 380 104 380 124 C380 140 374 150 386 158 C376 172 368 178 378 192 C356 220 324 248 290 264 Z'
const WING_REST_R = 'M288 214 C318 252 316 306 290 338 C284 326 276 322 280 312 C270 304 266 300 272 290 C266 270 266 246 272 226 Z'
const WING_REST_L = 'M112 214 C82 252 84 306 110 338 C116 326 124 322 120 312 C130 304 134 300 128 290 C134 270 134 246 128 226 Z'

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/**
 * What Kana wears for one page. Leave it out and she is in her usual suit.
 * `postal` is Recall's: a postal cap, a navy jacket with a gold tie, and a
 * satchel with a letter in it. The satchel's flap and letter carry
 * `data-part="satchel-flap"` and `data-part="satchel-letter"` so the page can
 * open the bag when a letter comes out of it.
 * `tilesetter` is Gap Maps': a flat cap and a canvas apron over the suit.
 */
export type KanaOutfit = 'postal' | 'tilesetter'

/* Gap Maps' tile-setter: a flat cap with a button, and a canvas apron with the logo's squares on its badge. */
const TS_CROWN = 'M116 100 C104 72 122 40 158 31 C186 24 214 24 242 31 C278 40 296 72 284 100 C246 113 154 113 116 100 Z'
const TS_BRIM = 'M110 98 C150 114 250 114 290 98 C298 106 294 119 281 123 C240 135 160 135 119 123 C106 119 102 106 110 98 Z'
const TS_APRON = 'M138 298 C138 286 147 279 159 279 L241 279 C253 279 262 286 262 298 L264 342 C264 367 238 381 200 382 C162 381 136 367 136 342 Z'

const CAP_CROWN = 'M136 84 C124 70 104 60 114 42 C130 14 270 14 286 42 C296 60 276 70 264 84 C232 94 168 94 136 84 Z'
const CAP_VISOR = 'M128 104 C166 118 234 118 272 104 C279 112 277 121 268 125 C234 138 166 138 132 125 C123 121 121 112 128 104 Z'
const SATCHEL = 'M46 318 C46 304 58 294 72 294 L136 294 C150 294 162 304 162 318 L162 362 C162 374 152 384 140 384 L68 384 C56 384 46 374 46 362 Z'
const STRAP = 'M302 226 Q214 268 112 330'
/** The cap moves with her: up when she celebrates, down over sleepy eyes, back in flight. */
const CAP_TILT: Partial<Record<KanaPose, string>> = {
  celebrate: 'translate(0 -10) rotate(6 200 70)',
  sleepy: 'translate(0 9) rotate(-5 200 90)',
  fly: 'rotate(-6 200 80)',
}

/** Props the caller really set, so a `look={undefined}` does not wipe out the pose's. */
function defined<T extends object>(props: T): Partial<T> {
  return Object.fromEntries(Object.entries(props).filter(([, v]) => v !== undefined)) as Partial<T>
}

/**
 * Kana, the StudySquare owl: the premium redraw of the mascot's rig, with the
 * rig's props. Always in the suit; the brain-on-the-belly outfit is not drawn.
 *
 * Drawn in the rig's 400-wide box. Nothing moves unless `t` is passed, so the
 * caller's reduced-motion answer is simply not to pass it.
 */
export function Kana({ pose, size = 160, title, outfit, ...rest }: KanaProps & { outfit?: KanaOutfit }) {
  const { eyes = 'happy', wing = 'down', wingT, wingL, beak = 'closed', flap = false, talking = false, t, bob = 6, tilt = 0, look, blush = false, simple = false } = {
    ...(pose ? poseProps(pose) : {}),
    ...defined(rest),
  }
  const id = `kana${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const postal = outfit === 'postal'
  const tiles = outfit === 'tilesetter'
  const capTilt = (pose && CAP_TILT[pose]) || undefined

  const moving = t !== undefined
  const time = t ?? 0
  const bobY = moving ? Math.sin(time * 2.2) * bob : 0
  const breathe = moving ? 1 + Math.sin(time * 2.2) * 0.012 : 1
  // A 0.12 s close every 3.4 s, on the eyes that are open.
  const blinkPhase = moving ? (time + 1.3) % 3.4 : 1
  const blinking = blinkPhase < 0.12 && 1 - Math.abs(blinkPhase / 0.06 - 1) > 0.5

  const beat = 0.55 + 0.45 * Math.sin(time * 28)
  const beating = flap && moving
  const waved = wing === 'wave' && moving ? 0.75 + Math.sin(time * 9) * 0.2 : WING_RAISE[wing]
  const raiseR = clamp01(beating ? beat : (wingT ?? waved))
  const raiseL = clamp01(beating ? beat : (wingL ?? 0))
  const beakOpen = talking ? (moving ? (0.5 + 0.5 * Math.sin(time * 18)) * 0.8 : BEAK_OPEN.open) : BEAK_OPEN[beak]

  return (
    <svg
      viewBox="-20 0 440 410"
      width={size}
      height={(size * 410) / 440}
      overflow="visible"
      {...(title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true })}
    >
      <defs>
        <linearGradient id={`${id}b`} x1="120" y1="60" x2="290" y2="380" gradientUnits="userSpaceOnUse">
          <stop stopColor={C.light} />
          <stop offset=".55" stopColor={C.body} />
          <stop offset="1" stopColor={C.mid} />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="120" y1="250" x2="280" y2="382" gradientUnits="userSpaceOnUse">
          <stop stopColor={C.brand} />
          <stop offset="1" stopColor={C.deeper} />
        </linearGradient>
        {!simple && (
          <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor={C.light} />
            <stop offset="1" stopColor={C.brand} />
          </linearGradient>
        )}
        {tiles && (
          <>
            <linearGradient id={`${id}tc`} x1="120" y1="26" x2="270" y2="112" gradientUnits="userSpaceOnUse">
              <stop stopColor="#D8C29A" />
              <stop offset="1" stopColor="#A98A5C" />
            </linearGradient>
            <linearGradient id={`${id}ta`} x1="140" y1="280" x2="260" y2="382" gradientUnits="userSpaceOnUse">
              <stop stopColor="#F6EDD8" />
              <stop offset="1" stopColor="#E2D2AE" />
            </linearGradient>
            <clipPath id={`${id}tk`}>
              <path d={SILHOUETTE} />
            </clipPath>
          </>
        )}
        {postal && (
          <>
            <linearGradient id={`${id}j`} x1="110" y1="250" x2="280" y2="382" gradientUnits="userSpaceOnUse">
              <stop stopColor="#1F5F96" />
              <stop offset="1" stopColor="#113F68" />
            </linearGradient>
            <linearGradient id={`${id}c`} x1="120" y1="20" x2="270" y2="96" gradientUnits="userSpaceOnUse">
              <stop stopColor="#2670AC" />
              <stop offset="1" stopColor="#134A7A" />
            </linearGradient>
            <linearGradient id={`${id}g`} x1="46" y1="292" x2="162" y2="384" gradientUnits="userSpaceOnUse">
              <stop stopColor="#E0A862" />
              <stop offset="1" stopColor="#B8782F" />
            </linearGradient>
            <clipPath id={`${id}k`}>
              <path d={SILHOUETTE} />
            </clipPath>
          </>
        )}
      </defs>
      {/* The ground shadow stays on the ground, not on the owl. */}
      {!simple && <ellipse cx="200" cy="398" rx="84" ry="9" fill="rgba(22,32,42,.12)" />}
      <g style={{ transformOrigin: '200px 382px', transform: `translate(0px, ${bobY}px) rotate(${tilt}deg) scaleY(${breathe})` }}>
        {/* Raised wings sit behind the body. */}
        {raiseR > 0.03 && (
          <g data-part="wing-raised-right" style={{ transformOrigin: '284px 238px', transform: `rotate(${75 * (1 - raiseR)}deg)` }}>
            <RaisedWing simple={simple} />
          </g>
        )}
        {raiseL > 0.03 && (
          <g data-part="wing-raised-left" style={{ transformOrigin: '116px 238px', transform: `rotate(${-75 * (1 - raiseL)}deg)` }}>
            <g transform="translate(400 0) scale(-1 1)">
              <RaisedWing simple={simple} />
            </g>
          </g>
        )}

        {/* The white sticker edge, then the body. */}
        <g fill={C.white} stroke={C.white} strokeWidth="14" strokeLinejoin="round">
          <path d={SILHOUETTE} />
          <path d={EAR_L} />
          <path d={EAR_R} />
          {postal && (
            <>
              <g transform={capTilt}>
                <path d={CAP_CROWN} />
                <path d={CAP_VISOR} />
              </g>
              <path d={SATCHEL} />
              <rect data-part="satchel-letter" x="92" y="272" width="60" height="38" rx="6" transform="rotate(-9 122 290)" />
            </>
          )}
          {tiles && (
            <g transform={capTilt}>
              <path d={TS_CROWN} />
              <path d={TS_BRIM} />
            </g>
          )}
        </g>
        <path d={EAR_L} fill={`url(#${id}b)`} />
        <path d={EAR_R} fill={`url(#${id}b)`} />
        <path d={SILHOUETTE} fill={`url(#${id}b)`} />
        {!simple && <ellipse cx="146" cy="98" rx="34" ry="14" transform="rotate(-24 146 98)" fill={C.white} opacity=".22" />}

        {/* The suit, or the postal jacket. */}
        <path d="M100 292 C108 262 140 252 168 252 L232 252 C260 252 292 262 300 292 C306 342 266 380 200 382 C134 380 94 342 100 292 Z" fill={`url(#${id}${postal ? 'j' : 's'})`} />
        <path d="M170 252 L200 320 L230 252 Z" fill={C.white} />
        {postal && (
          <>
            <path d="M168 252 L200 326 L182 342 L138 264 Z" fill="#17527F" />
            <path d="M232 252 L200 326 L218 342 L262 264 Z" fill="#17527F" />
            <circle cx="200" cy="350" r="5" fill="#F2C14E" />
            <circle cx="200" cy="368" r="5" fill="#F2C14E" />
          </>
        )}
        {!simple && !postal && (
          <>
            <path d="M168 252 L200 326 L182 342 L138 264 Z" fill={C.body} />
            <path d="M232 252 L200 326 L218 342 L262 264 Z" fill={C.body} />
            <path d="M193 256 L207 256 L205 268 L195 268 Z" fill={C.ink} />
            <path d="M195 268 L205 268 L211 304 L200 318 L189 304 Z" fill={C.ink} />
            <circle cx="200" cy="350" r="4" fill={C.white} opacity=".9" />
            <circle cx="200" cy="366" r="4" fill={C.white} opacity=".9" />
            {/* The StudySquare mark, as a lapel pin. */}
            <g data-part="pin" transform="translate(140 280)">
              <rect width="22" height="22" rx="7" fill={`url(#${id}m)`} stroke={C.white} strokeWidth="2" />
              <rect x="5" y="5" width="5" height="5" rx="1.4" fill={C.white} />
              <rect x="12" y="5" width="5" height="5" rx="1.4" fill={C.white} opacity=".55" />
              <rect x="5" y="12" width="5" height="5" rx="1.4" fill={C.white} opacity=".55" />
              <rect x="12" y="12" width="5" height="5" rx="1.4" fill={C.white} />
            </g>
          </>
        )}

        {/* Resting wings, in front. */}
        {raiseR <= 0.03 && <path d={WING_REST_R} fill={C.deep} />}
        {raiseL <= 0.03 && <path d={WING_REST_L} fill={C.deep} />}

        {/* The satchel: strap across the jacket, gold tie over it, a letter in the bag. */}
        {postal && (
          <>
            <g clipPath={`url(#${id}k)`}>
              <path d={STRAP} stroke="#8C5A28" strokeWidth="27" fill="none" />
              <path d={STRAP} stroke="#B57C3C" strokeWidth="20" fill="none" />
              {!simple && <path d="M296 224 Q212 263 112 323" stroke="#D9A566" strokeWidth="3" fill="none" strokeDasharray="9 8" opacity=".9" />}
            </g>
            <path d="M194 269 L206 269 L215 312 L200 332 L185 312 Z" fill="#F2C14E" />
            <path d="M200 269 L206 269 L215 312 L200 332 Z" fill="#D59F2E" />
            <path d="M189 252 L211 252 L207 270 L193 270 Z" fill="#B98D3C" />
            <g data-part="satchel-letter">
              <rect x="92" y="272" width="60" height="38" rx="6" transform="rotate(-9 122 290)" fill="#FFFDF8" />
              <path d="M96 279 L122 294 L148 271" transform="rotate(-1 122 290)" stroke="#CFC4AC" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </g>
            <path d={SATCHEL} fill={`url(#${id}g)`} />
            <g data-part="satchel-flap" style={{ transformOrigin: '104px 296px' }}>
              <path d="M46 318 C46 304 58 294 72 294 L136 294 C150 294 162 304 162 318 L162 330 C140 354 68 354 46 330 Z" fill="#A4682A" />
              <path d="M60 306 C64 301 70 300 78 300 L132 300" stroke="#C78B48" strokeWidth="5" strokeLinecap="round" fill="none" />
              {!simple && <path d="M50 332 C72 353 136 353 158 332" stroke="#D9A566" strokeWidth="3" fill="none" strokeDasharray="8 7" />}
              <rect x="92" y="336" width="24" height="30" rx="6" fill="#8C5A28" />
              <rect x="88" y="332" width="32" height="15" rx="5" fill="#F2C14E" />
              <rect x="94" y="337" width="20" height="5" rx="2.5" fill="#B98D3C" />
            </g>
          </>
        )}

        {/* The tile-setter's apron: straps up to the collar, a pocket, the logo's squares on the badge. */}
        {tiles && (
          <g data-part="apron" clipPath={`url(#${id}tk)`}>
            <path d="M160 282 L176 252" stroke="#B8975F" strokeWidth="11" strokeLinecap="round" />
            <path d="M240 282 L224 252" stroke="#B8975F" strokeWidth="11" strokeLinecap="round" />
            <path d={TS_APRON} fill={`url(#${id}ta)`} />
            <path d="M148 334 L252 334 L252 354 C252 362 246 367 238 367 L162 367 C154 367 148 362 148 354 Z" fill="#DCC9A2" />
            <path d="M200 334 L200 367" stroke="#C9B48A" strokeWidth="3" />
            <rect x="214" y="318" width="7" height="26" rx="3" fill="#E9B44C" />
            <rect x="182" y="290" width="36" height="34" rx="10" fill="#1E8FD3" />
            <g fill="#FFFFFF">
              <rect x="189" y="297" width="9" height="9" rx="2.6" />
              <rect x="202" y="297" width="9" height="9" rx="2.6" opacity=".7" />
              <rect x="189" y="309" width="9" height="9" rx="2.6" opacity=".7" />
              <rect x="202" y="309" width="9" height="9" rx="2.6" />
            </g>
          </g>
        )}

        {/* The face: a heart-shaped disc with a faint shadow under it. */}
        <path d={FACE_DISC} fill={C.deep} opacity=".18" transform="translate(0 5)" />
        <path d={FACE_DISC} fill={C.white} />
        {blush && (
          <>
            <ellipse cx="128" cy="210" rx="14" ry="7" fill={C.blush} opacity=".7" />
            <ellipse cx="272" cy="210" rx="14" ry="7" fill={C.blush} opacity=".7" />
          </>
        )}
        <Eye cx={160} side="L" eyes={eyes} blinking={blinking} look={look} />
        <Eye cx={240} side="R" eyes={eyes} blinking={blinking} look={look} />

        {/* The beak. */}
        <path d="M191 217 Q200 221 209 217 Q206 228 200 232 Q194 228 191 217 Z" fill={C.deeper} style={{ transform: `translateY(${beakOpen * 6}px)` }} />
        {beakOpen > 0.15 && <path d={`M192 216 Q200 ${224 + beakOpen * 12} 208 216`} fill={C.ink} opacity=".9" />}
        <path d="M181 201 Q200 191 219 201 Q213 217 200 223 Q187 217 181 201 Z" fill={C.deep} />
        {!simple && <path d="M190 201 Q200 196.5 210 201" stroke={C.white} strokeWidth="3.5" strokeLinecap="round" fill="none" opacity=".4" />}

        {/* Rounded toes. */}
        <g fill={C.deep}>
          {[
            [156, 372, 22],
            [168, 374, 24],
            [180, 372, 22],
            [210, 372, 22],
            [222, 374, 24],
            [234, 372, 22],
          ].map(([x, y, h]) => (
            <rect key={x} x={x} y={y} width="10" height={h} rx="5" />
          ))}
        </g>

        {/* The tile-setter's flat cap, with a button on top. */}
        {tiles && (
          <g data-part="cap" transform={capTilt}>
            <path d={TS_CROWN} fill={`url(#${id}tc)`} />
            <path d="M200 30 C192 58 190 86 196 108" stroke="#9C7E52" strokeWidth="3" fill="none" opacity=".55" />
            {!simple && <path d="M132 58 C150 38 190 30 226 32 C188 38 156 48 138 70 Z" fill={C.white} opacity=".22" />}
            <path d={TS_BRIM} fill="#9C7C4E" />
            <path d="M122 104 C160 118 240 118 278 104" stroke="#BFA172" strokeWidth="5" strokeLinecap="round" fill="none" opacity=".8" />
            <circle cx="200" cy="31" r="9" fill="#9C7E52" />
          </g>
        )}

        {/* The postal cap, with an envelope badge. */}
        {postal && (
          <g data-part="cap" transform={capTilt}>
            <path d={CAP_CROWN} fill={`url(#${id}c)`} />
            {!simple && <path d="M126 44 C148 26 204 24 238 28 C196 32 156 40 132 58 Z" fill={C.white} opacity=".17" />}
            <path d="M136 82 C168 94 232 94 264 82 L268 104 C234 117 166 117 132 104 Z" fill={C.ink} />
            <path d={CAP_VISOR} fill="#0B2C47" />
            {!simple && <path d="M146 118 C176 127 224 127 254 118" stroke="#2F78AE" strokeWidth="6" strokeLinecap="round" fill="none" opacity=".8" />}
            <rect x="172" y="60" width="56" height="44" rx="13" fill="#D59F2E" />
            <rect x="172" y="58" width="56" height="42" rx="13" fill="#F2C14E" />
            <rect x="181" y="66" width="38" height="26" rx="5" fill={C.white} />
            <path d="M183 69 L200 82 L217 69" stroke={C.brand} strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        )}
      </g>
    </svg>
  )
}

/** Drawn at the right shoulder; the left wing is its mirror. */
function RaisedWing({ simple }: { simple: boolean }) {
  return (
    <>
      <path d={WING_RAISED} fill={C.white} stroke={C.white} strokeWidth="14" strokeLinejoin="round" />
      <path d={WING_RAISED} fill={C.deep} />
      {!simple && <path d="M300 236 C326 216 346 186 356 150" stroke={C.light} strokeWidth="5" strokeLinecap="round" fill="none" opacity=".55" />}
    </>
  )
}

function Eye({ cx, side, eyes, blinking, look }: { cx: number; side: 'L' | 'R'; eyes: KanaEyes; blinking: boolean; look?: { x: number; y: number } }) {
  const cy = 176
  const lx = (look?.x ?? 0) * 6
  const ly = (look?.y ?? 0) * 5
  const arc = <path d={`M${cx - 21} ${cy + 6} Q${cx} ${cy - 18} ${cx + 21} ${cy + 6}`} stroke={C.ink} strokeWidth="10" strokeLinecap="round" fill="none" />
  const blink = <path data-part="blink" d={`M${cx - 22} ${cy + 2} Q${cx} ${cy + 12} ${cx + 22} ${cy + 2}`} stroke={C.ink} strokeWidth="9" strokeLinecap="round" fill="none" />
  const open = (iris: number, pupil: number) =>
    blinking ? (
      blink
    ) : (
      <>
        <circle cx={cx} cy={cy} r={iris} fill={C.deep} />
        <circle cx={cx + lx} cy={cy + ly} r={pupil} fill={C.ink} />
        <circle cx={cx + lx + 7} cy={cy + ly - 8} r="6" fill={C.white} />
        <circle cx={cx + lx - 6} cy={cy + ly + 7} r="2.6" fill={C.white} opacity=".85" />
      </>
    )

  switch (eyes) {
    case 'open':
      return open(26, 16)
    case 'wink':
      return side === 'L' ? open(26, 16) : arc
    case 'surprised':
      return open(30, 10)
    case 'think':
      return (
        <>
          {open(26, 15)}
          {side === 'R' && <path d={`M${cx - 20} ${cy - 40} Q${cx} ${cy - 52} ${cx + 22} ${cy - 38}`} stroke={C.ink} strokeWidth="8" strokeLinecap="round" fill="none" />}
        </>
      )
    case 'concerned':
      return (
        <>
          {open(24, 14)}
          <path
            d={side === 'L' ? `M${cx - 22} ${cy - 34} L${cx + 14} ${cy - 44}` : `M${cx + 22} ${cy - 34} L${cx - 14} ${cy - 44}`}
            stroke={C.ink}
            strokeWidth="7"
            strokeLinecap="round"
          />
        </>
      )
    case 'sleepy':
      return <path d={`M${cx - 20} ${cy + 4} L${cx + 20} ${cy + 4}`} stroke={C.ink} strokeWidth="9" strokeLinecap="round" />
    default:
      return arc
  }
}
