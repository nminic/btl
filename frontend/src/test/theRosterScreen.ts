import { screen } from '@testing-library/react'
import { clearResourceCache } from '../data/client'
import type { Roster, RosterRow } from '../data/types'
import { must } from './at'
import served from './mock/roster.json'
import { serverThat, type Asked } from './serverAnswers'
import type { setupUser } from './user'

/** WHAT A CASE OF THE SCREEN „TAKMIČARI” NEEDS: the served sample, a server in front of it and the way to a row. */

export const ADDRESS = '/sr/administracija/takmicari'

export const json = (body: unknown): Response => Response.json(body)

/** The served sample, with the rows a case changes. */
export function sample(change: (rows: RosterRow[]) => RosterRow[] = (rows) => rows, seasonOnSale = 2027): Roster {
  const rows: RosterRow[] = JSON.parse(JSON.stringify(served.competitors))

  return { seasonOnSale, competitors: change(rows) }
}

/** A server that answers the list with `roster` and every write with what `write` says. */
export function serving(
  roster: Roster,
  write: (path: string, init: RequestInit | undefined) => Response | Promise<Response> | null = () => null,
  lines: unknown[] | (() => Response | Promise<Response>) = [],
) {
  clearResourceCache()

  return serverThat((path, init) => {
    if ((init?.method ?? 'GET') !== 'GET') {
      return write(path, init)
    }

    if (path === '/api/frozen-seasons') {
      return json([{ season: 2027 }])
    }

    if (path === '/api/statements/lines') {
      return typeof lines === 'function' ? lines() : json(lines)
    }

    return path === '/api/roster' ? json(roster) : null
  })
}

export function written(asked: Asked[]): Asked[] {
  return asked.filter((one) => (one.init?.method ?? 'GET') !== 'GET')
}

export function bodyOf(init: RequestInit | undefined): unknown {
  return JSON.parse(String(init?.body ?? 'null'))
}

/** The row of `name` under „Svi takmičari”. */
export async function theRosterRow(user: ReturnType<typeof setupUser>, name: string): Promise<HTMLElement> {
  await screen.findByRole('table', { name: 'Takmičari (administracija)' })
  await user.click(screen.getByRole('button', { name: /^Svi takmičari/ }))

  return must(screen.getByRole('link', { name }).closest('tr'), `the row of ${name}`)
}
