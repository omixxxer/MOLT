import { describe, expect, it } from 'vitest'
import { colorFamily, colorName, colorSwatch, garmentColors } from './colors'

function image(width: number, height: number, colorAt: (x: number, y: number) => [number, number, number]): ImageData {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = colorAt(x, y)
      data.set([r, g, b, 255], (y * width + x) * 4)
    }
  }
  return { data, width, height } as ImageData
}

describe('garment colours', () => {
  it('names colours the old rules could not', () => {
    expect(colorName(240, 160, 190)).toBe('Rosa')
    expect(colorName(30, 40, 85)).toBe('Azul marino')
    expect(colorName(235, 205, 55)).toBe('Amarillo')
    expect(colorName(210, 35, 30)).toBe('Rojo')
    expect(colorName(20, 20, 22)).toBe('Negro')
  })

  it('measures only the garment pixels when there is a mask', () => {
    // A navy garment with white stripes (a third of it) on a red wall: the wall must not count.
    const photo = image(30, 30, (x, y) => (x < 6 || x >= 24 ? [190, 30, 40] : y % 3 === 0 ? [245, 245, 240] : [30, 40, 80]))
    const mask = new Uint8Array(30 * 30).map((_, i) => (i % 30 >= 6 && i % 30 < 24 ? 1 : 0))
    const colors = garmentColors(photo, mask)
    expect(colors.map((entry) => entry.color)).toEqual(['Azul marino', 'Blanco'])
    expect(colors[0]!.share).toBeCloseTo(2 / 3, 1)
  })

  it('names colourless pixels by their lightness, as the eye does in a dim photo', () => {
    // A white shirt in dim light (L ≈ 76), a mid grey, a near black and a faded blue that is still blue.
    expect(colorName(188, 186, 184)).toBe('Blanco')
    expect(colorName(120, 121, 123)).toBe('Gris')
    expect(colorName(45, 45, 48)).toBe('Negro')
    expect(colorName(110, 125, 150)).toBe('Azul')
  })

  it('leaves out the edge of the mask, where the backdrop blends in', () => {
    // A navy square whose outer ring (1 px, as wide as the trim at this size) is blended with the white wall: it must not add «Azul» or «Gris».
    const photo = image(48, 48, (x, y) => {
      const ring = Math.min(x - 8, y - 8, 39 - x, 39 - y)
      return ring < 0 ? [250, 250, 250] : ring < 1 ? [140, 145, 170] : [30, 40, 80]
    })
    const mask = new Uint8Array(48 * 48).map((_, i) => (i % 48 >= 8 && i % 48 < 40 && i / 48 >= 8 && i / 48 < 40 ? 1 : 0))
    expect(garmentColors(photo, mask, 0.05).map((entry) => entry.color)).toEqual(['Azul marino'])
  })

  it('keeps a thin mask whole instead of trimming it away', () => {
    const photo = image(48, 48, (x) => (x >= 20 && x < 24 ? [190, 32, 40] : [250, 250, 250]))
    const mask = new Uint8Array(48 * 48).map((_, i) => (i % 48 >= 20 && i % 48 < 24 ? 1 : 0))
    expect(garmentColors(photo, mask).map((entry) => entry.color)).toEqual(['Rojo'])
  })

  it('falls back to the border heuristic without a usable mask', () => {
    const photo = image(40, 40, (x, y) => (x > 10 && x < 30 && y > 10 && y < 30 ? [236, 152, 180] : [250, 250, 250]))
    expect(garmentColors(photo).map((entry) => entry.color)).toEqual(['Rosa'])
    expect(garmentColors(photo, new Uint8Array(40 * 40)).map((entry) => entry.color)).toEqual(['Rosa'])
  })

  it('names the shades a wardrobe has: burgundy, camel, khaki, turquoise, light blue, lilac, mustard', () => {
    expect(colorName(100, 28, 40)).toBe('Burdeos')
    expect(colorName(192, 140, 86)).toBe('Camel')
    expect(colorName(104, 108, 62)).toBe('Caqui')
    expect(colorName(40, 168, 172)).toBe('Turquesa')
    expect(colorName(160, 192, 224)).toBe('Azul claro')
    expect(colorName(182, 152, 206)).toBe('Lila')
    expect(colorName(196, 148, 36)).toBe('Mostaza')
    expect(colorFamily('Burdeos')).toBe('Rojo')
    expect(colorFamily('Azul marino')).toBe('Azul')
    expect(colorFamily('Gris claro')).toBe('Gris')
    expect(colorFamily('Dorado')).toBe('Dorado')
    for (const label of ['Burdeos', 'Camel', 'Caqui', 'Turquesa', 'Azul claro', 'Lila', 'Mostaza']) expect(colorSwatch(label)).toMatch(/^rgb/)
  })

  it('does not split a garment in shadow into two shades of its colour', () => {
    // A red sweater whose folds are in shadow (a third of it, near burgundy): one colour, «Rojo».
    const red = image(30, 30, (_, y) => (y % 3 === 0 ? [120, 26, 34] : [192, 34, 42]))
    const mask = new Uint8Array(30 * 30).fill(1)
    expect(garmentColors(red, mask).map((entry) => entry.color)).toEqual(['Rojo'])
    // A burgundy one with its light side: one colour, «Burdeos».
    const burgundy = image(30, 30, (_, y) => (y % 3 === 0 ? [140, 32, 44] : [92, 26, 36]))
    expect(garmentColors(burgundy, mask).map((entry) => entry.color)).toEqual(['Burdeos'])
  })

  it('calls a garment of three or more strong colours «Multicolor», with its main colour', () => {
    const stripes: Array<[number, number, number]> = [[190, 32, 40], [190, 32, 40], [238, 208, 60], [52, 102, 190], [64, 128, 72]]
    const photo = image(30, 30, (x) => stripes[Math.floor(x / 6)]!)
    const mask = new Uint8Array(30 * 30).fill(1)
    expect(garmentColors(photo, mask).map((entry) => entry.color)).toEqual(['Multicolor', 'Rojo'])
    // Two colours on white are not multicoloured.
    const twoTone = image(30, 30, (x) => (x < 10 ? [190, 32, 40] : x < 20 ? [244, 244, 240] : [52, 102, 190]))
    expect(garmentColors(twoTone, mask).map((entry) => entry.color)).not.toContain('Multicolor')
  })

  it('without a mask, takes as backdrop only what touches the border', () => {
    // A white T-shirt with a pink print on a white floor: the white inside the shirt's grey outline is the garment.
    const photo = image(40, 40, (x, y) => {
      const inShirt = x > 8 && x < 32 && y > 8 && y < 32
      const outline = inShirt && (x === 9 || x === 31 || y === 9 || y === 31)
      if (outline) return [120, 120, 120]
      if (inShirt && x > 15 && x < 25 && y > 15 && y < 25) return [236, 152, 180]
      return [250, 250, 250]
    })
    expect(garmentColors(photo).map((entry) => entry.color)).toEqual(['Blanco', 'Rosa'])
  })

  it('without a mask, leaves out a backdrop of two colours (a floor and a wall)', () => {
    const photo = image(40, 40, (x, y) => {
      if (x > 12 && x < 28 && y > 12 && y < 28) return [104, 108, 62]
      return y < 20 ? [244, 244, 240] : [150, 110, 70]
    })
    expect(garmentColors(photo).map((entry) => entry.color)).toEqual(['Caqui'])
  })
})
