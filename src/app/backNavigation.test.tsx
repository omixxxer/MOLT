import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { pageFromHash, useBackLayer, usePageHistory } from './backNavigation'

const hashes = { home: '#inicio', wardrobe: '#armario', add: '#anadir' }
type Page = keyof typeof hashes

function Layer({ onClose }: { onClose: () => void }) {
  useBackLayer(true, onClose)
  return <button onClick={onClose}>Cerrar</button>
}

function Harness() {
  const [page, setPage] = useState<Page>(() => pageFromHash(hashes) ?? 'home')
  const [open, setOpen] = useState(false)
  usePageHistory({ page, hashes, onPage: setPage, passing: (value) => value === 'add' })
  return (
    <>
      <p>página {page}</p>
      {(Object.keys(hashes) as Page[]).map((value) => <button key={value} onClick={() => { setOpen(false); setPage(value) }}>{value}</button>)}
      <button onClick={() => setOpen(true)}>Abrir</button>
      {open && <Layer onClose={() => setOpen(false)} />}
    </>
  )
}

async function back() {
  await act(async () => {
    window.history.back()
    await new Promise((resolve) => setTimeout(resolve, 120))
  })
}

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

describe('back navigation', () => {
  it('closes what is open, then returns to the page before', async () => {
    render(<Harness />)
    await click('wardrobe')
    await click('Abrir')
    await back()
    expect(screen.queryByText('Cerrar')).toBeNull()
    expect(screen.getByText('página wardrobe')).toBeTruthy()
    await back()
    expect(screen.getByText('página home')).toBeTruthy()
  })

  it('needs one Back only after something was closed with its button', async () => {
    render(<Harness />)
    await click('wardrobe')
    await click('Abrir')
    await click('Cerrar')
    await back()
    expect(screen.getByText('página home')).toBeTruthy()
  })

  it('does not return to a page of adding once finished', async () => {
    render(<Harness />)
    await click('wardrobe')
    await click('add')
    await click('wardrobe')
    await back()
    expect(screen.getByText('página home')).toBeTruthy()
  })

  it('goes back past a page left with something open', async () => {
    render(<Harness />)
    await click('wardrobe')
    await click('Abrir')
    await click('add')
    await back()
    expect(screen.getByText('página wardrobe')).toBeTruthy()
  })

  it('opens the page of the address again on reloading', async () => {
    const first = render(<Harness />)
    await click('wardrobe')
    expect(window.location.hash).toBe('#armario')
    first.unmount()
    render(<Harness />)
    expect(screen.getByText('página wardrobe')).toBeTruthy()
  })
})
