import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { brandOptions, canonicalBrand } from './garmentForm/brandOptions'
import {
  analyzeGarmentImage,
  labelSize,
  readGarmentLabels,
  type ClothingAnalysisSuggestion,
  type LabelReading
} from '../ai/clothingAnalyzer'
import { isLabelPhoto, SAME_GARMENT_SECONDS } from '../ai/batchGrouping'
import { captureTime } from '../ai/photoTime'
import { isModelUnreachable, MODEL_UNREACHABLE_MESSAGE } from '../ai/modelErrors'
import { colorSwatch } from '../ai/colors'
import { cutOutGarments, cutoutColors } from '../ai/cutout'
import { appCutoutOptions } from '../ai/cutoutOptions'
import type { SegmentationMap } from '../ai/segmentation'
import { subcategoryFromShape } from '../ai/garmentShape'
import { suggestUsage } from '../ai/usageRules'
import { createThumbnail, reducePhoto } from '../db/imageProcessing'
import { MAX_PHOTO_BYTES, MAX_PHOTO_MB } from '../db/photoLimits'
import { isStorageFull, STORAGE_FULL_MESSAGE } from '../db/storageHealth'
import { subcategoryOptions, taxonomy } from '../ml/taxonomy'
import {
  dressLevels,
  garmentCategories,
  roleByCategory,
  type DressLevel,
  type Garment,
  type GarmentCategory,
  type GarmentPhotos,
  type GarmentWithPhotos,
  type Season
} from '../types/domain'
import ColorPalette from './ColorPalette'
import AnalysisCard from './garmentForm/AnalysisCard'
import DuplicateNotice, { usePossibleDuplicates } from './garmentForm/DuplicateNotice'
import { analysisRecord } from './garmentForm/analysisRecord'
import { ChipsField, FormFold, FieldHeading, FormSection, SuggestedBadge, SuggestInput } from './garmentForm/fields'
import { createSuggestedGarmentName, isProposedName } from './garmentForm/garmentName'
import { imagesFromPaste } from './imageIntake'
import LabelPhotoSlot, { type LabelFinding } from './garmentForm/LabelPhotoSlot'
import PhotoCollection from './garmentForm/PhotoCollection'

const seasons: Season[] = ['Primavera', 'Verano', 'Otoño', 'Invierno']
const dressLevelHints: Record<DressLevel, string> = {
  Deportivo: 'Para hacer deporte',
  Diario: 'Día a día, sin código',
  Arreglado: 'Cena, oficina, una cita',
  Formal: 'Boda, evento, traje'
}
const maxPhotos = 4
// Both sides of a care label, or a second label: read together.
const maxLabelPhotos = 3
const colorOptions = taxonomy.attributes.colors.values.map((value) => value.label)
const patternOptions = taxonomy.attributes.pattern.values.map((value) => value.label)
// How dressed up a garment is goes in «Estilo» (dress levels); these are aesthetics.
const styleOptions = ['Minimalista', 'Clásico', 'Urbano', 'Bohemio', 'Romántico', 'Vintage', 'Rockero', 'Preppy']

// Fields the analysis can fill; each shows a «Sugerido» mark until the user edits it.
type SuggestedField = 'category' | 'subcategory' | 'colors' | 'pattern' | 'brand' | 'size' | 'composition' | UsageField
// Suggested from the garment type (usageRules) and kept up to date with it until the user changes them.
type UsageField = 'seasons' | 'dressLevels' | 'styles'
const usageFields: UsageField[] = ['seasons', 'dressLevels', 'styles']
type KeptField = 'type' | 'colors' | 'pattern'
const keptFieldOf: Partial<Record<SuggestedField, KeptField>> = { category: 'type', subcategory: 'type', colors: 'colors', pattern: 'pattern' }

/** A part of the form to open at. */
export type FormSectionId = 'garment' | 'label' | 'usage'

interface GarmentFormProps {
  garment?: Garment
  /** The stored images of the garment being edited, read by the detail panel. */
  stored?: GarmentPhotos & { thumbnail?: Blob }
  /** Editing: the section to open and bring into view («Completar datos»). */
  startAt?: FormSectionId
  onSave: (garment: GarmentWithPhotos) => Promise<void>
  onCancel: () => void
  submitLabel?: string
  /** Adding a new garment: takes the chosen photos (and label) to «Varias prendas» when they seem several garments. */
  onSwitchToBatch?: (files: File[]) => void
  /** Photos shared to Molt from another app (src/sw.ts), added as the form opens, as from the internet. */
  sharedPhotos?: File[]
  /**
   * The wardrobe: its brands are offered while typing one, and, when adding, a garment that seems to be in it
   * already is pointed out («¿Ya la tienes?»).
   */
  wardrobe?: Garment[]
  /** Opens a garment of the wardrobe over the form, to compare it. */
  onOpenGarment?: (garment: Garment) => void
}

export default function GarmentForm({ garment, stored, startAt, onSave, onCancel, submitLabel, onSwitchToBatch, sharedPhotos, wardrobe, onOpenGarment }: GarmentFormProps) {
  const fieldId = useId()
  const knownBrands = useMemo(() => brandOptions(wardrobe), [wardrobe])

  useEffect(() => {
    if (startAt) document.getElementById(`${fieldId}-section-${startAt}`)?.scrollIntoView?.({ block: 'start' })
  }, [fieldId, startAt])
  const [name, setName] = useState(garment?.name ?? '')
  const [category, setCategory] = useState<GarmentCategory>(garment?.category ?? 'Parte superior')
  const [subcategory, setSubcategory] = useState(garment?.subcategory ?? '')
  const [colors, setColors] = useState<string[]>(garment?.colors ?? [])
  const [pattern, setPattern] = useState(garment?.pattern ?? '')
  const [brand, setBrand] = useState(garment?.brand ?? '')
  const [size, setSize] = useState(garment?.size ?? '')
  const [composition, setComposition] = useState(garment?.composition ?? '')
  const [price, setPrice] = useState(garment?.price === undefined ? '' : String(garment.price).replace('.', ','))
  const [notes, setNotes] = useState(garment?.notes ?? '')
  const [selectedSeasons, setSelectedSeasons] = useState<Season[]>(garment?.seasons ?? [])
  const [styles, setStyles] = useState<string[]>(garment?.styles ?? [])
  const [levels, setLevels] = useState<DressLevel[]>(garment?.dressLevels ?? [])
  // Photos from a shop or the internet (pasted, dragged from a web page, shared): ticked on its own when they come that
  // way, and never used to train the model (datasetExport.ts). The user can change it.
  // Photos pasted, dragged from a page or shared to Molt are a shop's: kept out of the training export, unasked.
  const [webPhoto, setWebPhoto] = useState(Boolean(garment?.webPhoto))
  const [nameManuallyEdited, setNameManuallyEdited] = useState(Boolean(garment?.name))
  const [photos, setPhotos] = useState<Blob[]>(() => stored ? [stored.image, ...(stored.additionalImages ?? [])] : [])
  const [imageChanged, setImageChanged] = useState(false)
  // The main photo without its background, shown and saved unless the user prefers the original.
  const [cutout, setCutout] = useState<Blob | undefined>(stored?.cutout)
  const [cuttingOut, setCuttingOut] = useState(false)
  /** The current main photo's cut-out has finished, whatever its result (for the crop hint). */
  const [cutoutTried, setCutoutTried] = useState(false)
  const [useCutout, setUseCutout] = useState(true)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [analysisError, setAnalysisError] = useState('')
  const [analysisSuggestion, setAnalysisSuggestion] = useState<ClothingAnalysisSuggestion>()
  const [suggested, setSuggested] = useState<Set<SuggestedField>>(() => new Set())
  // The care label has its own photo, read only for text, so it never weighs on the garment photos' results.
  const [labelPhotos, setLabelPhotos] = useState<Blob[]>(() => stored?.labelImage ? [stored.labelImage, ...(stored.additionalLabelImages ?? [])] : [])
  const [labelReading, setLabelReading] = useState<LabelReading>()
  const [readingLabel, setReadingLabel] = useState(false)
  const [labelError, setLabelError] = useState('')
  // Label photos chosen among the garment photos, moved to the label's own place (they can be put back).
  const [movedLabels, setMovedLabels] = useState<Blob[]>([])
  // Garments of the wardrobe the user said are not this one.
  const [notDuplicates, setNotDuplicates] = useState<ReadonlySet<string>>(() => new Set())
  const analysisRequestId = useRef(0)
  const labelRequestId = useRef(0)
  // Analyses finish later; they must see what the user typed meanwhile, not the values when they started.
  const typed = useRef({ brand, size, composition, suggested, category, subcategory, labelPhotos })
  typed.current = { brand, size, composition, suggested, category, subcategory, labelPhotos }
  // A saved garment keeps the use the user gave it; a new one follows the suggestion until the user changes it.
  const usageTouched = useRef(new Set<UsageField>(garment ? usageFields : []))
  // What the user chose (or a saved garment holds) is not replaced when photos are added, edited or removed: only
  // «Analizar de nuevo» does that. Category and subcategory go together, so they never contradict each other.
  const keptByUser = useRef(new Set<KeptField>(garment
    ? ['type', ...(garment.colors.length ? ['colors' as const] : []), ...(garment.pattern ? ['pattern' as const] : [])]
    : []))

  // Several photos taken minutes apart are, most likely, several garments (as «Varias prendas» groups them: photos
  // of one garment are taken within SAME_GARMENT_SECONDS). Only a suggestion: the user decides. Without capture
  // times (screenshots, downloaded photos) nothing is said.
  const [severalGarments, setSeveralGarments] = useState(false)
  useEffect(() => {
    const files = photos.filter((photo): photo is File => photo instanceof File)
    if (garment || !onSwitchToBatch || photos.length < 2 || files.length !== photos.length) {
      setSeveralGarments(false)
      return
    }
    let current = true
    void Promise.all(files.map((file) => captureTime(file))).then((times) => {
      if (!current) return
      const known = times.filter((time): time is number => time !== undefined).sort((a, b) => a - b)
      setSeveralGarments(known.some((time, index) => index > 0 && time - known[index - 1]! > SAME_GARMENT_SECONDS * 1000))
    })
    return () => { current = false }
  }, [photos, garment, onSwitchToBatch])

  useEffect(() => {
    if (!analysisSuggestion || nameManuallyEdited) return
    setName(createSuggestedGarmentName(subcategory, colors, brand))
  }, [analysisSuggestion, brand, colors, nameManuallyEdited, subcategory])

  // Which size a label gives depends on the garment (a number for shoes, a letter for tops): choose it again when
  // the category changes, unless the user has typed a size.
  const sizeFromLabel = labelSize(labelReading, category)
  useEffect(() => {
    if (!sizeFromLabel) return
    const { size: current, suggested: marks } = typed.current
    if (current.trim() && !marks.has('size')) return
    setSize(sizeFromLabel.value)
    mark(['size'])
  }, [sizeFromLabel?.value]) // eslint-disable-line react-hooks/exhaustive-deps

  const usage = suggestUsage({ category, subcategory, sleeve: analysisSuggestion?.sleeve?.value, composition })
  const usageKey = JSON.stringify(usage)
  const hasType = Boolean(analysisSuggestion || subcategory.trim())
  useEffect(() => {
    if (!hasType) return
    const untouched = usageFields.filter((field) => !usageTouched.current.has(field))
    if (untouched.includes('seasons')) setSelectedSeasons(usage.seasons)
    if (untouched.includes('dressLevels')) setLevels(usage.dressLevels)
    if (untouched.includes('styles')) setStyles(usage.styles)
    // No style is suggested for most types: then the field is left empty and unmarked.
    mark(untouched.filter((field) => field !== 'styles' || usage.styles.length))
    if (untouched.includes('styles') && !usage.styles.length) edited('styles')
  }, [usageKey, hasType]) // eslint-disable-line react-hooks/exhaustive-deps

  function touchUsage(field: UsageField) {
    usageTouched.current.add(field)
    edited(field)
  }

  function mark(fields: SuggestedField[]) {
    setSuggested((current) => fields.every((field) => current.has(field)) ? current : new Set([...current, ...fields]))
  }

  function edited(field: SuggestedField) {
    const kept = keptFieldOf[field]
    if (kept) keptByUser.current.add(kept)
    setSuggested((current) => {
      if (!current.has(field)) return current
      const next = new Set(current)
      next.delete(field)
      return next
    })
  }

  // Ctrl+V anywhere in the form adds a copied image (a shop's photo, say); pasting text into a field works as always.
  const takeImages = useRef(selectImages)
  takeImages.current = selectImages
  const busy = useRef(saving)
  busy.current = saving
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = imagesFromPaste(event.clipboardData)
      if (!files.length || busy.current) return
      event.preventDefault()
      takeImages.current(files, true)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [])
  // Photos shared from another app open the form with them, once (StrictMode runs effects twice in development).
  const tookShared = useRef<File[] | undefined>(undefined)
  useEffect(() => {
    if (!sharedPhotos?.length || tookShared.current === sharedPhotos) return
    tookShared.current = sharedPhotos
    takeImages.current(sharedPhotos, true)
  }, [sharedPhotos])

  function selectImages(files: FileList | File[] | null, web = false) {
    setFormError('')
    if (web && files?.length) setWebPhoto(true)
    const selectedFiles = Array.from(files ?? [])
    if (!selectedFiles.length) return
    // One unusable photo does not lose the others chosen with it.
    const validFiles = selectedFiles.filter((file) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size > 0 && file.size <= MAX_PHOTO_BYTES)
    const rejected = selectedFiles.length - validFiles.length
    if (rejected) {
      setFormError(`${rejected === 1 ? '1 archivo no se ha añadido' : `${rejected} archivos no se han añadido`}: solo fotos JPG, PNG o WebP de ${MAX_PHOTO_MB} MB o menos.`)
    }
    if (!validFiles.length) return
    if (photos.length + validFiles.length > maxPhotos) {
      setFormError(`Puedes guardar hasta ${maxPhotos} fotos por prenda. Quita alguna antes de añadir más.`)
      return
    }
    const nextPhotos = [...photos, ...validFiles]
    if (!photos.length) setUseCutout(true)
    setPhotos(nextPhotos)
    setImageChanged(true)
    setAnalysisSuggestion(undefined)
    setAnalysisError('')
    setMovedLabels([])
    void analyzeImage(nextPhotos, new Set(validFiles))
  }

  /** Puts the label photos moved by the analysis back among the garment photos, and leaves them there. */
  function keepMovedLabelAsPhoto() {
    if (!movedLabels.length) return
    const moved = movedLabels
    setMovedLabels([])
    changeLabelPhotos(labelPhotos.filter((photo) => !moved.includes(photo)))
    updatePhotos([...photos, ...moved].slice(0, maxPhotos))
  }

  function updatePhotos(nextPhotos: Blob[]) {
    // «Ver con fondo» was chosen for that photo; another main photo starts without background, as any new one.
    if (nextPhotos[0] !== photos[0]) setUseCutout(true)
    setCutout(undefined)
    setPhotos(nextPhotos)
    setImageChanged(true)
    setAnalysisSuggestion(undefined)
    setAnalysisError('')
    void analyzeImage(nextPhotos)
  }

  /**
   * `fresh`: the photos just chosen. Those that read like a label (as in «Varias prendas»: its composition, or label
   * words with more text or a size) are moved to the label's place while it has room, and read there; the rest are
   * analysed again without them.
   */
  async function analyzeImage(imagesToAnalyze: Blob[] = photos, fresh?: Set<Blob>) {
    // A cut-out still running belongs to the photos being replaced: it will never report back (its request is no
    // longer current), so its «Quitando el fondo» would stay on if this analysis fails or finds no garment.
    setCuttingOut(false)
    setCutoutTried(false)
    if (!imagesToAnalyze.length) {
      analysisRequestId.current += 1
      setAnalyzing(false)
      return
    }
    const requestId = ++analysisRequestId.current
    setAnalyzing(true)
    setAnalysisError('')
    try {
      const suggestion = await analyzeGarmentImage(imagesToAnalyze)
      if (requestId !== analysisRequestId.current) return
      const labels = fresh
        ? imagesToAnalyze.filter((image, index) => fresh.has(image) && isLabelPhoto(suggestion.textByPhoto?.[index] ?? []))
          .slice(0, maxLabelPhotos - typed.current.labelPhotos.length)
        : []
      if (labels.length) {
        const rest = imagesToAnalyze.filter((image) => !labels.includes(image))
        setCutout(undefined)
        setPhotos(rest)
        changeLabelPhotos([...typed.current.labelPhotos, ...labels])
        setMovedLabels(labels)
        void analyzeImage(rest)
        return
      }
      const kept = keptByUser.current
      const filled: SuggestedField[] = []
      setAnalysisSuggestion(suggestion)
      void cutOutMainPhoto(imagesToAnalyze[0]!, suggestion.segmentations[0], kept.has('type') ? typed.current.category : suggestion.category, requestId)
      if (!kept.has('type')) {
        setCategory(suggestion.category)
        setSubcategory(suggestion.subcategory)
        filled.push('category', 'subcategory')
      }
      if (!kept.has('colors')) {
        setColors(suggestion.colors)
        filled.push('colors')
      }
      if (suggestion.pattern && !kept.has('pattern')) {
        setPattern(suggestion.pattern.label)
        filled.push('pattern')
      }
      // A brand typed by the user is never replaced by one read from the photo.
      if (suggestion.brand && !typed.current.brand.trim()) {
        setBrand(suggestion.brand.brand)
        filled.push('brand')
      }
      // Marks from the label photo (size, composition) stay; those of a previous analysis of these photos go.
      setSuggested((current) => new Set([
        ...[...current].filter((field) => ['brand', 'size', 'composition', ...usageFields].includes(field)),
        ...filled
      ]))
    } catch (error) {
      console.error('No se pudo analizar la imagen de la prenda:', error)
      if (requestId === analysisRequestId.current) {
        setAnalysisError(isModelUnreachable(error)
          ? `${MODEL_UNREACHABLE_MESSAGE} La foto no se ha enviado a ningún sitio; mientras, puedes rellenar los campos a mano.`
          : 'No se pudo cargar o ejecutar el modelo. Comprueba la conexión si es la primera vez y el espacio y la memoria del dispositivo. La foto no se ha enviado a ningún sitio y no se ha generado ninguna predicción.')
      }
    } finally {
      if (requestId === analysisRequestId.current) setAnalyzing(false)
    }
  }

  /** Cuts the main photo out in the background; a newer analysis (other photos) makes this result obsolete. */
  async function cutOutMainPhoto(photo: Blob, map: SegmentationMap | undefined, suggestedCategory: GarmentCategory, requestId: number) {
    if (!map) return
    setCuttingOut(true)
    try {
      const [main] = await cutOutGarments(photo, map, 'single', appCutoutOptions(suggestedCategory))
      if (requestId !== analysisRequestId.current) return
      setCutout(main?.image)
      // Denim shorts the classifier called «Vaqueros»: the cut-out's shape says they are short (garmentShape.ts).
      const shorts = main && typed.current.suggested.has('subcategory') ? subcategoryFromShape(typed.current.category, typed.current.subcategory, main.width, main.height) : undefined
      if (shorts) setSubcategory(shorts)
      // The cut-out's own pixels give the colours more exactly than the coarse map; only if the user kept them.
      if (main && typed.current.suggested.has('colors')) {
        const measured = await cutoutColors(main.image)
        if (measured.length && requestId === analysisRequestId.current && typed.current.suggested.has('colors')) {
          setColors(measured.map((entry) => entry.color))
        }
      }
    } catch (error) {
      console.warn('No se pudo quitar el fondo de la foto:', error)
    } finally {
      if (requestId === analysisRequestId.current) {
        setCuttingOut(false)
        setCutoutTried(true)
      }
    }
  }

  /** Label photos added from the gallery or the camera, after those there are, up to maxLabelPhotos. */
  function selectLabelPhotos(files: File[]) {
    setLabelError('')
    if (!files.length) return
    const valid = files.filter((file) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size > 0 && file.size <= MAX_PHOTO_BYTES)
    const room = maxLabelPhotos - labelPhotos.length
    if (!valid.length || room <= 0) {
      setLabelError(valid.length ? `Caben ${maxLabelPhotos} fotos de la etiqueta. Quita alguna para añadir otra.` : `Las fotos de la etiqueta deben ser JPG, PNG o WebP de ${MAX_PHOTO_MB} MB o menos.`)
      return
    }
    setMovedLabels([])
    changeLabelPhotos([...labelPhotos, ...valid.slice(0, room)])
    // After changeLabelPhotos, which clears the message.
    if (valid.length < files.length) setLabelError(`Solo se añaden fotos JPG, PNG o WebP de ${MAX_PHOTO_MB} MB o menos.`)
    else if (valid.length > room) setLabelError(`Caben ${maxLabelPhotos} fotos de la etiqueta: se han añadido las primeras.`)
  }

  /** A label photo turned or cropped: it replaces that photo, and the label is read again. */
  function editLabelPhoto(index: number, edited: Blob) {
    setMovedLabels([])
    changeLabelPhotos(labelPhotos.map((photo, photoIndex) => photoIndex === index ? edited : photo))
  }

  function removeLabelPhoto(index: number) {
    setMovedLabels([])
    changeLabelPhotos(labelPhotos.filter((_, photoIndex) => photoIndex !== index))
  }

  /** The label photos change: what all of them read together is the label (none left: nothing is read). */
  function changeLabelPhotos(next: Blob[]) {
    setLabelPhotos(next)
    setLabelError('')
    if (next.length) {
      void readLabel(next)
      return
    }
    labelRequestId.current += 1
    setLabelReading(undefined)
    setReadingLabel(false)
  }

  async function readLabel(images: Blob[]) {
    const requestId = ++labelRequestId.current
    setReadingLabel(true)
    setLabelReading(undefined)
    try {
      const reading = await readGarmentLabels(images)
      if (requestId !== labelRequestId.current) return
      setLabelReading(reading)
      // A new label photo is the latest word on what it shows: what it reads replaces brand, size and composition,
      // even if typed. Fields it does not read are left as they are. Later category changes choose the size again
      // (effect above).
      const filled: SuggestedField[] = []
      if (reading.brand) {
        setBrand(reading.brand.brand)
        filled.push('brand')
      }
      const readSize = labelSize(reading, typed.current.category)
      if (readSize) {
        setSize(readSize.value)
        filled.push('size')
      }
      if (reading.composition) {
        setComposition(reading.composition.value)
        filled.push('composition')
      }
      mark(filled)
      if (!reading.brand && !reading.composition && !reading.lines.length) {
        setLabelError('No se ha podido leer texto en la etiqueta. Prueba con una foto más cercana, recta y con buena luz.')
      }
    } catch (error) {
      console.error('No se pudo leer la etiqueta:', error)
      if (requestId === labelRequestId.current) {
        setLabelError(isModelUnreachable(error)
          ? `${MODEL_UNREACHABLE_MESSAGE} Mientras, puedes rellenar los campos a mano.`
          : 'No se pudo leer la etiqueta en este dispositivo. Puedes rellenar los campos a mano.')
      }
    } finally {
      if (requestId === labelRequestId.current) setReadingLabel(false)
    }
  }

  function toggleLevel(level: DressLevel) {
    touchUsage('dressLevels')
    // Kept in scale order, whatever order they were ticked in.
    setLevels((current) => dressLevels.filter((value) => value === level ? !current.includes(value) : current.includes(value)))
  }

  function toggleSeason(season: Season) {
    touchUsage('seasons')
    setSelectedSeasons((current) => current.includes(season)
      ? current.filter((value) => value !== season)
      : [...current, season])
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    if (!photos.length) {
      setFormError('Añade una fotografía para guardar la prenda.')
      return
    }

    setSaving(true)
    try {
      // Stored photos are reduced (≤ 2048 px); photos already saved are not processed again.
      const [image, ...additionalImages] = (imageChanged ? await Promise.all(photos.map(reducePhoto)) : photos) as [Blob, ...Blob[]]
      const storedLabels = [stored?.labelImage, ...(stored?.additionalLabelImages ?? [])]
      const [labelImage, ...additionalLabelImages] = await Promise.all(labelPhotos.map((photo) => storedLabels.includes(photo) ? photo : reducePhoto(photo)))
      // The gallery shows the cut-out when there is one; its thumbnail and size come from it.
      const savedCutout = useCutout ? cutout : undefined
      const processedImage = imageChanged || savedCutout !== stored?.cutout || !garment || !stored?.thumbnail || !garment.width || !garment.height
        ? await createThumbnail(savedCutout ?? image, { transparent: Boolean(savedCutout) })
        : {
            thumbnail: stored.thumbnail,
            width: garment.width,
            height: garment.height
          }
      const timestamp = Date.now()
      // A known brand typed another way («zara») is saved as offered, so the same brand is counted once.
      const savedBrand = canonicalBrand(brand, knownBrands)
      const analysis = analysisRecord({
        suggestion: analysisSuggestion,
        labelReading,
        labelSize: sizeFromLabel,
        imageChanged,
        garment,
        values: { category, subcategory, colors, pattern, brand: savedBrand, size, composition }
      })
      await onSave({
        id: garment?.id ?? crypto.randomUUID(),
        ...(garment?.code ? { code: garment.code } : {}),
        name: name.trim(),
        category,
        subcategory: subcategory.trim(),
        colors,
        pattern: pattern.trim() || undefined,
        brand: savedBrand || undefined,
        size: size.trim() || undefined,
        composition: composition.trim() || undefined,
        price: Number(price.replace(',', '.')) > 0 ? Number(price.replace(',', '.')) : undefined,
        notes: notes.trim() || undefined,
        seasons: selectedSeasons,
        styles,
        dressLevels: levels,
        role: roleByCategory[category],
        availability: garment?.availability,
        ...(webPhoto ? { webPhoto: true } : {}),
        image,
        ...(additionalImages.length ? { additionalImages } : {}),
        ...(labelImage ? { labelImage } : {}),
        ...(additionalLabelImages.length ? { additionalLabelImages } : {}),
        ...(savedCutout ? { cutout: savedCutout } : {}),
        thumbnail: processedImage.thumbnail,
        width: processedImage.width,
        height: processedImage.height,
        confirmedAttributes: ['category', 'colors', 'seasons', 'styles', 'dressLevels', ...(pattern.trim() ? ['pattern'] : [])],
        suggestedAttributes: analysisSuggestion
          ? ['category', 'subcategory', 'colors',
              ...(['pattern', 'brand', 'size', 'composition'] as const).filter((attribute) => suggested.has(attribute))]
          : imageChanged ? [] : garment?.suggestedAttributes ?? [],
        analysis,
        createdAt: garment?.createdAt ?? new Date(timestamp).toISOString(),
        updatedAt: new Date(timestamp).toISOString()
      })
    } catch (error) {
      setFormError(isStorageFull(error) ? STORAGE_FULL_MESSAGE : 'No se pudo guardar la prenda. Comprueba la imagen y el espacio disponible e inténtalo de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  const categoryId = taxonomy.categories.find((entry) => entry.label === category)?.id
  const typeOptions = subcategoryOptions(categoryId)
  // A pattern typed in an earlier version of the form stays selectable.
  const patterns = pattern && !patternOptions.includes(pattern) ? [...patternOptions, pattern] : patternOptions
  const brandRead = labelReading?.brand ?? analysisSuggestion?.brand
  const readFromLabel: LabelFinding[] = ([
    ['Marca', brandRead?.brand, brandRead?.text],
    ['Talla', sizeFromLabel && (sizeFromLabel.european ? `${sizeFromLabel.value} (≈ ${sizeFromLabel.european} EU)` : sizeFromLabel.value), sizeFromLabel?.text],
    ['Composición', labelReading?.composition?.value, labelReading?.composition?.text]
  ] as const).filter(([, value]) => value)

  const hasPhotos = photos.length > 0
  // Only when adding, once the photos have been analysed and cut out (or the user filled the type in by hand).
  // While the type is the model's suggestion, the others it found likely may be it too.
  const alternatives = suggested.has('subcategory') && analysisSuggestion
    ? analysisSuggestion.alternatives.filter((entry) => entry.subcategory).map(({ category: other, subcategory: type }) => ({ category: other, subcategory: type }))
    : undefined
  const duplicates = usePossibleDuplicates(
    { category, subcategory, colors, pattern, brand, size, composition, alternatives },
    cutout,
    garment ? undefined : wardrobe,
    hasPhotos && !analyzing && !cuttingOut,
    notDuplicates
  )
  const labelSummary = [brand, size, composition].filter(Boolean).join(' · ')
  const usageSummary = [selectedSeasons.length === seasons.length ? 'Todo el año' : selectedSeasons.join(', '), levels.join(', '), styles.join(', ')].filter(Boolean).join(' · ')

  return (
    <form className="garment-form" onSubmit={(event) => void submit(event)}>
      <div className="garment-form-layout" {...(hasPhotos ? {} : { 'data-empty': '' })}>
        <aside className="garment-form-media">
          <PhotoCollection
            photos={photos}
            max={maxPhotos}
            disabled={saving}
            onAdd={selectImages}
            onIntakeError={setFormError}
            onChange={updatePhotos}
            cutout={useCutout ? cutout : undefined}
            cuttingOut={cuttingOut}
            canToggleCutout={Boolean(cutout)}
            onToggleCutout={() => setUseCutout((current) => !current)}
            cutoutTried={cutoutTried}
          />
          {severalGarments && onSwitchToBatch && (
            <p className="moved-label" role="status">
              <span>¿Son varias prendas? Estas fotos se hicieron con minutos de diferencia.</span>
              <button
                type="button"
                disabled={saving}
                onClick={() => onSwitchToBatch([...photos, ...labelPhotos].filter((photo): photo is File => photo instanceof File))}
              >
                Pasar a Varias prendas
              </button>
            </p>
          )}
          {movedLabels.length > 0 && movedLabels.every((photo) => labelPhotos.includes(photo)) && (
            <p className="moved-label" role="status">
              <span>
                {hasPhotos
                  ? movedLabels.length > 1
                    ? 'Algunas de las fotos son de la etiqueta: las hemos pasado a su apartado y se leen de ahí.'
                    : 'Una de las fotos es la etiqueta: la hemos pasado a su apartado y se lee de ahí.'
                  : 'Esta foto es la etiqueta: la hemos pasado a su apartado. Añade una foto de la prenda.'}
              </span>
              <button type="button" onClick={keepMovedLabelAsPhoto} disabled={saving}>Deshacer</button>
            </p>
          )}
        </aside>

        {hasPhotos && (
          <div className="garment-form-fields">
            <AnalysisCard
              analyzing={analyzing}
              photoCount={photos.length}
              suggestion={analysisSuggestion}
              labelHasBrand={Boolean(labelReading?.brand)}
              error={analysisError}
              disabled={saving}
              onAlternative={(candidate) => {
                setCategory(candidate.category)
                setSubcategory(candidate.subcategory)
                setName(candidate.subcategory)
                edited('category')
                edited('subcategory')
              }}
              onAnalyze={() => {
                // Asked for on purpose: its suggestion replaces type, colours and pattern, whoever chose them, and the
                // name follows it unless the user wrote one of their own.
                keptByUser.current.clear()
                if (isProposedName(name, taxonomy.subcategories.map((entry) => entry.label))) setNameManuallyEdited(false)
                void analyzeImage()
              }}
            />

            <DuplicateNotice
              matches={duplicates}
              disabled={saving}
              onOpen={onOpenGarment}
              onDismiss={() => setNotDuplicates((current) => new Set([...current, ...duplicates.map((entry) => entry.garment.id)]))}
              onSame={onCancel}
            />

            <FormSection id={`${fieldId}-section-garment`} title="La prenda">
              <div className="form-field full form-field-title">
                <FieldHeading htmlFor={`${fieldId}-name`} label="Nombre" hint={nameManuallyEdited ? undefined : 'Se propone solo; cámbialo si quieres'} />
                <input id={`${fieldId}-name`} value={name} onChange={(event) => { setName(event.target.value); setNameManuallyEdited(true) }} placeholder="p. ej. Camiseta azul · Marca" maxLength={80} />
              </div>
              <div className="form-field">
                <FieldHeading htmlFor={`${fieldId}-category`} label="Categoría" suggested={suggested.has('category')} />
                <select id={`${fieldId}-category`} value={category} onChange={(event) => { setCategory(event.target.value as GarmentCategory); edited('category') }}>
                  {garmentCategories.map((value) => <option key={value}>{value}</option>)}
                </select>
              </div>
              <div className="form-field">
                <FieldHeading htmlFor={`${fieldId}-subcategory`} label="Subcategoría" suggested={suggested.has('subcategory')} />
                <SuggestInput id={`${fieldId}-subcategory`} value={subcategory} onChange={(value) => { setSubcategory(value); edited('subcategory') }} options={typeOptions} placeholder="p. ej. Camiseta" maxLength={50} />
              </div>
              <ChipsField label="Colores" values={colors} onChange={(values) => { setColors(values); edited('colors') }} options={colorOptions} placeholder="Elige abajo o escribe uno" suggested={suggested.has('colors')} swatch={colorSwatch} />
              <div className="form-field full">
                <ColorPalette values={colors} onChange={(values) => { setColors(values); edited('colors') }} disabled={saving} />
              </div>
              <div className="form-field full">
                <FieldHeading htmlFor={`${fieldId}-pattern`} label="Estampado" suggested={suggested.has('pattern')} />
                <select id={`${fieldId}-pattern`} value={pattern} onChange={(event) => { setPattern(event.target.value); edited('pattern') }}>
                  <option value="">Sin especificar</option>
                  {patterns.map((value) => <option key={value}>{value}</option>)}
                </select>
              </div>
            </FormSection>

            <div>
              <FormFold id={`${fieldId}-section-label`} title="Etiqueta" summary={labelSummary || 'Marca, talla y composición'} defaultOpen>
                <LabelPhotoSlot
                  photos={labelPhotos}
                  max={maxLabelPhotos}
                  reading={readingLabel}
                  read={Boolean(labelReading)}
                  findings={readFromLabel}
                  lines={labelReading?.lines.filter((line) => line.score >= 0.5).map((line) => line.text)}
                  error={labelError}
                  disabled={saving}
                  onSelect={selectLabelPhotos}
                  onRead={() => void readLabel(labelPhotos)}
                  onEdit={editLabelPhoto}
                  onRemove={removeLabelPhoto}
                />
                <div className="form-field">
                  <FieldHeading htmlFor={`${fieldId}-brand`} label="Marca" suggested={suggested.has('brand')} />
                  <input
                    id={`${fieldId}-brand`}
                    value={brand}
                    list={`${fieldId}-brands`}
                    autoComplete="off"
                    onChange={(event) => { setBrand(event.target.value); edited('brand') }}
                    onBlur={() => { const known = canonicalBrand(brand, knownBrands); if (known !== brand) setBrand(known) }}
                    maxLength={50}
                  />
                  <datalist id={`${fieldId}-brands`}>{knownBrands.map((option) => <option key={option} value={option} />)}</datalist>
                </div>
                <div className="form-field">
                  <FieldHeading htmlFor={`${fieldId}-size`} label="Talla" suggested={suggested.has('size')} />
                  <input id={`${fieldId}-size`} value={size} onChange={(event) => { setSize(event.target.value); edited('size') }} placeholder="p. ej. M, 42, 38 US" maxLength={30} />
                </div>
                <div className="form-field full">
                  <FieldHeading htmlFor={`${fieldId}-composition`} label="Composición" suggested={suggested.has('composition')} />
                  <input id={`${fieldId}-composition`} value={composition} onChange={(event) => { setComposition(event.target.value); edited('composition') }} placeholder="p. ej. 95 % algodón, 5 % elastano" maxLength={120} />
                </div>
                <div className="form-field">
                  <FieldHeading htmlFor={`${fieldId}-price`} label="Precio (€, opcional)" />
                  <input id={`${fieldId}-price`} inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value.replace(/[^\d.,]/g, ''))} placeholder="Para ver el coste por puesta" maxLength={9} />
                </div>
              </FormFold>

              <FormFold id={`${fieldId}-section-usage`} title="Uso" summary={usageSummary || 'Temporadas, estilo y estética'} defaultOpen={startAt === 'usage'}>
                <fieldset className="form-field full choice-field">
                  <legend>Temporadas{suggested.has('seasons') && <SuggestedBadge />}</legend>
                  <div className="choice-row">{seasons.map((season) => <label key={season} className={`choice-chip ${selectedSeasons.includes(season) ? 'selected' : ''}`}><input type="checkbox" checked={selectedSeasons.includes(season)} onChange={() => toggleSeason(season)} />{season}</label>)}</div>
                </fieldset>
                <fieldset className="form-field full choice-field">
                  <legend>Estilo{suggested.has('dressLevels') && <SuggestedBadge />}<small>Marca todos los que encajen</small></legend>
                  <div className="choice-row">{dressLevels.map((level) => <label key={level} className={`choice-chip ${levels.includes(level) ? 'selected' : ''}`} title={dressLevelHints[level]}><input type="checkbox" checked={levels.includes(level)} onChange={() => toggleLevel(level)} />{level}</label>)}</div>
                </fieldset>
                <ChipsField label="Estética" values={styles} onChange={(values) => { setStyles(values); touchUsage('styles') }} options={styleOptions} placeholder="Opcional, p. ej. Minimalista" suggested={suggested.has('styles')} />
              </FormFold>

              <FormFold title="Notas" summary={notes ? notes.slice(0, 60) : 'Opcional'}>
                <div className="form-field full">
                  <label className="visually-hidden" htmlFor={`${fieldId}-notes`}>Notas</label>
                  <textarea id={`${fieldId}-notes`} value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} maxLength={500} placeholder="Dónde la compraste, cómo lavarla…" />
                </div>
              </FormFold>
            </div>
          </div>
        )}
      </div>
      {formError && <p className="form-error" role="alert">{formError}</p>}
      {hasPhotos && (
        <footer className="form-footer">
          <span className="form-footer-name">{name.trim() || subcategory || category}</span>
          <button className="button button-outline" type="button" onClick={onCancel} disabled={saving}>Cancelar</button>
          <button className="button button-dark" type="submit" disabled={saving}>{saving ? 'Guardando…' : submitLabel ?? (garment ? 'Guardar cambios' : 'Guardar prenda')}</button>
        </footer>
      )}
    </form>
  )
}
