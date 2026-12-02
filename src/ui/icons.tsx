import { JarSprite, Sprite } from './pixel'

/** Paleta comună a iconițelor (fiecare iconiță poate suprascrie câteva culori). */
const BASE: Record<string, string> = {
  k: '#1a1c2c', W: '#f4f4f4', Y: '#ffcd75', O: '#ef7d57', R: '#b13e53', G: '#94b0c2', S: '#73eff7',
  C: '#41a6f6', B: '#3b5dc9', D: '#7a4a2e', T: '#38b764', P: '#566c86', L: '#a7f070', V: '#5d275d',
}

interface IconDef { label: string; rows: string[]; pal?: Record<string, string> }

export const ICONS: Record<string, IconDef> = {
  jar: { label: 'Jar', rows: [
    '...kkkkkk...', '...kGGGGk...', '....kWWk....', '..kWWWWWWk..', '.kWSSSSSSWk.', '.kWYYYYYYWk.',
    '.kWYYOYYYWk.', '.kWYYYYOYWk.', '.kWYYYYYYWk.', '..kWWWWWWk..', '...kkkkkk...', '............'] },
  trophy: { label: 'Savings', rows: [
    '..kkkkkkkk..', 'kkkYWYYYYkkk', 'kYkYWYYYYkYk', 'kYkYYYYYYkYk', '.kkYYYYYYkk.', '...kYYYYk...',
    '....kYYk....', '.....kk.....', '....kOOk....', '...kOOOOk...', '..kkkkkkkk..', '............'] },
  house: { label: 'Home', rows: [
    '.....kk.....', '....kRRk....', '...kRRRRk...', '..kRRRRRRk..', '.kRRRRRRRRk.', 'kRRRRRRRRRRk',
    '.kWWWWWWWWk.', '.kWYYWWDDWk.', '.kWYYWWDDWk.', '.kWWWWWDDWk.', '.kkkkkkkkkk.', '............'] },
  robot: { label: 'AI / Tech', rows: [
    '.....RR.....', '.....kk.....', '..kkkkkkkk..', '..kGGGGGGk..', '..kGCGGCGk..', '..kGGGGGGk..',
    '..kGkkkkGk..', '..kkkkkkkk..', '...kGGGGk...', '.kkGGGGGGkk.', '.kGkGGGGkGk.', '..kkkkkkkk..'] },
  tv: { label: 'TV / Net', rows: [
    '..k.....k...', '...k...k....', '....k.k.....', '.kkkkkkkkkk.', '.kCBBBBBBBk.', '.kBCBBBBBBk.',
    '.kBBBBBBBBk.', '.kBBBBBBBBk.', '.kkkkkkkkkk.', '...k....k...', '............', '............'] },
  burger: { label: 'Food', pal: { G: '#38b764' }, rows: [
    '............', '...kkkkkk...', '..kYYYYYYk..', '.kYWYYYWYYk.', '.kYYYYYYYYk.', '.kkkkkkkkkk.',
    '.kGGGGGGGGk.', '.kRRRRRRRRk.', '.kDDDDDDDDk.', '.kYYYYYYYYk.', '..kkkkkkkk..', '............'] },
  gamepad: { label: 'Fun', rows: [
    '............', '............', '..kkkkkkkk..', '.kPPPPPPPPk.', 'kPPkPPPPRPPk', 'kPkkkPPRPRPk',
    'kPPkPPPPRPPk', 'kPPPPPPPPPPk', '.kPk....kPk.', '..k......k..', '............', '............'] },
  plane: { label: 'Trip', pal: { W: '#f4f4f4' }, rows: [
    '.....kk.....', '....kWWk....', '....kCCk....', '.kkkkWWkkkk.', 'kWWWWWWWWWWk', '.kkkkWWkkkk.',
    '....kWWk....', '....kWWk....', '...kkWWkk...', '..kWWWWWWk..', '...kkkkkk...', '............'] },
  heart: { label: 'Health', rows: [
    '............', '..kk....kk..', '.kRRk..kRRk.', 'kRWRRkkRRRRk', 'kRRRRRRRRRRk', 'kRRRRRRRRRRk',
    '.kRRRRRRRRk.', '..kRRRRRRk..', '...kRRRRk...', '....kRRk....', '.....kk.....', '............'] },
  gift: { label: 'Gifts', rows: [
    '............', '...kk..kk...', '..kYYkkYYk..', '.kkkkYYkkkk.', '.kRRRYYRRRk.', '.kkkkYYkkkk.',
    '..kRRYYRRk..', '..kRRYYRRk..', '..kRRYYRRk..', '..kkkkkkkk..', '............', '............'] },
  car: { label: 'Transport', pal: { G: '#333c57' }, rows: [
    '............', '............', '...kkkkk....', '..kSSkSSk...', '.kkkkkkkkkk.', 'kBBBBBBBBBBk',
    'kBWBBBBBBBRk', 'kkkkkkkkkkkk', '..kGk..kGk..', '...k....k...', '............', '............'] },
  phone: { label: 'Phone', rows: [
    '...kkkkkk...', '...kCCCCk...', '...kCWCCk...', '...kCCCCk...', '...kCCCCk...', '...kCCCCk...',
    '...kCCCCk...', '...kkkkkk...', '...kkWWkk...', '...kkkkkk...', '............', '............'] },
  shirt: { label: 'Clothes', rows: [
    '............', '..kkk..kkk..', '.kTTTkkTTTk.', 'kTTTTTTTTTTk', 'kTkTTTTTTkTk', 'kkkTTTTTTkkk',
    '..kTTTTTTk..', '..kTTTTTTk..', '..kTTTTTTk..', '..kkkkkkkk..', '............', '............'] },
  book: { label: 'Learning', rows: [
    '............', '.kkkkkkkkk..', '.kBBBBBBBWk.', '.kBYYYYBBWk.', '.kBBBBBBBWk.', '.kBBBBBBBWk.',
    '.kBBBBBBBWk.', '.kBBBBBBBWk.', '.kkkkkkkkWk.', '..kkkkkkkk..', '............', '............'] },
  star: { label: 'Goal', rows: [
    '.....kk.....', '....kYYk....', '....kYYk....', 'kkkkkYYkkkkk', '.kYYYYYYYYk.', '..kYYYYYYk..',
    '...kYYYYk...', '..kYYkkYYk..', '.kYYk..kYYk.', '.kkk....kkk.', '............', '............'] },
  gym: { label: 'Gym', pal: { S: '#566c86' }, rows: [
    '............', '............', '............', '.kk......kk.', 'kGGkkkkkkGGk', 'kGGSSSSSSGGk',
    'kGGkkkkkkGGk', '.kk......kk.', '............', '............', '............', '............'] },
  bolt: { label: 'Energy', rows: [
    '......kkk...', '.....kYYk...', '....kYYk....', '...kYYk.....', '..kYYYYYYk..', '...kkkYYk...',
    '.....kYk....', '....kYk.....', '....kk......', '............', '............', '............'] },
  coin: { label: 'Money', rows: [
    '....kkkk....', '..kkYYYYkk..', '.kYYYYYYYYk.', '.kYWYYOYYYk.', 'kYWYYYOYYYYk', 'kYYYYYOYYYYk',
    'kYYYYYOYYYYk', 'kYYYYYOYYYYk', '.kYYYYOYYYk.', '.kYYYYYYYYk.', '..kkYYYYkk..', '....kkkk....'] },
  card: { label: 'Card', rows: [
    '............', '............', 'kkkkkkkkkkkk', 'kBBBBBBBBBBk', 'kkkkkkkkkkkk', 'kBBBBBBBBBBk',
    'kBYYBBBBBBBk', 'kBYYBBBSSSBk', 'kBBBBBBBBBBk', 'kkkkkkkkkkkk', '............', '............'] },
  cash: { label: 'Cash', pal: { G: '#257179' }, rows: [
    '............', '............', 'GGGGGGGGGGGG', 'GLLLLLLLLLLG', 'GLGLLTTLLGLG', 'GLLLLTTLLLLG',
    'GLLLLTTLLLLG', 'GLGLLTTLLGLG', 'GLLLLLLLLLLG', 'GGGGGGGGGGGG', '............', '............'] },
  flag: { label: 'Quests', rows: [
    '.kk.........', '.kRRRRRk....', '.kRRRRRRRk..', '.kRRRRRRk...', '.kRRRRk.....', '.kk.........',
    '.kk.........', '.kk.........', '.kk.........', '.kk.........', 'kkkk........', '............'] },
  gear: { label: 'Settings', rows: [
    '....kkkk....', '.kk.kGGk.kk.', '.kGkGGGGkGk.', '..kGGGGGGk..', 'kkGGGkkGGGkk', 'kGGGk..kGGGk',
    'kGGGk..kGGGk', 'kkGGGkkGGGkk', '..kGGGGGGk..', '.kGkGGGGkGk.', '.kk.kGGk.kk.', '....kkkk....'] },
  sword: { label: 'Bills', rows: [
    '..........kk', '.........kWk', '........kWk.', '.......kWk..', '......kWk...', '.kk..kWk....',
    '..kkkWk.....', '...kYk......', '..kkkYk.....', '.kOk..kk....', 'kOk.........', '.k..........'] },
  calendar: { label: 'Calendar', rows: [
    '............', '.kk.kkkk.kk.', 'kRRkRRRRkRRk', 'kRRRRRRRRRRk', 'kkkkkkkkkkkk', 'kWWWWWWWWWWk',
    'kWYWWYWWYWWk', 'kWWWWWWWWWWk', 'kWYWWYWWOOWk', 'kWWWWWWWOOWk', 'kkkkkkkkkkkk', '............'] },
  up: { label: 'In', pal: { X: '#a7f070' }, rows: [
    '.....kk.....', '....kXXk....', '...kXXXXk...', '..kXXXXXXk..', '.kXXXXXXXXk.', 'kkkkXXXXkkkk',
    '...kXXXXk...', '...kXXXXk...', '...kXXXXk...', '...kkkkkk...', '............', '............'] },
  down: { label: 'Out', pal: { X: '#ef7d57' }, rows: [
    '............', '............', '...kkkkkk...', '...kXXXXk...', '...kXXXXk...', '...kXXXXk...',
    'kkkkXXXXkkkk', '.kXXXXXXXXk.', '..kXXXXXXk..', '...kXXXXk...', '....kXXk....', '.....kk.....'] },
}

/** Iconițele pe care le poate alege utilizatorul pentru un borcan. */
export const PICKABLE = ['jar', 'house', 'robot', 'tv', 'burger', 'gamepad', 'plane', 'heart', 'gift', 'car', 'phone', 'shirt', 'book', 'gym', 'bolt', 'star', 'trophy', 'coin']

export function Icon({ name, size = 24, title }: { name: string; size?: number; title?: string }) {
  const def = ICONS[name] ?? ICONS.jar
  return <Sprite rows={def.rows} palette={{ ...BASE, ...def.pal }} scale={size / 12} title={title} className="icon" />
}

/** Borcan pixelat cu iconița categoriei „lipită” pe el, ca o etichetă. */
export function JarWithIcon({ fill, color, icon, scale = 4, overdue }: { fill: number; color: string; icon: string; scale?: number; overdue?: boolean }) {
  return (
    <span className="jar-with-icon" style={{ width: 14 * scale, height: 16 * scale }}>
      <JarSprite fill={fill} color={color} scale={scale} overdue={overdue} />
      <span className="jar-label" style={{ top: 7 * scale, width: 6 * scale, height: 6 * scale, left: 4 * scale }}>
        <Icon name={icon} size={6 * scale} />
      </span>
    </span>
  )
}
