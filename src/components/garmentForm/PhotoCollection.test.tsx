import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PhotoCollection, { CROP_HINT_KEY } from './PhotoCollection'

const props = {
  max: 4,
  disabled: false,
  onAdd: vi.fn(),
  cuttingOut: false,
  canToggleCutout: false,
  onToggleCutout: vi.fn(),
  onIntakeError: vi.fn()
}

describe('PhotoCollection', () => {
  it('opens the editor for the photo in view and leaves the photos as they were on Cancelar or Escape', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<PhotoCollection {...props} photos={[new Blob(['main'], { type: 'image/jpeg' }), new Blob(['back'], { type: 'image/jpeg' })]} onChange={onChange} />)

    await user.click(screen.getByRole('button', { name: 'Editar foto 1: recortar o girar' }))
    expect(screen.getByRole('dialog', { name: 'Editar foto' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Mostrar foto 2' }))
    await user.click(screen.getByRole('button', { name: 'Editar foto 2: recortar o girar' }))
    expect(screen.getByRole('dialog', { name: 'Editar foto' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  describe('crop hint', () => {
    const main = new Blob(['main'], { type: 'image/jpeg' })
    afterEach(() => localStorage.removeItem(CROP_HINT_KEY))

    it('waits for the cut-out to finish', () => {
      const { rerender } = render(<PhotoCollection {...props} photos={[main]} onChange={vi.fn()} cuttingOut cutoutTried={false} />)
      expect(screen.queryByRole('button', { name: 'Recortar foto' })).not.toBeInTheDocument()
      rerender(<PhotoCollection {...props} photos={[main]} onChange={vi.fn()} cutoutTried />)
      expect(screen.getByText(/No he podido quitar el fondo/)).toBeInTheDocument()
    })

    it('opens the editor on the main photo from «Recortar foto»', async () => {
      const user = userEvent.setup()
      render(<PhotoCollection {...props} photos={[main, new Blob(['back'])]} onChange={vi.fn()} cutoutTried />)
      await user.click(screen.getByRole('button', { name: 'Mostrar foto 2' }))
      await user.click(screen.getByRole('button', { name: 'Recortar foto' }))
      expect(screen.getByRole('dialog', { name: 'Editar foto' })).toBeInTheDocument()
    })

    it('with a cut-out, offers the tip until «No volver a mostrar», remembered in this browser', async () => {
      const user = userEvent.setup()
      const cutout = new Blob(['cut'], { type: 'image/webp' })
      const { unmount } = render(<PhotoCollection {...props} photos={[main]} onChange={vi.fn()} cutout={cutout} canToggleCutout cutoutTried />)
      expect(screen.getByText(/Quedan restos del fondo/)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'No volver a mostrar' }))
      expect(screen.queryByText(/Quedan restos del fondo/)).not.toBeInTheDocument()
      unmount()
      render(<PhotoCollection {...props} photos={[main]} onChange={vi.fn()} cutout={cutout} canToggleCutout cutoutTried />)
      expect(screen.queryByText(/Quedan restos del fondo/)).not.toBeInTheDocument()
    })

    it('still says when the background could not be removed, even after «No volver a mostrar»', () => {
      localStorage.setItem(CROP_HINT_KEY, '1')
      render(<PhotoCollection {...props} photos={[main]} onChange={vi.fn()} cutoutTried />)
      expect(screen.getByText(/No he podido quitar el fondo/)).toBeInTheDocument()
    })

    it('says nothing while «Ver con fondo» is chosen', () => {
      render(<PhotoCollection {...props} photos={[main]} onChange={vi.fn()} canToggleCutout cutoutTried />)
      expect(screen.queryByRole('button', { name: 'Recortar foto' })).not.toBeInTheDocument()
    })
  })
})
