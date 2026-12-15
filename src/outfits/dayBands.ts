import { useEffect, useMemo, useState } from 'react'
import { localDay } from '../stats/wardrobeStats'

/**
 * The day Molt dresses for, by the hour. In the morning only today, for whoever is about to leave home; from midday,
 * today with «Hoy / Mañana» to look ahead; from 22:00, only tomorrow, as whoever looks at night is getting the next
 * day's clothes ready (not earlier: someone going out to dinner late still dresses for today). Inicio and Outfits
 * follow the same hours.
 */
export const MIDDAY_HOUR = 13
export const EVENING_HOUR = 22

export type DayOffset = 0 | 1

/** Whether the day can be chosen at this hour, and the day it is otherwise (0 today, 1 tomorrow). */
export function dayBand(now: Date): { choosable: boolean; offset: DayOffset } {
  const hour = now.getHours()
  return { choosable: hour >= MIDDAY_HOUR && hour < EVENING_HOUR, offset: hour >= EVENING_HOUR ? 1 : 0 }
}

/** The local day `offset` days after `now`, at midday (so a change of hour never moves it to another day). */
export function dayAfter(now: Date, offset: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12)
}

/** The time, kept current while the page stays open (a phone wakes it the next morning); to the hour is enough. */
export function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const hour = (date: Date) => `${localDay(date)} ${date.getHours()}`
    const tick = () => setNow((current) => {
      const next = new Date()
      return hour(next) === hour(current) ? current : next
    })
    const timer = window.setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}

/**
 * The day to dress for now, with «Hoy / Mañana» between midday and the evening: the choice lasts until the day
 * changes. `target` is that day at midday and `targetDay` its local day.
 */
export function useDressDay() {
  const now = useNow()
  const [chosen, setChosen] = useState<{ on: string; offset: DayOffset }>()
  const today = localDay(now)
  const band = dayBand(now)
  const offset: DayOffset = band.choosable && chosen?.on === today ? chosen.offset : band.offset
  const target = useMemo(() => dayAfter(now, offset), [now, offset])
  return {
    now,
    today,
    choosable: band.choosable,
    offset,
    tomorrow: offset === 1,
    target,
    targetDay: localDay(target),
    choose: (next: DayOffset) => setChosen({ on: today, offset: next })
  }
}
