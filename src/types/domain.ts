import type { DailyWeather, Place } from '../weather/openMeteo'

export const garmentCategories = [
  'Parte superior',
  'Parte inferior',
  'Vestido / mono',
  'Abrigo',
  'Calzado',
  'Accesorio',
  'Joyería'
] as const

export type GarmentCategory = (typeof garmentCategories)[number]
/** How dressed up a garment is; a garment lists every level it suits (a white shirt: Diario, Arreglado, Formal). */
export const dressLevels = ['Deportivo', 'Diario', 'Arreglado', 'Formal'] as const
export type DressLevel = (typeof dressLevels)[number]
/** Single formality saved before database version 6, converted to dress levels by the upgrade. */
export type LegacyFormality = 'Casual' | 'Smart casual' | 'Formal'
export type GarmentRole = 'Top' | 'Bottom' | 'Una pieza' | 'Capa' | 'Calzado' | 'Accesorio' | 'Joya'
/** The part a garment plays in an outfit, from its category. */
export const roleByCategory: Record<GarmentCategory, GarmentRole> = {
  'Parte superior': 'Top',
  'Parte inferior': 'Bottom',
  'Vestido / mono': 'Una pieza',
  Abrigo: 'Capa',
  Calzado: 'Calzado',
  Accesorio: 'Accesorio',
  'Joyería': 'Joya'
}
export type Season = 'Primavera' | 'Verano' | 'Otoño' | 'Invierno'
export type GarmentAvailability = 'available' | 'laundry' | 'unavailable'
export type OutfitFeedbackType = 'like' | 'dislike' | 'saved' | 'worn' | 'included' | 'excluded'

export interface GarmentAnalysis {
  modelId: string
  modelVersion: string
  /** Scores calibrated by temperature scaling; missing in garments analysed before calibration. */
  calibrated?: boolean
  analyzedAt: string
  suggestions: {
    category: GarmentCategory
    subcategory: string
    colors: string[]
    pattern?: string
    sleeve?: string
    fit?: string
    brand?: string
    size?: string
    composition?: string
    alternatives?: Array<{
      category: GarmentCategory
      subcategory: string
      score: number
    }>
  }
  confidenceByAttribute: Partial<Record<'category' | 'subcategory' | 'colors' | 'pattern' | 'brand', number>>
  // wargon-vit and clip-zero-shot only appear in garments analysed by earlier versions of the app.
  sourcesByAttribute: Partial<Record<'category' | 'subcategory' | 'colors' | 'pattern' | 'brand' | 'size' | 'composition', 'molt-dinov2' | 'vesta-dinov2' | 'paddle-ocr' | 'wargon-vit' | 'clip-zero-shot' | 'local-pixels'>>
  unknownAttributes: string[]
  correctedAttributes: string[]
}

/** A garment's data without its photos, which live in their own stores and are read only when shown. */
export interface Garment {
  id: string
  /** Short readable code given when the garment is created (e.g. SUD-002); never changes. */
  code?: string
  name: string
  category: GarmentCategory
  subcategory: string
  colors: string[]
  pattern?: string
  brand?: string
  size?: string
  /** Free text, e.g. "95 % algodón, 5 % elastano". */
  composition?: string
  /** What it cost, in euros; for the cost per wearing. */
  price?: number
  notes?: string
  seasons: Season[]
  styles: string[]
  /** «Estilo» in the interface; empty when unknown. */
  dressLevels: DressLevel[]
  role: GarmentRole
  availability?: GarmentAvailability
  /** Its photos come from a shop or the internet (pasted, dragged from a web page or shared): never used to train. */
  webPhoto?: boolean
  /** Whether a cut-out of the main photo is stored (the thumbnail then has a transparent background). */
  hasCutout?: boolean
  /** Size of the thumbnail, so the gallery can lay out before the image loads. */
  width: number
  height: number
  confirmedAttributes: string[]
  suggestedAttributes: string[]
  analysis?: GarmentAnalysis
  createdAt: string
  updatedAt: string
}

/** The original photos of a garment (reduced when saved), read only by the detail, the form and the exports. */
export interface GarmentPhotos {
  image: Blob
  additionalImages?: Blob[]
  /** Close-up of the care label, only read for brand, size and composition; not a garment photo. */
  labelImage?: Blob
  /** More photos of the label (its other side, a second label): read together with the first. */
  additionalLabelImages?: Blob[]
  /** The main photo cut out on a transparent background (segmentation + SlimSAM); the thumbnail is made from it. */
  cutout?: Blob
}

/** A garment with every image, as the forms save it and the backup carries it. */
export type GarmentWithPhotos = Garment & GarmentPhotos & { thumbnail: Blob }

export interface Outfit {
  id: string
  garmentIds: string[]
  occasion: string
  kind?: 'generated' | 'manual'
  name?: string
  weather?: { temperatureCelsius?: number; conditions?: string[] }
  score: number
  createdAt: string
  favorite: boolean
  rating?: number
  wornAt?: string
  /** The user's folders it is in («Mis outfits»): one outfit may be in several, or none. */
  folderIds?: string[]
}

/** A folder of the user's own in «Mis outfits» («Trabajo», «Bodas»…). Deleting it leaves its outfits. */
export interface OutfitFolder {
  id: string
  name: string
  createdAt: string
}

/**
 * An outfit planned for a coming day («Me lo pongo» on a future date). It is not a wearing: nothing counts until it is
 * confirmed on its day, and a plan for a day already gone is forgotten. Its garments are copied, so it outlives the
 * outfit being deleted.
 */
export interface PlannedOutfit {
  id: string
  /** Local day, YYYY-MM-DD. */
  day: string
  outfitId: string
  garmentIds: string[]
  createdAt: string
}

export interface UserPreferences {
  id: 'current'
  preferredColors: string[]
  preferredStyles: string[]
  preferredDressLevel?: DressLevel
  feedbackWeights: Record<string, number>
  updatedAt: string
}

export interface OutfitFeedback {
  id: string
  type: OutfitFeedbackType
  garmentIds: string[]
  outfitId?: string
  createdAt: string
}

export interface TrendPack {
  id: string
  version: string
  publishedAt: string
  source: string
  categories: Array<{
    name: string
    rules: Array<{ attribute: string; value: string; weight: number }>
  }>
}

export type PackingStyle = 'light' | 'balanced' | 'roomy'

export interface TripDay {
  date: string
  weather: DailyWeather
  occasion: string
  garmentIds: string[]
  /** Chosen or changed by the user: replanning leaves it alone. */
  edited?: boolean
}

/** Something for the suitcase that is not in the wardrobe. */
export interface TripExtra {
  id: string
  label: string
  packed: boolean
}

/**
 * A real photo of the destination (Wikimedia Commons, through Wikipedia), looked for when the trip is opened. Only the credits and
 * where the image is are kept with the trip (and in backups); the image itself is in the browser's cache.
 */
export interface TripCover {
  imageUrl: string
  /** The file's page on Wikimedia Commons, linked from the credit. */
  pageUrl: string
  title: string
  author: string
  license: string
  licenseUrl?: string
  fetchedAt: string
}

export interface Trip {
  id: string
  place: Place
  cover?: TripCover
  /** When Wikipedia was last asked and had no photo of the place (so it is not asked every time). */
  coverCheckedAt?: string
  startDate: string
  endDate: string
  kind: string
  style: PackingStyle
  days: TripDay[]
  packedIds: string[]
  extras: TripExtra[]
  /** Garments added to the suitcase by hand, worn no day of the plan («por si acaso»). */
  extraGarmentIds?: string[]
  /** Free notes about the trip (tickets, reservations, what not to forget). */
  notes?: string
  fetchedAt?: string
  createdAt: string
  updatedAt: string
}
