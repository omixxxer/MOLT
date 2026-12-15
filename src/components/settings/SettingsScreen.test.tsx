import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import EraseSettings from './EraseSettings'
import { styleSummary } from './SettingsScreen'
import { emptyPreferences } from '../outfits/outfitData'

describe('EraseSettings', () => {
  it('erases only once BORRAR is typed and the question is answered', async () => {
    const onErase = vi.fn(async () => undefined)
    const exportBackup = vi.fn()
    const user = userEvent.setup()
    render(<EraseSettings garments={12} exportBackup={exportBackup} onErase={onErase} />)

    await user.click(screen.getByRole('button', { name: 'Exportar copia antes' }))
    expect(exportBackup).toHaveBeenCalled()
    const erase = screen.getByRole('button', { name: 'Borrar todo el armario' })
    expect(erase).toBeDisabled()
    await user.type(screen.getByLabelText(/Escribe BORRAR/), 'borra')
    expect(erase).toBeDisabled()
    await user.type(screen.getByLabelText(/Escribe BORRAR/), 'r')
    await user.click(erase)
    expect(await screen.findByText(/tus 12 prendas/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onErase).not.toHaveBeenCalled()

    await user.click(erase)
    await user.click(await screen.findByRole('button', { name: 'Borrar todo' }))
    expect(onErase).toHaveBeenCalledTimes(1)
  })
})

describe('styleSummary', () => {
  it('says what was chosen, briefly', () => {
    expect(styleSummary(emptyPreferences)).toBe('Sin preferencias')
    expect(styleSummary({ ...emptyPreferences, preferredColors: ['Negro', 'Blanco', 'Gris'], preferredStyles: ['Clásico', 'Básico', 'Urbano'], preferredDressLevel: 'Diario' }))
      .toBe('3 colores · Clásico, Básico… · Diario')
  })
})