import { useState } from 'react'
import type { ClothingAnalysisSuggestion } from '../../ai/clothingAnalyzer'
import { confidenceLevel, confidenceText } from '../../ai/confidence'
import { LatticeLoader } from '../reactBits'
import AnalysisHelp from './AnalysisHelp'

type Alternative = ClothingAnalysisSuggestion['alternatives'][number]

interface AnalysisCardProps {
  analyzing: boolean
  photoCount: number
  suggestion: ClothingAnalysisSuggestion | undefined
  /** The label photo gave a brand, which takes precedence over one read on the garment. */
  labelHasBrand: boolean
  error: string
  disabled: boolean
  onAlternative: (alternative: Alternative) => void
  onAnalyze: () => void
}

/** What the model sees in the garment photos, in one glance, and the other things it could be. */
export default function AnalysisCard({ analyzing, photoCount, suggestion, labelHasBrand, error, disabled, onAlternative, onAnalyze }: AnalysisCardProps) {
  const level = suggestion && confidenceLevel(suggestion.confidenceByAttribute, suggestion.calibrated)
  const [helpOpen, setHelpOpen] = useState(false)
  return (
    <div className="analysis-card" role="status" {...(level === 'check' ? { 'data-check': '' } : {})}>
      {analyzing && <LatticeLoader label={`Analizando ${photoCount} ${photoCount === 1 ? 'foto' : 'fotos'}`} fontSize={12} cellSize={5} />}
      {!analyzing && suggestion && (
        <>
          <div className="analysis-headline">
            <p className="analysis-label">Molt cree que es</p>
            <p className="analysis-main">{suggestion.subcategory || suggestion.category}</p>
            <p className="analysis-meta">
              {suggestion.subcategory ? `${suggestion.category} · ` : ''}
              <span className="analysis-confidence">{confidenceText[level!]}</span>
            </p>
          </div>
          {suggestion.alternatives.length > 0 && (
            <div className="analysis-alternatives">
              {/* In the order the model finds them likely; no percentages: next to a clear guess they read 0–1 % and look
                  absurd, yet the right one is sometimes among them. */}
              <span>¿No es esto?</span>
              {suggestion.alternatives.map((candidate) => (
                <button
                  type="button"
                  key={`${candidate.category}-${candidate.subcategory}`}
                  aria-label={`${candidate.category}${candidate.subcategory ? ` · ${candidate.subcategory}` : ''}`}
                  onClick={() => onAlternative(candidate)}
                  disabled={disabled}
                >
                  {candidate.subcategory || candidate.category}
                </button>
              ))}
            </div>
          )}
          {suggestion.brand && !labelHasBrand && <p className="analysis-info">Marca leída en la prenda: {suggestion.brand.brand}</p>}
        </>
      )}
      {!analyzing && !suggestion && !error && <p className="analysis-progress">Pulsa «Analizar de nuevo» para obtener sugerencias.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="analysis-links">
        <button type="button" onClick={onAnalyze} disabled={!photoCount || analyzing || disabled}>{analyzing ? 'Analizando…' : 'Analizar de nuevo'}</button>
        <button type="button" className="analysis-help-link" onClick={() => setHelpOpen(true)}>¿Cómo lo sabe?</button>
      </div>
      {helpOpen && <AnalysisHelp onClose={() => setHelpOpen(false)} />}
    </div>
  )
}
