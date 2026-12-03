import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

class FakeWorker extends EventTarget {
  state = 'installing'
  postMessage = vi.fn()
}

async function setup({ controller = true, waiting = false } = {}) {
  vi.resetModules()
  const registration = Object.assign(new EventTarget(), {
    waiting: waiting ? new FakeWorker() : null as FakeWorker | null,
    installing: null as FakeWorker | null,
    update: vi.fn().mockRejectedValue(new TypeError('offline'))
  })
  const container = Object.assign(new EventTarget(), {
    controller: controller ? {} : null,
    register: vi.fn().mockResolvedValue(registration)
  })
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container })
  const updates = await import('./appUpdate')
  const { default: UpdateNotice } = await import('./components/UpdateNotice')
  await updates.registerApp()
  render(<UpdateNotice />)
  const install = () => act(() => {
    const worker = new FakeWorker()
    registration.installing = worker
    registration.dispatchEvent(new Event('updatefound'))
    worker.state = 'installed'
    registration.waiting = worker
    worker.dispatchEvent(new Event('statechange'))
  })
  return { registration, container, updates, install }
}

describe('new versions of the app', () => {
  beforeEach(() => { vi.restoreAllMocks() })

  it('offers one that is already waiting, and loads it only when asked', async () => {
    const { registration } = await setup({ waiting: true })
    expect(registration.waiting!.postMessage).not.toHaveBeenCalled()
    act(() => screen.getByRole('button', { name: 'Actualizar' }).click())
    expect(registration.waiting!.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  })

  it('says nothing the first time the app is installed', async () => {
    const { container, install } = await setup({ controller: false })
    install()
    act(() => { container.dispatchEvent(new Event('controllerchange')) })
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('looks for one on coming back to the foreground, at most once a minute, and stands a failure', async () => {
    const { registration, install } = await setup()
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now')
    const comeBack = () => document.dispatchEvent(new Event('visibilitychange'))
    clock.mockReturnValue(now + 30_000)
    comeBack()
    expect(registration.update).not.toHaveBeenCalled()
    clock.mockReturnValue(now + 120_000)
    comeBack()
    comeBack()
    expect(registration.update).toHaveBeenCalledTimes(1)
    install()
    expect(screen.getByRole('status')).toHaveTextContent('versión nueva')
  })

  it('waits while there is work that reloading would lose', async () => {
    const { updates, install } = await setup()
    act(() => updates.setUnsavedWork(true))
    install()
    expect(screen.queryByRole('status')).toBeNull()
    act(() => updates.setUnsavedWork(false))
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('tells the other windows instead of reloading them', async () => {
    const { container } = await setup()
    act(() => { container.dispatchEvent(new Event('controllerchange')) })
    expect(screen.getByRole('status')).toBeInTheDocument()
  })
})
