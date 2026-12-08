import { useEffect, useRef } from 'react'
import { Campfire } from '../lib/campfire'
import type { FireState } from '../lib/streak'

interface Props {
  state: FireState
  streak: number
  /** Bump this to play the flare-up (fresh sticks drop on, the fire catches). */
  flareKey?: number
  className?: string
}

/** The animated streak campfire, drawn on a canvas. */
export function CampfireView({ state, streak, flareKey = 0, className }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const fire = useRef<Campfire | null>(null)

  useEffect(() => {
    const f = new Campfire(ref.current!, { state, streak })
    fire.current = f
    return () => {
      f.destroy()
      fire.current = null
    }
    // created once; the effects below keep it in step with the props
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // the flare goes first, so it plays the drop of fresh sticks before the state catches up to "burning"
  useEffect(() => {
    if (flareKey) fire.current?.flare()
  }, [flareKey])
  useEffect(() => fire.current?.setState(state), [state])
  useEffect(() => fire.current?.setStreak(streak), [streak])

  return <div ref={ref} className={className} />
}
