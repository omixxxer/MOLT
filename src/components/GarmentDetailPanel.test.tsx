import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Garment } from '../types/domain'
import GarmentDetailPanel from './GarmentDetailPanel'

const formProps = vi.hoisted(() => vi.fn())
vi.mock('./GarmentForm', () => ({ default: (props: { startAt?: string }) => { formProps(props.startAt); return null } }))
vi.mock('./useGarmentImages', () => ({ useGarmentWithPhotos: () => ({ photos: { image: new Blob(['x']) }, failed: false }) }))
vi.mock('./GarmentPhoto', () => ({ default: () => null }))

const garment = {
  id: 'g', name: 'Camisa', category: 'Parte superior', colors: ['Azul'], pattern: 'Liso', seasons: [], dressLevels: [], styles: [],
  createdAt: '2026-12-01T10:00:00.000Z'
} as unknown as Garment

function show(changes: Partial<Garment> = {}) {
  render(<GarmentDetailPanel garment={{ ...garment, ...changes }} onClose={() => {}} onSave={async () => {}} onDelete={async () => {}} />)
}

describe('GarmentDetailPanel', () => {
  it('lists no empty fields, and opens the form at the first missing one', async () => {
    show()
    expect(screen.queryByText('Sin especificar')).not.toBeInTheDocument()
    expect(screen.queryByText('Talla')).not.toBeInTheDocument()
    expect(screen.getByText('Falta: marca, talla, temporadas, estilo.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Completar datos' }))
    expect(formProps).toHaveBeenLastCalledWith('label')
  })

  it('asks for no size of an accessory, and for nothing when all is filled in', () => {
    show({ category: 'Accesorio', brand: 'Marca', seasons: ['Verano'], dressLevels: ['Diario'] })
    expect(screen.queryByRole('button', { name: 'Completar datos' })).not.toBeInTheDocument()
  })
})
