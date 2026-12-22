import { configure, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderAt } from '../test/render'
import { serverThat } from '../test/serverAnswers'
import { SLOW } from '../test/slow'

/**
 * THE TASKS OF „DOGAĐAJI” ARE ADDED TO THE HEADER ONLY WHEN ALL THREE ANSWERS ARE HERE (the plan of 20.12.2026, „Stanja
 * ekrana”: „brojevi uz prikaze i u navigaciji se ne pišu dok nisu poznati”; review of PR 945, S2). The events and the queue
 * arriving without the races must add nothing: a comment counted alone, or a report that finds no race to stand under,
 * makes a number short of the work.
 */

configure({ asyncUtilTimeout: SLOW / 2 })

const DAY = '2026-10-15'

async function headerCount(): Promise<number> {
  const link = await screen.findByRole('link', { name: /^Administracija, \d+ na čekanju$/ })

  return Number(/(\d+) na čekanju$/.exec(link.getAttribute('aria-label') ?? '')?.[1])
}

describe('the tasks of the events in the header', () => {
  it(
    'are not counted while the races are on their way, and are counted once they arrive',
    async () => {
      let release: () => void = () => undefined
      const held = new Promise<void>((resolve) => {
        release = resolve
      })
      let asked = false
      const disc = globalThis.fetch
      const server = serverThat((path) => {
        if (path !== '/api/races') {
          return null
        }

        asked = true

        /* Held, and answered off the disc once the case lets it go. */
        return held.then(() => disc('/api/races'))
      })

      try {
        renderAt('/sr/administracija/verifikacija/trkacki-profil', 'superadmin', '000002', undefined, DAY)

        await waitFor(() => expect(asked, 'the races were never asked for, so nothing is measured').toBe(true))
        const before = await headerCount()

        /* Everything else has arrived by now; a moment more so that a count made without the races would show. */
        await new Promise((resolve) => setTimeout(resolve, 200))
        expect(await headerCount()).toBe(before)

        release()

        await waitFor(async () => {
          expect(await headerCount()).toBeGreaterThan(before)
        })
      } finally {
        server.stop()
      }
    },
    SLOW,
  )
})
