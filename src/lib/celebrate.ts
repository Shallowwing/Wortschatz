/**
 * The little reward for a correct answer: a burst of green leaves and the rustle of
 * a step through leaves. Both are generated in the browser, with no image or sound files.
 */

// The app's green, with a few leaves in its darker shade for depth.
const GREENS = ['#5D866C', '#5D866C', '#5D866C', '#4A6D57']
const LEAF_PATHS = [
  'M12 1 C18 5 21 11 12 23 C3 11 6 5 12 1 Z', // pointed leaf
  'M12 2 C19 4 21 12 12 22 C3 12 5 4 12 2 Z', // rounder leaf
]
const LEAF_COUNT = 16

const pickOne = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]

function makeLeaf(size: number): HTMLDivElement {
  const el = document.createElement('div')
  el.className = 'leaf'
  el.setAttribute('aria-hidden', 'true')
  el.style.width = el.style.height = `${size}px`
  el.innerHTML =
    `<svg viewBox="0 0 24 24"><path d="${pickOne(LEAF_PATHS)}" fill="${pickOne(GREENS)}"/>` +
    `<path d="M12 3 L12 21" stroke="#F5F5F0" stroke-opacity=".55" stroke-width="1" fill="none"/></svg>`
  return el
}

/** Leaves pop out from the middle-top of `from`, spin and fall (about a second). */
export function leafBurst(from: Element) {
  if (typeof window === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const r = from.getBoundingClientRect()
  const x0 = r.left + r.width / 2
  const y0 = r.top
  for (let i = 0; i < LEAF_COUNT; i++) {
    const size = 14 + Math.random() * 14
    const el = makeLeaf(size)
    document.body.appendChild(el)
    const ox = x0 - size / 2
    const oy = y0 - size / 2
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3 // mostly upward fan
    const speed = 120 + Math.random() * 140
    const dx = Math.cos(angle) * speed
    const dy = Math.sin(angle) * speed
    const fall = 140 + Math.random() * 90
    const spin = (Math.random() - 0.5) * 720
    const anim = el.animate(
      [
        { transform: `translate(${ox}px, ${oy}px) rotate(0deg) scale(.4)`, opacity: 0 },
        { transform: `translate(${ox + dx * 0.6}px, ${oy + dy * 0.6}px) rotate(${spin * 0.4}deg) scale(1)`, opacity: 1, offset: 0.25 },
        { transform: `translate(${ox + dx}px, ${oy + dy + fall * 0.4}px) rotate(${spin * 0.75}deg) scale(1)`, opacity: 1, offset: 0.6 },
        { transform: `translate(${ox + dx * 1.1}px, ${oy + dy + fall}px) rotate(${spin}deg) scale(.9)`, opacity: 0 },
      ],
      { duration: 850 + Math.random() * 350, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' },
    )
    anim.onfinish = () => el.remove()
  }
}

let audioCtx: AudioContext | undefined

/** A soft rustle of leaves underfoot: a noise bed plus gentle crackles, heel then toe. */
export function leafRustle() {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return
  try {
    audioCtx ??= new AudioContext()
    const ac = audioCtx
    if (ac.state === 'suspended') void ac.resume()
    const rate = ac.sampleRate
    const len = Math.floor(0.42 * rate)
    const buf = ac.createBuffer(1, len, rate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) {
      const t = i / len
      const env = t < 0.08 ? t / 0.08 : Math.pow(1 - (t - 0.08) / 0.92, 2)
      data[i] = (Math.random() * 2 - 1) * env * 0.35
    }
    for (let c = 0; c < 40; c++) {
      const heel = Math.random() < 0.55
      const start = Math.floor((heel ? Math.random() * 0.35 : 0.4 + Math.random() * 0.4) * len)
      const clen = Math.floor(((3 + Math.random() * 6) / 1000) * rate)
      const amp = (0.25 + Math.random() * 0.75) * (heel ? 1 : 0.7)
      for (let i = 0; i < clen && start + i < len; i++) {
        data[start + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i / (clen / 4))
      }
    }
    const src = ac.createBufferSource()
    src.buffer = buf
    const hp = ac.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 600
    const lp = ac.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 5000
    const out = ac.createGain()
    out.gain.value = 0.6
    src.connect(hp).connect(lp).connect(out).connect(ac.destination)
    const t0 = ac.currentTime + 0.01
    src.start(t0)

    // the dull weight of the foot landing
    const thump = ac.createOscillator()
    thump.type = 'sine'
    thump.frequency.setValueAtTime(110, t0)
    thump.frequency.exponentialRampToValueAtTime(55, t0 + 0.09)
    const g = ac.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(0.1, t0 + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12)
    thump.connect(g).connect(ac.destination)
    thump.start(t0)
    thump.stop(t0 + 0.15)
  } catch {
    // Sound is a nice extra; never let it break the session.
  }
}

/** Leaves from `from`, plus the rustle. */
export function celebrate(from: Element) {
  leafRustle()
  leafBurst(from)
}
