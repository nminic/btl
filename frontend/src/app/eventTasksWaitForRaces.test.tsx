import { configure, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { clearResourceCache } from '../data/client'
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

/** The number once it has stood still, so that no answer on its way is missed. */
async function settledCount(): Promise<number> {
  await headerCount()
  await new Promise((resolve) => setTimeout(resolve, 300))

  return headerCount()
}

const open = () => renderAt('/sr/administracija/takmicari?prikaz=akcija&vrsta=bio%2Cphoto', 'superadmin', '000002', undefined, DAY)

describe('the tasks of the events in the header', () => {
  it(
    'are not counted while the races are on their way',
    async () => {
      const first = open()
      const withEverything = await settledCount()

      first.unmount()
      clearResourceCache()

      let asked = false
      const server = serverThat((path) => {
        if (path !== '/api/races') {
          return null
        }

        asked = true

        /* Never answered: the case is about the time before the races are here. */
        return new Promise<Response>(() => undefined)
      })

      try {
        open()
        await waitFor(() => expect(asked, 'the races were never asked for, so nothing is measured').toBe(true))

        expect(await settledCount(), 'the tasks of the events were counted without the races').toBeLessThan(withEverything)
      } finally {
        server.stop()
      }
    },
    SLOW,
  )
})
