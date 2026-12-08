/*
 * Streak campfire, low-poly cartoon style (approved concept: faceted rocks, pale square-cut sticks,
 * a layered orange flame that rises out of the cone of sticks).
 *   burning · faint · brink (wriggling, nearly out) · out (cold ash, thin smoke)
 * plus a flare-up for the moment the day's goal is reached: fresh sticks drop onto the fire.
 * A longer streak shows as a wider bed of coals with more burnt-down remnants from earlier days.
 * Everything is drawn on one canvas, no image files.
 */

// The scene is drawn in a fixed coordinate box and scaled to the element's width.
const VX = 44, VY = 22, VW = 224, VH = 208
const CX = 156, BED_Y = 180

import type { FireState } from './streak'

type RGB = number[]
type Pt = [number, number]
interface Wood { lit: RGB; shade: RGB; end: RGB }
/** [base, tip, width, wood, how much of it is charred 0–1] */
type Stick = [Pt, Pt, number, Wood, number]
type Rock = [number, number, 1 | 2 | 3, number, number]
interface Vars { e: number; heat: number; glow: number; sparks: number; smoke: number; smokeA: number; wriggle: number }
interface Spark { x: number; y: number; vx: number; vy: number; life: number; age: number; s: number }
interface Puff extends Spark { rot: number }

export const STATES: Record<FireState, Vars> = {
  //        flame  coals  firelight  sparks/s  smoke/s  smoke alpha  wriggle
  burning: { e: 1,   heat: 1,   glow: 1,   sparks: 14, smoke: .5,  smokeA: .10, wriggle: 0 },
  faint:   { e: .44, heat: .62, glow: .5,  sparks: 4,  smoke: 1.1, smokeA: .12, wriggle: .25 },
  brink:   { e: .15, heat: .34, glow: .2,  sparks: 1,  smoke: 2.2, smokeA: .24, wriggle: 1 },
  out:     { e: 0,   heat: .04, glow: 0,   sparks: 0,  smoke: .6,  smokeA: .18, wriggle: 0 },
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t))
const css = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`
const FIRE = hex('#FF9A3C')

/** Small seeded random generator, so the scene looks the same on every visit. */
function rng(seed: number) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}

// ---------- rocks ----------
const ROCK = ['#A39380', '#837466', '#6A5E52', '#544A41'].map(hex)
const ROCK_SHAPES: Record<1 | 2 | 3, Pt[][]> = {
  1: [[[-16, -6], [-8, -14], [6, -15], [16, -7], [10, 0], [-6, 1]], [[-16, -6], [-6, 1], [-5, 9], [-15, 4]], [[-6, 1], [10, 0], [9, 9], [-5, 9]], [[10, 0], [16, -7], [16, 3], [9, 9]]],
  2: [[[-10, -12], [0, -18], [11, -12], [6, -5], [-6, -5]], [[-10, -12], [-6, -5], [-6, 8], [-13, 3]], [[-6, -5], [6, -5], [7, 8], [-6, 8]], [[6, -5], [11, -12], [13, 2], [7, 8]]],
  3: [[[-18, -3], [-10, -9], [8, -10], [18, -4], [8, 1], [-10, 1]], [[-18, -3], [-10, 1], [-9, 6], [-17, 3]], [[-10, 1], [8, 1], [9, 6], [-9, 6]], [[8, 1], [18, -4], [17, 2], [9, 6]]],
}
//                     x    y   shape scale flip
const BACK_ROCKS: Rock[] = [[104, 170, 1, 1.15, 0], [134, 160, 3, 1.0, 1], [178, 160, 2, 1.0, 0], [208, 170, 1, 1.15, 1]]
const FRONT_ROCKS: Rock[] = [[70, 204, 3, .6, 0], [88, 192, 2, 1.1, 0], [116, 208, 1, 1.2, 1], [156, 214, 3, 1.25, 0], [194, 208, 1, 1.15, 0], [222, 192, 2, 1.05, 1], [244, 206, 1, .55, 1]]

// ---------- sticks ----------
const PALE: Wood = { lit: hex('#EAC892'), shade: hex('#C79C66'), end: hex('#F3DDB4') }
const DARKER: Wood = { lit: hex('#D9B582'), shade: hex('#B08756'), end: hex('#E6CBA0') }
// [base, tip, width, wood, how much of it is charred]
const LAYOUTS: Record<FireState, Stick[]> = {
  burning: [[[176, 182], [152, 120], 10, DARKER, .3], [[158, 176], [156, 118], 9, PALE, .3], [[130, 186], [160, 120], 10, PALE, .3], [[184, 188], [148, 122], 10, PALE, .3], [[148, 190], [157, 124], 9, DARKER, .3]],
  faint: [[[178, 182], [152, 142], 10, DARKER, .42], [[128, 186], [160, 142], 10, PALE, .42], [[186, 188], [148, 144], 10, PALE, .42], [[146, 190], [158, 146], 9, DARKER, .42]],
  brink: [[[104, 180], [150, 176], 9, PALE, .7], [[212, 178], [164, 174], 9, PALE, .7], [[126, 188], [176, 182], 9, DARKER, .65]],
  out: [[[104, 180], [150, 176], 9, PALE, .85], [[212, 178], [164, 174], 9, PALE, .85], [[126, 188], [176, 182], 9, DARKER, .85]],
}
const SCORCH = { lit: hex('#B98A57'), shade: hex('#94683F') }
const BURNT = { lit: hex('#6E4A30'), shade: hex('#573A27') }
const CHAR = { lit: hex('#3B2C22'), shade: hex('#2A1F18') }

// ---------- flame ----------
// Four layers, outside in. Coordinates: x across (-36..36), y up (0..140); scaled to the flame's size.
const FLAME: { c: string; p: Pt[] }[] = [
  { c: '#E8742A', p: [[0, -6], [-22, -2], [-33, 14], [-34, 36], [-28, 58], [-30, 84], [-18, 70], [-12, 100], [-4, 84], [2, 140], [10, 96], [16, 112], [20, 78], [30, 92], [32, 60], [36, 36], [32, 12], [22, -2]] },
  { c: '#F5A13A', p: [[0, -4], [-16, 0], [-24, 14], [-24, 36], [-18, 58], [-14, 80], [-6, 66], [0, 104], [8, 70], [16, 82], [22, 52], [25, 28], [20, 8], [12, -2]] },
  { c: '#F9C94F', p: [[0, -2], [-10, 2], [-15, 16], [-12, 36], [-6, 52], [0, 76], [6, 52], [12, 34], [14, 16], [9, 2]] },
  { c: '#FDE58E', p: [[-5, 2], [-7, 14], [0, 36], [7, 14], [5, 2]] },
]
// flame size by strength e: [e, height, width, base y]
const FLAME_SIZE = [[0, 0, 0, 176], [.15, 20, 16, 172], [.44, 48, 40, 170], [1, 86, 52, 162]]
function flameSize(e: number): { h: number; w: number; y: number } {
  if (e >= 1) return { h: 86 + (e - 1) * 60, w: 52 + (e - 1) * 22, y: 162 }
  for (let i = 1; i < FLAME_SIZE.length; i++) {
    const [e0, h0, w0, y0] = FLAME_SIZE[i - 1], [e1, h1, w1, y1] = FLAME_SIZE[i]
    if (e <= e1) { const t = (e - e0) / (e1 - e0); return { h: h0 + (h1 - h0) * t, w: w0 + (w1 - w0) * t, y: y0 + (y1 - y0) * t } }
  }
  return { h: 0, w: 0, y: 176 }
}

const easeOutBack = (t: number) => { const c = 1.6; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2) }

export class Campfire {
  root: HTMLElement
  canvas: HTMLCanvasElement
  c: CanvasRenderingContext2D
  k = 1
  T = 0
  sparks: Spark[] = []
  smoke: Puff[] = []
  accS = 0
  accSm = 0
  boost = 0
  state: FireState
  cur: Vars
  drop: { t: number } | null
  ghost: { layout: Stick[]; a: number } | null
  streak = 0
  bed = { rx: 44, ry: 12 }
  coals: { x: number; y: number; s: number; ph: number }[] = []
  chunks: Stick[] = []
  motion: MediaQueryList
  frame: number | null
  last = 0

  constructor(root: HTMLElement, { state = 'faint' as FireState, streak = 1 } = {}) {
    this.root = root
    root.classList.add('campfire')
    root.style.aspectRatio = `${VW} / ${VH}`
    root.innerHTML = '<canvas aria-hidden="true"></canvas>'
    this.canvas = root.querySelector('canvas')!
    this.c = this.canvas.getContext('2d')!

    this.state = state
    this.cur = { ...STATES[state] }
    this.drop = null   // fresh sticks falling onto the fire after a flare
    this.ghost = null  // the old sticks, sinking into the coals as the fresh ones land
    this.setStreak(streak)
    this.fit()
    this.warm()

    this.motion = matchMedia('(prefers-reduced-motion: reduce)')
    this.frame = null
    this.loop = this.loop.bind(this)
    this.refresh = this.refresh.bind(this)
    this.onResize = this.onResize.bind(this)
    this.motion.addEventListener('change', this.refresh)
    document.addEventListener('visibilitychange', this.refresh)
    addEventListener('resize', this.onResize)
    this.refresh()
  }

  /** Stop animating and let go of the page. */
  destroy() {
    if (this.frame !== null) cancelAnimationFrame(this.frame)
    this.frame = null
    this.motion.removeEventListener('change', this.refresh)
    document.removeEventListener('visibilitychange', this.refresh)
    removeEventListener('resize', this.onResize)
    this.root.innerHTML = ''
  }

  onResize() { this.fit(); this.paint() }

  // ---------- public ----------
  setState(state: FireState) {
    if (state === this.state) return
    this.state = state; this.drop = null; this.ghost = null
  }

  /** A longer streak: a wider bed of coals and more burnt-down remnants of earlier days' wood. */
  setStreak(streak: number) {
    this.streak = streak
    const grow = clamp((streak - 1) / 40, 0, 1)
    this.bed = { rx: 44 + grow * 12, ry: 12 + grow * 3 }
    const r = rng(7)
    const nCoals = 7 + Math.round(grow * 12)
    this.coals = Array.from({ length: nCoals }, () => {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * .82
      return { x: CX + Math.cos(a) * this.bed.rx * d, y: BED_Y + Math.sin(a) * this.bed.ry * d, s: 2.6 + r() * 2.4, ph: r() * 6.3 }
    })
    const nChunks = streak >= 30 ? 5 : streak >= 7 ? 3 : streak >= 3 ? 2 : 0
    const r2 = rng(23)
    this.chunks = Array.from({ length: nChunks }, () => {
      const a = r2() * Math.PI * 2, d = .35 + r2() * .5
      const x = CX + Math.cos(a) * this.bed.rx * d, y = BED_Y + Math.sin(a) * this.bed.ry * d
      const t = (r2() - .5) * .6 + (r2() < .5 ? 0 : Math.PI), len = 9 + r2() * 7
      return [[x - Math.cos(t) * len / 2, y - Math.sin(t) * len / 4], [x + Math.cos(t) * len / 2, y + Math.sin(t) * len / 4], 7, PALE, 1] as Stick
    })
  }

  /** The day's goal was just reached: fresh sticks drop on, the fire catches, sparks fly. */
  flare() {
    if (this.state !== 'burning') {
      this.ghost = { layout: LAYOUTS[this.state], a: 1 }
      this.drop = { t: 0 }
    }
    this.state = 'burning'
    this.cur.e = Math.max(this.cur.e, .5)
    this.boost = 1
    for (let i = 0; i < 40; i++) this.spawnSpark(1.8)
  }

  // ---------- simulation ----------
  fit() {
    const d = devicePixelRatio || 1
    const w = this.root.clientWidth || VW
    const k = (w / VW) * d
    this.canvas.width = Math.round(VW * k); this.canvas.height = Math.round(VH * k)
    this.k = k
  }

  target() {
    const t = { ...STATES[this.state] }
    if (this.state === 'brink') {
      // a flame that keeps nearly dying and catching again
      const T = this.T
      t.e = .17 + .05 * Math.sin(T * 2.3) + .04 * Math.sin(T * 5.7 + 1)
      if (T % 4.6 < .75) { t.e *= .15; t.glow *= .35 }
    }
    if (this.boost > 0) t.e += .45 * this.boost
    return t
  }

  spawnSpark(boost = 1) {
    const f = flameSize(clamp(this.cur.e, 0, 1.5))
    this.sparks.push({
      x: CX + (Math.random() - .5) * f.w * .5, y: f.y - f.h * (.3 + Math.random() * .3),
      vx: (Math.random() - .5) * 18 * boost, vy: -(22 + Math.random() * 30) * boost,
      life: .6 + Math.random() * .8, age: 0, s: 1 + Math.random() * 1.2,
    })
  }

  step(dt: number) {
    this.T += dt
    if (this.boost > 0) this.boost = Math.max(0, this.boost - dt / 2.2)
    const tg = this.target()
    const k = (rate: number) => 1 - Math.exp(-dt * rate)
    this.cur.e += (tg.e - this.cur.e) * k(this.state === 'brink' ? 5 : this.boost > 0 ? 6 : 1.6)
    for (const key of ['heat', 'glow', 'sparks', 'smoke', 'smokeA', 'wriggle'] as const) this.cur[key] += (tg[key] - this.cur[key]) * k(1.1)
    if (this.drop && (this.drop.t += dt) > 1.2) this.drop = null
    if (this.ghost && (this.ghost.a -= dt * 2.2) <= 0) this.ghost = null

    this.accS += this.cur.sparks * dt
    while (this.accS >= 1) { this.accS--; this.spawnSpark() }
    this.accSm += this.cur.smoke * dt
    while (this.accSm >= 1) {
      this.accSm--
      const f = flameSize(clamp(this.cur.e, 0, 1))
      this.smoke.push({ x: CX + (Math.random() - .5) * 10, y: Math.min(f.y - f.h * .8, BED_Y - 8), vx: (Math.random() - .5) * 5, vy: -(9 + Math.random() * 6), life: 3.6, age: 0, s: 3 + Math.random() * 2, rot: Math.random() * 6 })
    }
    this.sparks = this.sparks.filter((s) => {
      s.age += dt; s.x += s.vx * dt + Math.sin(s.age * 7 + s.x) * 6 * dt; s.y += s.vy * dt; s.vy *= 1 - .4 * dt
      return s.age < s.life
    })
    this.smoke = this.smoke.filter((s) => {
      s.age += dt; s.x += s.vx * dt + Math.sin(s.age * 1.2 + s.x) * 4 * dt; s.y += s.vy * dt; s.s += 4 * dt; s.rot += dt * .4
      return s.age < s.life && s.y > VY - 10
    })
  }
  warm() { for (let i = 0; i < 90; i++) this.step(1 / 30) }

  // ---------- drawing ----------
  flicker() { return .88 + .08 * Math.sin(this.T * 9.1) + .04 * Math.sin(this.T * 23.7) }

  poly(pts: Pt[], fill: string | CanvasGradient) {
    const c = this.c
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1])
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1])
    c.closePath(); c.fillStyle = fill; c.fill()
  }

  /** A faceted rock. Faces turned toward the fire pick up its light. */
  rock([x, y, shape, s, flip]: Rock, front: boolean) {
    const f = flip ? -1 : 1
    const T = (p: Pt): Pt => [x + p[0] * s * f, y + p[1] * s]
    const [top, left, face, right] = ROCK_SHAPES[shape]
    const light = this.cur.glow * this.flicker()
    // back rocks face the fire with their front; front rocks catch it on their tops
    const warm = (col: RGB, lit: number) => css(mix(col, FIRE, clamp(lit * light, 0, .5)))
    this.poly(top.map(T), warm(ROCK[0], front ? .32 : .12))
    this.poly(left.map(T), warm(flip ? ROCK[3] : ROCK[1], front ? 0 : .2))
    this.poly(face.map(T), warm(ROCK[2], front ? 0 : .34))
    this.poly(right.map(T), warm(flip ? ROCK[1] : ROCK[3], front ? 0 : .2))
  }

  /** A square-cut stick: a lit face and a shaded face, fading from bark into charcoal at the burnt end. */
  stick([a, b, w, wood, char]: Stick, dy = 0, alpha = 1) {
    const c = this.c
    const ax = a[0], ay = a[1] + dy, bx = b[0], by = b[1] + dy
    const dx = bx - ax, dyy = by - ay, L = Math.hypot(dx, dyy), ux = dx / L, uy = dyy / L, nx = -uy, ny = ux, h = w / 2
    const pt = (t: number, k: number): Pt => [ax + dx * t + nx * k, ay + dyy * t + ny * k]
    const out = this.state === 'out'
    c.save(); c.globalAlpha = alpha
    for (const [face, k0, k1] of [['lit', -h, 0], ['shade', 0, h]] as const) {
      let fill: string | CanvasGradient = css(wood[face])
      if (char > 0) {
        const t0 = Math.max(0, 1 - char - .3), m = (1 - char - t0) / (1 - t0)
        const [x0, y0] = pt(t0, 0), [x1, y1] = pt(1, 0)
        const g = c.createLinearGradient(x0, y0, x1, y1)
        g.addColorStop(0, css(wood[face]))
        g.addColorStop(clamp(m, 0, 1), css(SCORCH[face]))
        g.addColorStop(clamp(m + (1 - m) * .45, 0, 1), css(BURNT[face]))
        g.addColorStop(1, css(out ? mix(CHAR[face], [40, 34, 30], .3) : CHAR[face]))
        fill = g
      }
      this.poly([pt(0, k0), pt(1, k0), pt(1, k1), pt(0, k1)], fill)
    }
    // the cut end facing out
    this.poly([pt(0, -h), pt(0, h), [ax - ux * 2 + nx * h * .6, ay - uy * 2 + ny * h * .6], [ax - ux * 2 - nx * h * .6, ay - uy * 2 - ny * h * .6]], css(char >= 1 ? CHAR.lit : wood.end))
    // the burnt end smoulders while the fire is alive
    const hot = this.cur.heat * (char >= .6 ? .8 : .5)
    if (hot > .08 && char > 0) {
      const [ex, ey] = pt(1, 0), p = .6 + .4 * Math.sin(this.T * 3 + ax)
      this.poly([[ex - 3, ey], [ex, ey - 2.2], [ex + 3, ey], [ex, ey + 2]], css(hex('#F07A2A'), clamp(hot * p, 0, 1)))
    }
    c.restore()
  }

  drawFlame() {
    const e = clamp(this.cur.e, 0, 1.6)
    if (e < .02) return
    const c = this.c, f = flameSize(e), T = this.T
    const fl = this.flicker()
    const sx = f.w / 70, sy = (f.h / 140) * (.94 + .06 * fl)
    const wr = this.cur.wriggle
    const sway = Math.sin(T * 1.7) * 2 + wr * (Math.sin(T * 4.3) * 7 + Math.sin(T * 7.9) * 3)
    c.save(); c.globalAlpha = clamp(e * 5, 0, 1)
    FLAME.forEach((layer, li) => {
      const pts = layer.p.map(([x, y], i): Pt => {
        const up = clamp(y / 140, 0, 1)
        const lick = 1 + .14 * Math.sin(T * (5.1 + li * .7) + i * 2.1) * up + .06 * Math.sin(T * 11 + i) * up
        const wob = Math.sin(T * (3.3 + li * .4) + i * 1.7) * 3.2 * up
        return [CX + (x + wob) * sx + sway * up, f.y - y * lick * sy]
      })
      this.poly(pts, layer.c)
    })
    c.restore()
  }

  paint() {
    const c = this.c, k = this.k, cur = this.cur
    c.setTransform(k, 0, 0, k, -VX * k, -VY * k)
    c.clearRect(VX, VY, VW, VH)

    // the patch of ground the fire sits on
    c.fillStyle = css(hex('#D6C4A8'), .85)
    c.beginPath(); c.ellipse(CX, 206, 112, 22, 0, 0, 7); c.fill()

    BACK_ROCKS.forEach((r) => this.rock(r, false))

    // bed: dark coals while alive, grey ash once it goes cold
    const cold = clamp(1 - cur.heat * 2.6, 0, 1)
    c.fillStyle = css(mix(hex('#5E4C40'), hex('#B8B0A4'), cold))
    c.beginPath(); c.ellipse(CX, BED_Y, this.bed.rx, this.bed.ry, 0, 0, 7); c.fill()
    this.coals.forEach((p) => {
      const glow = clamp(cur.heat * (.55 + .45 * Math.sin(this.T * 2.2 + p.ph)), 0, 1)
      const col = mix(mix(hex('#3A2C24'), hex('#8E877E'), cold), hex(glow > .55 ? '#F7A03A' : '#E0612A'), glow)
      this.poly([[p.x - p.s, p.y], [p.x, p.y - p.s * .7], [p.x + p.s, p.y], [p.x, p.y + p.s * .6]], css(col))
    })
    this.chunks.forEach((s) => this.stick(s))

    // the old sticks sink away as fresh ones land on top
    const ghost = this.ghost
    if (ghost) ghost.layout.forEach((s) => this.stick(s, (1 - ghost.a) * 6, ghost.a))
    const drop = this.drop
    LAYOUTS[this.state].forEach((s, i) => {
      if (!drop) return this.stick(s)
      const p = clamp((drop.t - i * .07) / .38, 0, 1)
      if (p > 0) this.stick(s, -46 * (1 - easeOutBack(p)), clamp(p * 3, 0, 1))
    })

    this.drawFlame()

    this.sparks.forEach((s) => {
      const a = 1 - s.age / s.life
      this.poly([[s.x - s.s, s.y], [s.x, s.y - s.s * 1.4], [s.x + s.s, s.y], [s.x, s.y + s.s]], css(hex(a > .5 ? '#FDD36A' : '#F08A2E'), a))
    })

    FRONT_ROCKS.forEach((r) => this.rock(r, true))

    // smoke: soft grey facets drifting up
    this.smoke.forEach((s) => {
      const t = s.age / s.life, a = cur.smokeA * (t < .15 ? t / .15 : 1 - (t - .15) / .85)
      const pts = Array.from({ length: 6 }, (_, i): Pt => { const an = s.rot + i * Math.PI / 3; return [s.x + Math.cos(an) * s.s, s.y + Math.sin(an) * s.s * .85] })
      this.poly(pts, css(hex('#8C857C'), clamp(a, 0, 1)))
    })
  }

  loop(now: number) {
    this.step(Math.min(.05, (now - this.last) / 1000))
    this.last = now
    this.paint()
    this.frame = requestAnimationFrame(this.loop)
  }
  refresh() {
    if (this.frame !== null) cancelAnimationFrame(this.frame)
    this.frame = null
    this.paint()
    if (!this.motion.matches && !document.hidden) { this.last = performance.now(); this.frame = requestAnimationFrame(this.loop) }
  }
}

/** Crackle + whoosh for the flare-up. Generated, no sound files. */
let ac: AudioContext | undefined
export function crackle() {
  try {
    ac ??= new AudioContext()
    if (ac.state === 'suspended') void ac.resume()
    const rate = ac.sampleRate, len = Math.floor(1.1 * rate)
    const buf = ac.createBuffer(1, len, rate), d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) { // the whoosh of flames catching
      const t = i / len, env = t < .12 ? t / .12 : Math.pow(1 - (t - .12) / .88, 2.2)
      d[i] = (Math.random() * 2 - 1) * env * .22
    }
    for (let p = 0; p < 34; p++) { // pops of burning wood
      const start = Math.floor(Math.pow(Math.random(), 1.4) * .95 * len)
      const pl = Math.floor((.6 + Math.random() * 3) / 1000 * rate), amp = .3 + Math.random() * .7
      for (let i = 0; i < pl && start + i < len; i++) d[start + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i / (pl / 3))
    }
    const src = ac.createBufferSource(); src.buffer = buf
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6500
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 180
    const g = ac.createGain(); g.gain.value = .55
    src.connect(hp).connect(lp).connect(g).connect(ac.destination)
    src.start()
  } catch { /* sound is optional */ }
}
