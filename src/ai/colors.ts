// Garment colours from pixels, in two steps. Each pixel is named in CIELAB (closer to how we see colour than RGB) and
// counted for its colour family (red, blue…): a pixel with little colour (chroma under NEUTRAL_CHROMA) is black, grey
// or white by its lightness; any other, the family of the nearest coloured shade of the palette. The families covering
// a fair share of the garment are kept, and each is then named by the shade nearest to the median of its own pixels
// (burgundy or red, navy or light blue): counting shades directly would split a red garment in shadow into «Rojo» and
// «Burdeos». With a mask (from the segmentation head) only garment pixels count; without one, what is connected to
// the border and looks like it is taken as background.

interface PaletteColor {
  label: string
  /** The family the shade is counted in; its own label when it is a family's base colour. */
  family: string
  rgb: [number, number, number]
}

// Reference shades; the labels are the taxonomy's. Some have several shades (light and dark grey are grey, denim is
// blue). Measured against the hand-reviewed photos of bench/colors.html.
const PALETTE: PaletteColor[] = [
  { label: 'Negro', family: 'Negro', rgb: [28, 28, 30] },
  { label: 'Blanco', family: 'Blanco', rgb: [244, 244, 240] },
  { label: 'Gris', family: 'Gris', rgb: [125, 125, 125] },
  { label: 'Gris', family: 'Gris', rgb: [80, 82, 86] },
  { label: 'Gris', family: 'Gris', rgb: [192, 192, 190] },
  { label: 'Beige', family: 'Beige', rgb: [214, 196, 163] },
  { label: 'Beige', family: 'Beige', rgb: [176, 156, 118] },
  { label: 'Camel', family: 'Beige', rgb: [193, 142, 88] },
  { label: 'Camel', family: 'Beige', rgb: [166, 116, 70] },
  { label: 'Marrón', family: 'Marrón', rgb: [112, 76, 50] },
  { label: 'Marrón', family: 'Marrón', rgb: [70, 50, 38] },
  { label: 'Rojo', family: 'Rojo', rgb: [190, 32, 40] },
  { label: 'Rojo', family: 'Rojo', rgb: [150, 30, 36] },
  { label: 'Burdeos', family: 'Rojo', rgb: [104, 28, 40] },
  { label: 'Burdeos', family: 'Rojo', rgb: [66, 22, 32] },
  { label: 'Naranja', family: 'Naranja', rgb: [236, 122, 40] },
  { label: 'Amarillo', family: 'Amarillo', rgb: [238, 208, 60] },
  { label: 'Mostaza', family: 'Amarillo', rgb: [196, 148, 36] },
  { label: 'Verde', family: 'Verde', rgb: [64, 128, 72] },
  { label: 'Verde', family: 'Verde', rgb: [150, 200, 150] },
  { label: 'Verde', family: 'Verde', rgb: [30, 80, 50] },
  { label: 'Caqui', family: 'Verde', rgb: [104, 108, 62] },
  { label: 'Caqui', family: 'Verde', rgb: [134, 128, 88] },
  { label: 'Turquesa', family: 'Azul', rgb: [40, 168, 172] },
  { label: 'Azul claro', family: 'Azul', rgb: [150, 185, 220] },
  { label: 'Azul claro', family: 'Azul', rgb: [176, 204, 228] },
  { label: 'Azul', family: 'Azul', rgb: [52, 102, 190] },
  { label: 'Azul', family: 'Azul', rgb: [96, 128, 168] },
  { label: 'Azul marino', family: 'Azul', rgb: [32, 40, 78] },
  { label: 'Morado', family: 'Morado', rgb: [112, 62, 140] },
  { label: 'Lila', family: 'Morado', rgb: [180, 150, 205] },
  { label: 'Rosa', family: 'Rosa', rgb: [236, 152, 180] },
  { label: 'Rosa', family: 'Rosa', rgb: [214, 92, 140] }
]

/** sRGB (0–255) to CIELAB (D65). */
export function toLab(red: number, green: number, blue: number): [number, number, number] {
  const linear = [red, green, blue].map((value) => {
    const channel = value / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  const x = (linear[0] * 0.4124 + linear[1] * 0.3576 + linear[2] * 0.1805) / 0.95047
  const y = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722
  const z = (linear[0] * 0.0193 + linear[1] * 0.1192 + linear[2] * 0.9505) / 1.08883
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}

const NEUTRALS = new Set(['Negro', 'Blanco', 'Gris'])
const paletteLab = PALETTE.filter((entry) => !NEUTRALS.has(entry.label)).map((entry) => ({ ...entry, lab: toLab(...entry.rgb) }))
const FAMILY = new Map(PALETTE.map((entry) => [entry.label, entry.family]))
// Named by earlier versions; garments saved then may still have it.
FAMILY.set('Gris claro', 'Gris')

/** The family a colour is counted in («Burdeos» is a red, «Azul marino» a blue); a colour of no family is its own. */
export function colorFamily(label: string): string {
  return FAMILY.get(label) ?? label
}

// Measured on 74 photos of Clothing Dataset (garments on floors and walls, often dim) and 28 own photos, with the
// colours reviewed by hand (bench/colors.html): a white shirt in dim light is L ≈ 72–82 with chroma ≈ 3, and a
// faded blue one has chroma ≈ 6–8, so nearest-shade naming called most of them «Gris claro».
const NEUTRAL_CHROMA = 10
const BLACK_BELOW = 30
const WHITE_FROM = 75

/** CSS colour to show a colour name as a swatch (its first shade); several colours for «Multicolor». */
export function colorSwatch(label: string): string {
  if (label === 'Multicolor') return 'conic-gradient(#b5463c, #d9a441, #5e8a5a, #3f6ea5, #7a5a9c, #b5463c)'
  // Metals are chosen by hand (jewellery, buckles): their shine cannot be told from yellow or grey by the pixels, so
  // they are not in PALETTE and colorName never returns them.
  if (label === 'Dorado') return 'linear-gradient(135deg, #f3dc8e, #b98a2e 55%, #e9c86a)'
  if (label === 'Plateado') return 'linear-gradient(135deg, #f1f1f3, #9b9ea6 55%, #dadbe0)'
  if (label === 'Gris claro') return 'rgb(192 192 190)'
  const entry = PALETTE.find((color) => color.label === label)
  return entry ? `rgb(${entry.rgb.join(' ')})` : 'var(--stone)'
}

function nearestShade(l: number, a: number, b: number, family?: string) {
  let best = paletteLab[0]!
  let bestDistance = Infinity
  for (const entry of paletteLab) {
    if (family && entry.family !== family) continue
    const distance = (l - entry.lab[0]) ** 2 + (a - entry.lab[1]) ** 2 + (b - entry.lab[2]) ** 2
    if (distance < bestDistance) {
      best = entry
      bestDistance = distance
    }
  }
  return best
}

function neutralName(l: number) {
  return l < BLACK_BELOW ? 'Negro' : l >= WHITE_FROM ? 'Blanco' : 'Gris'
}

/** The palette colour of an RGB value: a neutral by lightness when it has little colour, else the nearest shade. */
export function colorName(red: number, green: number, blue: number): string {
  const [l, a, b] = toLab(red, green, blue)
  return Math.hypot(a, b) < NEUTRAL_CHROMA ? neutralName(l) : nearestShade(l, a, b).label
}

/** The family of a CIELAB colour: a neutral by lightness when it has little colour, else the nearest shade's. */
function familyOfLab(l: number, a: number, b: number): string {
  return Math.hypot(a, b) < NEUTRAL_CHROMA ? neutralName(l) : nearestShade(l, a, b).family
}

export interface ColorShare {
  color: string
  /** Share of the garment's pixels with this colour. */
  share: number
}

/** Border colours this close (ΔE in CIELAB) to the backdrop, and connected to the border, are the backdrop. */
const BACKDROP_DELTA = 14
/** Without a mask, a pixel counts less the further it is from the centre (gaussian, in halves of the image). */
const CENTRE_SIGMA = 0.5

/**
 * Without a mask: the backdrop is what is connected to the border and close in colour to one of the border's main
 * colours (up to three: a floor and a wall); the rest is the garment. When most of the border is not such a
 * colour (a patterned bedspread), an 8 % margin is left out as well; when the fill leaves almost nothing (a white
 * shirt on a white floor), the inside of that margin is used whole.
 */
export function backdropMask(pixels: ImageData): Uint8Array {
  const { data, width, height } = pixels
  const count = width * height
  const lab = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) lab.set(toLab(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!), i * 3)
  const border: number[] = []
  for (let x = 0; x < width; x += 1) border.push(x, (height - 1) * width + x)
  for (let y = 1; y < height - 1; y += 1) border.push(y * width, y * width + width - 1)
  const buckets = new Map<string, { count: number; l: number; a: number; b: number }>()
  for (const i of border) {
    const key = `${Math.round(lab[i * 3]! / 8)}:${Math.round(lab[i * 3 + 1]! / 8)}:${Math.round(lab[i * 3 + 2]! / 8)}`
    const bucket = buckets.get(key) ?? { count: 0, l: 0, a: 0, b: 0 }
    bucket.count += 1
    bucket.l += lab[i * 3]!
    bucket.a += lab[i * 3 + 1]!
    bucket.b += lab[i * 3 + 2]!
    buckets.set(key, bucket)
  }
  const references = [...buckets.values()]
    .sort((left, right) => right.count - left.count)
    .filter((bucket, index) => index === 0 || bucket.count >= border.length * 0.15)
    .slice(0, 3)
    .map((bucket) => [bucket.l / bucket.count, bucket.a / bucket.count, bucket.b / bucket.count] as const)
  const near = (i: number) => references.some(([l, a, b]) => (lab[i * 3]! - l) ** 2 + (lab[i * 3 + 1]! - a) ** 2 + (lab[i * 3 + 2]! - b) ** 2 <= BACKDROP_DELTA ** 2)

  const background = new Uint8Array(count)
  const stack = border.filter(near)
  for (const i of stack) background[i] = 1
  while (stack.length) {
    const i = stack.pop()!
    const x = i % width
    for (const next of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
      if (next >= 0 && next < count && !background[next] && near(next)) {
        background[next] = 1
        stack.push(next)
      }
    }
  }

  const plain = border.filter((i) => background[i]).length >= border.length * 0.6
  const marginX = plain ? 0 : Math.floor(width * 0.08)
  const marginY = plain ? 0 : Math.floor(height * 0.08)
  const inside = (i: number) => {
    const x = i % width
    const y = Math.floor(i / width)
    return x >= marginX && x < width - marginX && y >= marginY && y < height - marginY
  }
  const mask = new Uint8Array(count).map((_, i) => (inside(i) && !background[i] ? 1 : 0))
  if (mask.reduce((sum, value) => sum + value, 0) >= count * 0.03) return mask
  const margin = new Uint8Array(count)
  for (let y = Math.floor(height * 0.08); y < height - Math.floor(height * 0.08); y += 1) {
    for (let x = Math.floor(width * 0.08); x < width - Math.floor(width * 0.08); x += 1) margin[y * width + x] = 1
  }
  return margin
}

/**
 * The mask without its edge: pixels at most `radius` away (in a square) from a pixel outside it. Edge pixels blend
 * the garment with what is around it (the backdrop, a soft cut-out edge), so they do not say the garment's colour.
 * When that would leave under 40 % of the mask (a strap, a thin belt), the whole mask is kept.
 */
export function maskInterior(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  if (radius < 1) return mask
  // Distance to the nearest outside pixel along rows, then along columns (square neighbourhood).
  const across = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    let run = 0
    for (let x = 0; x < width; x += 1) {
      run = mask[y * width + x] ? run + 1 : 0
      across[y * width + x] = Math.min(run, radius + 1)
    }
    run = 0
    for (let x = width - 1; x >= 0; x -= 1) {
      run = mask[y * width + x] ? run + 1 : 0
      across[y * width + x] = Math.min(across[y * width + x]!, run)
    }
  }
  const interior = new Uint8Array(width * height)
  for (let x = 0; x < width; x += 1) {
    let run = 0
    const down = new Uint8Array(height)
    for (let y = 0; y < height; y += 1) {
      run = across[y * width + x]! > radius ? run + 1 : 0
      down[y] = Math.min(run, radius + 1)
    }
    run = 0
    for (let y = height - 1; y >= 0; y -= 1) {
      run = across[y * width + x]! > radius ? run + 1 : 0
      if (Math.min(down[y]!, run) > radius) interior[y * width + x] = 1
    }
  }
  const before = mask.reduce((sum, value) => sum + (value ? 1 : 0), 0)
  const after = interior.reduce((sum, value) => sum + value, 0)
  return after >= before * 0.4 ? interior : mask
}

/** Chromatic families (not the neutrals nor the browns and beiges) that make a garment «Multicolor» together. */
const QUIET_FAMILIES = new Set(['Negro', 'Blanco', 'Gris', 'Beige', 'Marrón'])
/** Each of at least MULTICOLOR_FAMILIES colours must cover this share, and all of them over half the garment. */
const MULTICOLOR_SHARE = 0.12
const MULTICOLOR_FAMILIES = 3

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]!
}

/**
 * Colours of the garment, most common first, each covering at least `minShare` of it (at most three): families are
 * counted, and each is named by the shade of the median of its pixels. A garment of three or more strong colours
 * is «Multicolor», followed by its main colour. A mask with too few pixels (under 3 % of the image) is ignored in
 * favour of the backdrop fill, where pixels near the centre weigh more.
 */
export function garmentColors(pixels: ImageData, mask?: Uint8Array, minShare = 0.15): ColorShare[] {
  const { data, width, height } = pixels
  if (!width || !height || data.length < width * height * 4) return []
  const masked = mask ? mask.reduce((sum, value) => sum + (value ? 1 : 0), 0) : 0
  const usable = mask && masked >= width * height * 0.03 ? mask : undefined
  const use = maskInterior(usable ?? backdropMask(pixels), width, height, Math.round(Math.min(width, height) / 48))
  const weights = new Map<string, number>()
  const members = new Map<string, number[][]>()
  let total = 0
  for (let i = 0; i < width * height; i += 1) {
    if (!use[i] || data[i * 4 + 3]! < 128) continue
    const [l, a, b] = toLab(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!)
    const family = familyOfLab(l, a, b)
    let weight = 1
    if (!usable) {
      const dx = (i % width + 0.5) / width - 0.5
      const dy = (Math.floor(i / width) + 0.5) / height - 0.5
      weight = Math.exp(-(dx * dx + dy * dy) / (2 * (CENTRE_SIGMA / 2) ** 2))
    }
    weights.set(family, (weights.get(family) ?? 0) + weight)
    total += weight
    if (NEUTRALS.has(family)) continue
    const channels = members.get(family) ?? [[], [], []]
    channels[0]!.push(l)
    channels[1]!.push(a)
    channels[2]!.push(b)
    members.set(family, channels)
  }
  if (!total) return []
  const shares = [...weights.entries()].map(([family, weight]) => ({ family, share: weight / total })).sort((a, b) => b.share - a.share)
  const shadeOf = (family: string) => {
    const channels = members.get(family)
    return channels ? nearestShade(median(channels[0]!), median(channels[1]!), median(channels[2]!), family).label : family
  }
  const named = shares.filter((entry) => entry.share >= minShare).slice(0, 3).map((entry) => ({ color: shadeOf(entry.family), share: entry.share }))
  const strong = shares.filter((entry) => !QUIET_FAMILIES.has(entry.family) && entry.share >= MULTICOLOR_SHARE)
  const strongShare = strong.reduce((sum, entry) => sum + entry.share, 0)
  if (strong.length >= MULTICOLOR_FAMILIES && strongShare > 0.5) return [{ color: 'Multicolor', share: strongShare }, ...named.slice(0, 1)]
  return named
}
