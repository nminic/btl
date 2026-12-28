import { screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mapOf, runsOf, SQUARES, type Ran } from '../../../test/aMap'
import { aMapScreen } from '../../../test/mapScreen'
import { renderAt } from '../../../test/render'
import { serverThat } from '../../../test/serverAnswers'
import { SLOW } from '../../../test/slow'

/* The coasts that come when the page is gone. In a file of its own, because they are kept for the whole visit once they
   have come, and the failure has to be the first. */

vi.setConfig({ testTimeout: SLOW })

const RAN: Ran[] = [['2025-03-05', 'nis']]
let drawing: ReturnType<typeof aMapScreen>

beforeEach(() => {
  drawing = aMapScreen()
})

afterEach(() => {
  drawing.takeDown()
})

it.each([500, 200])('are neither drawn nor missed, answered %i', async (status) => {
  let come: (answer: Response) => void = () => {}
  const { asked, stop } = serverThat((path) =>
    path.endsWith('/map')
      ? Response.json(mapOf(RAN))
      : path.endsWith('/000002/results')
        ? Response.json(runsOf(RAN))
        : path.includes('outlines')
          ? new Promise<Response>((done) => {
              come = done
            })
          : null,
  )

  try {
    const { unmount } = renderAt('/sr/takmicar/000002')

    await screen.findByRole('region', { name: 'Mapa trka' })
    drawing.comeNear(false)
    expect(asked.filter((one) => one.path.includes('outlines')), 'the coasts were asked for from far').toHaveLength(0)
    drawing.comeNear()
    expect(asked.filter((one) => one.path.includes('outlines'))).toHaveLength(1)
    unmount()
    drawing.strokes.length = 0
    come(status === 200 ? Response.json(SQUARES) : new Response('', { status }))
    await new Promise((done) => setTimeout(done, 20))
    drawing.frames(20)

    expect(drawing.strokes).toEqual([])
  } finally {
    stop()
  }
})
