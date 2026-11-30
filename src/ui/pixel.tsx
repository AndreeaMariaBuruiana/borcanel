import { useEffect, useState, type CSSProperties } from 'react'

type Palette = Record<string, string>

/** Desenează o hartă de pixeli (un caracter = un pixel) ca SVG clar, fără blur. */
export function Sprite({ rows, palette, scale = 4, className, style, title }: {
  rows: string[]; palette: Palette; scale?: number; className?: string; style?: CSSProperties; title?: string
}) {
  const w = Math.max(...rows.map((r) => r.length))
  const rects: React.ReactNode[] = []
  rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const ch = row[x]
      let len = 1
      while (row[x + len] === ch) len++
      if (palette[ch]) rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={len} height={1} fill={palette[ch]} />)
      x += len
    }
  })
  return (
    <svg className={className} style={style} width={w * scale} height={rows.length * scale} viewBox={`0 0 ${w} ${rows.length}`}
      shapeRendering="crispEdges" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {rects}
    </svg>
  )
}

// ---------- Personajul principal: păr șaten, ochelari rotunzi ----------

const HERO_PALETTE: Palette = {
  H: '#4a2a1c', h: '#7a4a2e', s: '#f2c4a0', d: '#d99c7a', g: '#1a1c2c', w: '#c8f0ff', e: '#1a1c2c',
  m: '#b13e53', c: '#ef9a8a', t: '#5d275d', T: '#3d1a3d', p: '#333c57', b: '#1a1c2c', y: '#ffcd75',
}

const HERO_TOP = [
  '....HHHHHHHH....',
  '..HHhhhhhhhhHH..',
  '.HhhhhhhhhhhhhH.',
  'HhhhhhhhhhhhhhhH',
  'HhhhhshhhhhshhhH',
  'HhssssssssssssHH',
  'HhssggssssggsshH',
]
// lentile deschise la culoare, cu ochii ca pixeli închiși – ca să se vadă ochelarii rotunzi, nu de soare
const EYES_OPEN = ['HhsgweggggewgshH', 'HhsgwegssgewgshH']
const EYES_SHUT = ['HhsgwwggggwwgshH', 'HhsgeegssgeegshH']
const HERO_FACE_LOW = ['HhssggssssggsshH', 'HhscsssddssscshH']
const MOUTH = 'HhdssssmmssssdhH'
const MOUTH_HAPPY = 'HhdssmmmmmmssdhH'
const HERO_BODY = [
  'HhhdssssssssdhhH',
  'HhhH..dssd..HhhH',
  'HhttttyttttttthH',
  '.HttttttttttttH.',
  '.stttttttttttts.',
  '..TTTTTTTTTTTT..',
  '...pppppppppp...',
  '...pppp..pppp...',
  '...pppp..pppp...',
  '..bbbbb..bbbbb..',
]

export function heroRows(mood: 'idle' | 'blink' | 'happy') {
  return [...HERO_TOP, ...(mood === 'blink' ? EYES_SHUT : EYES_OPEN), ...HERO_FACE_LOW, mood === 'happy' ? MOUTH_HAPPY : MOUTH, ...HERO_BODY]
}

/** Eroina, cu clipit automat. `happy` = sare de bucurie. */
export function Hero({ happy = false, scale = 6 }: { happy?: boolean; scale?: number }) {
  const [blink, setBlink] = useState(false)
  useEffect(() => {
    const id = setInterval(() => {
      setBlink(true)
      setTimeout(() => setBlink(false), 160)
    }, 3800)
    return () => clearInterval(id)
  }, [])
  return (
    <Sprite rows={heroRows(happy ? 'happy' : blink ? 'blink' : 'idle')} palette={HERO_PALETTE} scale={scale}
      className={happy ? 'hero hero-jump' : 'hero'} title="Eroina" />
  )
}

// ---------- Borcan ----------

const JAR_SHAPE = [
  '..LLLLLLLLLL..',
  '..LllllllllL..',
  '...OIIIIIIO...',
  '..OIIIIIIIIO..',
  '.OIIIIIIIIIIO.',
  '.OGIIIIIIIIIO.',
  '.OGIIIIIIIIIO.',
  '.OGIIIIIIIIIO.',
  '.OIIIIIIIIIIO.',
  '.OIIIIIIIIIIO.',
  '.OIIIIIIIIIIO.',
  '.OIIIIIIIIIIO.',
  '.OIIIIIIIIIIO.',
  '.OIIIIIIIIIIO.',
  '..OIIIIIIIIO..',
  '...OOOOOOOO...',
]
const FILLABLE_ROWS = 13 // rândurile 2..14

/** Borcan pixelat umplut proporțional (0..1) cu culoarea dată. */
export function JarSprite({ fill, color, scale = 4, overdue = false }: { fill: number; color: string; scale?: number; overdue?: boolean }) {
  const filledRows = Math.round(Math.max(0, Math.min(1, fill)) * FILLABLE_ROWS)
  const firstFilled = 2 + FILLABLE_ROWS - filledRows
  const rows = JAR_SHAPE.map((r, y) => {
    const full = y >= firstFilled && y <= 14
    const surface = full && y === firstFilled && filledRows < FILLABLE_ROWS
    return r.replace(/[IG]/g, (ch) => (full ? (surface ? 'S' : ch === 'G' ? 'K' : 'F') : ch))
  })
  return (
    <Sprite rows={rows} scale={scale} className={overdue ? 'shake' : undefined} palette={{
      L: overdue ? '#b13e53' : '#94b0c2', l: overdue ? '#ef7d57' : '#f4f4f4', O: '#f4f4f4',
      I: '#1f2238', G: '#566c86', F: color, K: '#f4f4f4', S: lighten(color),
    }} />
  )
}

function lighten(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v: number) => Math.min(255, Math.round(v + (255 - v) * 0.45))
  return `rgb(${ch(n >> 16)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`
}

// ---------- Monedă, card, cash, trofeu ----------

export const COIN = ['..oooo..', '.oyyyyo.', 'oywyyoyo', 'oywyyoyo', 'oyyyyoyo', 'oyyyyyyo', '.oyyyyo.', '..oooo..']
export const COIN_PALETTE: Palette = { o: '#ef7d57', y: '#ffcd75', w: '#f4f4f4' }
export const Coin = ({ scale = 3 }: { scale?: number }) => <Sprite rows={COIN} palette={COIN_PALETTE} scale={scale} />

const CARD = ['bbbbbbbbbbbb', 'bccccccccccb', 'bkkkkkkkkkkb', 'bccccccccccb', 'bcyycccccccb', 'bcyycccwwwcb', 'bccccccccccb', 'bbbbbbbbbbbb']
const CASH = ['gggggggggggg', 'gllllllllllg', 'glgllyyllglg', 'gllllyyllllg', 'gllllyyllllg', 'glgllyyllglg', 'gllllllllllg', 'gggggggggggg']
const TROPHY = ['yyyyyyyyyy', 'yoyyyyyyoy', 'yoyyyyyyoy', '.yyyyyyyy.', '..yyyyyy..', '...yyyy...', '....yy....', '...oooo...', '..oooooo..']

export const CardIcon = ({ scale = 4 }: { scale?: number }) => (
  <Sprite rows={CARD} scale={scale} palette={{ b: '#1a1c2c', c: '#3b5dc9', k: '#1a1c2c', y: '#ffcd75', w: '#73eff7' }} />
)
export const CashIcon = ({ scale = 4 }: { scale?: number }) => (
  <Sprite rows={CASH} scale={scale} palette={{ g: '#257179', l: '#a7f070', y: '#38b764' }} />
)
export const TrophyIcon = ({ scale = 4 }: { scale?: number }) => (
  <Sprite rows={TROPHY} scale={scale} palette={{ y: '#ffcd75', o: '#ef7d57' }} />
)

// ---------- Bară de progres segmentată (ca HP / XP) ----------

export function PixelBar({ value, color = '#a7f070', segments = 12 }: { value: number; color?: string; segments?: number }) {
  const on = Math.round(Math.max(0, Math.min(1, value)) * segments)
  return (
    <div className="pxbar" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      {Array.from({ length: segments }, (_, i) => (
        <span key={i} style={{ background: i < on ? color : undefined }} />
      ))}
    </div>
  )
}
