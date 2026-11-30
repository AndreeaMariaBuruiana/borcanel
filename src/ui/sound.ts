// Sunete 8-bit generate pe loc (fără fișiere audio).
let ctx: AudioContext | null = null

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'square', vol = 0.06) {
  ctx ??= new AudioContext()
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, ctx.currentTime + start)
  g.gain.setValueAtTime(vol, ctx.currentTime + start)
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur)
  o.connect(g).connect(ctx.destination)
  o.start(ctx.currentTime + start)
  o.stop(ctx.currentTime + start + dur)
}

export const sfx = {
  coin: () => { tone(988, 0, 0.08); tone(1319, 0.08, 0.25) },
  jackpot: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.07, 0.12)),
  click: () => tone(440, 0, 0.04, 'square', 0.03),
  pay: () => { tone(330, 0, 0.08); tone(247, 0.09, 0.18) },
  error: () => { tone(160, 0, 0.12, 'sawtooth'); tone(120, 0.12, 0.2, 'sawtooth') },
}

export function play(enabled: boolean, name: keyof typeof sfx) {
  if (!enabled) return
  try {
    sfx[name]()
  } catch {
    /* audio indisponibil */
  }
}
