import { act } from '@testing-library/react'

/** What changed on the screen has been drawn (two frames) and the hand has rested for more than the half second of its silence (`useTheQuiet`). */
export const atRest = (): Promise<void> =>
  act(async () => {
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    await new Promise<void>((done) => setTimeout(done, 540))
  })
