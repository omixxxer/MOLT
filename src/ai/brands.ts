import type { TextLine } from './textReader'

/**
 * Brands searched for in the text read from a photo. `aliases` are other spellings found on garments; `whole`
 * marks names that are also common words or very short, which only count when they are the whole line;
 * wholeAliases are such spellings of a brand whose own name is safe ("Tommy" alone on a neck label).
 */
interface Brand {
  name: string
  aliases?: string[]
  wholeAliases?: string[]
  whole?: boolean
}

export const BRANDS: Brand[] = [
  { name: 'Nike', aliases: ['Nike Air', 'Just do it'] },
  { name: 'Jordan', aliases: ['Air Jordan'], whole: true },
  { name: 'Adidas', aliases: ['Adidas Originals'] },
  { name: 'Puma' },
  { name: 'Reebok' },
  { name: 'New Balance' },
  { name: 'Converse', aliases: ['All Star', 'Chuck Taylor'] },
  { name: 'Vans', aliases: ['Off the wall'] },
  { name: 'Asics' },
  { name: 'Fila' },
  { name: 'Skechers' },
  { name: 'Under Armour' },
  { name: 'Salomon' },
  { name: 'Hoka', aliases: ['Hoka One One'] },
  { name: 'Saucony' },
  { name: 'Mizuno' },
  { name: 'Brooks', whole: true },
  { name: 'Fear of God', aliases: ['Fear of God Essentials'] },
  { name: 'On Running', aliases: ['On Cloud'] },
  { name: 'Diadora' },
  { name: 'Kappa' },
  { name: 'Le Coq Sportif' },
  { name: 'Ellesse' },
  { name: 'Umbro' },
  { name: 'Joma' },
  { name: 'Kelme' },
  { name: 'Hummel' },
  { name: 'Lotto', whole: true },
  { name: 'Champion' },
  { name: 'Lacoste' },
  { name: 'Tommy Hilfiger', aliases: ['Tommy Jeans', 'Hilfiger'], wholeAliases: ['Tommy'] },
  { name: 'Calvin Klein', aliases: ['CK Jeans'] },
  { name: "Levi's", aliases: ['Levis', 'Levi Strauss'] },
  { name: 'Wrangler' },
  { name: 'Lee', whole: true },
  { name: 'Diesel', whole: true },
  { name: 'Guess', whole: true },
  { name: 'Ralph Lauren', aliases: ['Polo Ralph Lauren'] },
  { name: 'Hugo Boss', aliases: ['Hugo'] },
  { name: 'Boss', whole: true },
  { name: 'Armani', aliases: ['Emporio Armani', 'Armani Exchange', 'Giorgio Armani'] },
  { name: 'Michael Kors' },
  { name: 'Carhartt', aliases: ['Carhartt WIP'] },
  { name: 'Dickies' },
  { name: 'The North Face', aliases: ['North Face'] },
  { name: 'Patagonia' },
  { name: 'Columbia' },
  { name: 'Quiksilver' },
  { name: 'Billabong' },
  { name: 'Superdry' },
  { name: 'Napapijri' },
  { name: 'Timberland' },
  { name: 'Dr. Martens', aliases: ['Dr Martens', 'Doc Martens', 'Air Wair', 'AirWair'] },
  { name: 'Birkenstock' },
  { name: 'Crocs' },
  { name: 'Clarks' },
  { name: 'UGG', whole: true },
  { name: 'Camper' },
  { name: 'Pikolinos' },
  { name: 'Superga' },
  { name: 'Victoria', whole: true },
  { name: 'Munich', whole: true },
  { name: 'Kickers' },
  { name: 'Havaianas' },
  { name: 'Veja' },
  { name: 'Zara' },
  { name: 'Mango', whole: true },
  { name: 'H&M', aliases: ['H & M', 'Hennes & Mauritz'] },
  { name: 'Pull&Bear', aliases: ['Pull & Bear', 'Pull and Bear'] },
  { name: 'Bershka' },
  { name: 'Stradivarius' },
  { name: 'Massimo Dutti' },
  { name: 'Oysho' },
  { name: 'Uniqlo' },
  { name: 'Primark' },
  { name: 'Springfield' },
  { name: 'Cortefiel' },
  { name: 'Desigual' },
  { name: 'El Ganso' },
  { name: 'Scalpers' },
  { name: 'Gap', whole: true },
  { name: 'Decathlon' },
  { name: 'Quechua' },
  { name: 'Kalenji' },
  { name: 'Domyos' },
  { name: 'Kiabi' },
  { name: 'C&A', whole: true },
  { name: 'Gucci' },
  { name: 'Prada' },
  { name: 'Versace' },
  { name: 'Burberry' },
  { name: 'Balenciaga' },
  { name: 'Moncler' },
  { name: 'Stone Island' },
  { name: 'Golden Goose' },
  // Inditex, Tendam and other Spanish chains and brands.
  { name: 'Lefties' },
  { name: 'Sfera', whole: true },
  { name: "Women'secret", aliases: ['Womensecret', 'Women secret'] },
  { name: 'Pedro del Hierro' },
  { name: 'Fifty', aliases: ['Fifty Outlet'], whole: true },
  { name: 'Hackett', aliases: ['Hackett London'] },
  { name: 'Bimba y Lola', aliases: ['Bimba & Lola'] },
  { name: 'Purificación García' },
  { name: 'Adolfo Domínguez' },
  { name: 'Tiffosi' },
  { name: 'Silbon' },
  { name: 'Ecoalf' },
  { name: 'Hoff', whole: true },
  { name: 'Ternua' },
  { name: 'Trangoworld', aliases: ['Trango World'] },
  { name: 'Panama Jack' },
  { name: 'Callaghan' },
  { name: 'Mustang', whole: true },
  { name: 'Lottusse' },
  { name: 'Castañer' },
  { name: 'Brownie', whole: true },
  // Fast fashion and high street.
  { name: 'Jack & Jones', aliases: ['Jack and Jones', 'Jack&Jones'] },
  { name: 'Only', whole: true },
  { name: 'Vero Moda' },
  { name: 'Selected Homme', aliases: ['Selected Femme'] },
  { name: 'Pepe Jeans', aliases: ['Pepe Jeans London'] },
  { name: 'Salsa Jeans', wholeAliases: ['Salsa'] },
  { name: 'G-Star Raw', aliases: ['G-Star', 'GStar Raw'] },
  { name: 'Dockers', aliases: ['Dockers Alpha Khaki'] },
  { name: 'Hollister', aliases: ['Hollister Co'] },
  { name: 'Abercrombie & Fitch', aliases: ['Abercrombie'] },
  { name: 'American Eagle' },
  { name: 'Gant', whole: true },
  { name: 'Fred Perry' },
  { name: 'Ben Sherman' },
  { name: 'Barbour' },
  { name: 'Benetton', aliases: ['United Colors of Benetton'] },
  { name: 'Sisley', whole: true },
  { name: 'Esprit', whole: true },
  { name: 'Scotch & Soda' },
  { name: 'Ted Baker' },
  { name: 'Paul Smith' },
  { name: 'Reserved', whole: true },
  { name: 'Sinsay' },
  { name: 'Shein' },
  { name: 'COS', whole: true },
  { name: 'Arket', whole: true },
  { name: 'Weekday', whole: true },
  { name: 'Monki', whole: true },
  { name: '& Other Stories', aliases: ['Other Stories'] },
  { name: 'Urban Outfitters' },
  { name: 'Asos', aliases: ['Asos Design'] },
  // Skate, surf and street.
  { name: 'Element', whole: true },
  { name: 'Volcom' },
  { name: 'DC Shoes' },
  { name: 'Rip Curl' },
  { name: "O'Neill", aliases: ['ONeill'] },
  { name: 'Hurley', whole: true },
  { name: 'Obey', whole: true },
  { name: 'Stüssy', aliases: ['Stussy'] },
  { name: 'Supreme', whole: true },
  { name: 'Thrasher' },
  { name: 'C.P. Company', aliases: ['CP Company', 'C P Company'] },
  // Outdoor and sport.
  { name: 'Helly Hansen' },
  { name: 'Jack Wolfskin' },
  { name: 'Mammut' },
  { name: "Arc'teryx", aliases: ['Arcteryx'] },
  { name: 'Fjällräven', aliases: ['Fjallraven'] },
  { name: 'Berghaus' },
  { name: 'Regatta', whole: true },
  { name: 'Merrell' },
  { name: 'Geox' },
  { name: 'Ecco', whole: true },
  { name: 'Kipsta' },
  { name: 'Tribord' },
  { name: 'Forclaz' },
  // Premium and luxury.
  { name: 'Kenzo' },
  { name: 'Moschino' },
  { name: 'Dolce & Gabbana', aliases: ['D&G', 'Dolce&Gabbana'] },
  { name: 'Valentino' },
  { name: 'Givenchy' },
  { name: 'Off-White', aliases: ['Off White'] },
  { name: 'Fendi' },
  { name: 'Dior', aliases: ['Christian Dior'], whole: true },
  { name: 'Chanel' },
  { name: 'Saint Laurent', aliases: ['Yves Saint Laurent'] },
  { name: 'Loewe' },
  { name: 'Max Mara', aliases: ['MaxMara'] },
  { name: "Marc O'Polo", aliases: ['Marc OPolo'] },
  { name: 'Tom Tailor' },
  { name: 's.Oliver', aliases: ['s Oliver'] }
]

export interface BrandMatch {
  brand: string
  score: number
  text: string
}

export function normalizeText(text: string): string {
  return text
    .toLocaleUpperCase('es')
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/['’`.]/g, '')
    .replace(/[^A-Z0-9&]+/g, ' ')
    .trim()
}

function editDistance(left: string, right: string): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row]
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        previous[column]! + 1,
        current[column - 1]! + 1,
        previous[column - 1]! + (left[row - 1] === right[column - 1] ? 0 : 1)
      )
    }
    previous = current
  }
  return previous[right.length]!
}

const candidates = BRANDS.flatMap((brand) => [
  ...[brand.name, ...(brand.aliases ?? [])].map((alias) => ({ brand: brand.name, alias: normalizeText(alias), whole: brand.whole ?? false })),
  ...(brand.wholeAliases ?? []).map((alias) => ({ brand: brand.name, alias: normalizeText(alias), whole: true }))
])

/** How well one line of text names one alias: 1 exact, less for spaced-out letters or a single misread letter. */
function aliasScore(line: string, alias: string, whole: boolean): number {
  if (line === alias) return 1
  if (whole) return 0
  if (` ${line} `.includes(` ${alias} `)) return 1
  const compactLine = line.replaceAll(' ', '')
  const compactAlias = alias.replaceAll(' ', '')
  // Logos often space their letters (N I K E) or the detector splits them.
  if (compactAlias.length >= 4 && compactLine === compactAlias) return 0.95
  if (compactAlias.length >= 5 && compactLine.includes(compactAlias)) return 0.9
  if (compactAlias.length >= 5) {
    const words = line.split(' ')
    if (words.some((word) => Math.abs(word.length - compactAlias.length) <= 1 && editDistance(word, compactAlias) <= 1)) return 0.8
  }
  return 0
}

/** The most likely brand in the text of one or more photos, or undefined below `minimum`. */
export function findBrand(lines: TextLine[], minimum = 0.6): BrandMatch | undefined {
  let best: BrandMatch | undefined
  for (const line of lines) {
    const text = normalizeText(line.text)
    if (!text) continue
    for (const candidate of candidates) {
      const score = aliasScore(text, candidate.alias, candidate.whole) * line.score
      if (score >= minimum && score > (best?.score ?? 0)) best = { brand: candidate.brand, score, text: line.text }
    }
  }
  return best
}
