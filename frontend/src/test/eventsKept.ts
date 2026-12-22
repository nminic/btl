import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A SERVER THAT KEEPS WHAT IT IS TOLD ABOUT EVENTS AND RACES, for a case that needs a second sitting over what its first
 * press wrote.
 *
 * <p>Until phase 4 of „Događaji” (the plan of 20.12.2026) the form stood over the old list, which drew what a press had
 * written out of this visit's own memory, so a case could save, go back to the list and open the event again. The screen
 * „Događaji” reads the server instead, and the floor of the harness keeps nothing (`test/setup.ts`), so the second sitting
 * would open the event as it was before the first. This answers the reads of `/api/events` and `/api/races` out of the
 * served files with every write folded in, and hands each write to the floor, so the identity and the address are the
 * floor's own answer and not a rule written here.
 *
 * <p>What a case ASSERTS is still what each press sent (`test/sent.ts`); this only puts the second sitting where the first
 * left it.
 *
 * @param floor what answers before the case's own server, taken before that server is put in front of it
 * @returns an `answering` for `serverThat`: null for every address it does not keep
 */
export function eventsKept(floor: (path: string, init?: RequestInit) => Promise<Response>) {
  const read = (name: string): Record<string, unknown>[] =>
    JSON.parse(readFileSync(join(process.cwd(), 'src/test/mock', name), 'utf-8'))
  const events = read('events.json')
  const races = read('races.json')
  const eventShape = events[0] ?? {}
  const raceShape = races[0] ?? {}
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
  const sent = (init: RequestInit | undefined): Record<string, unknown> => {
    const body: unknown = JSON.parse(String(init?.body ?? '{}'))

    return typeof body === 'object' && body !== null ? Object.fromEntries(Object.entries(body)) : {}
  }
  const answered = async (answer: Response): Promise<Record<string, unknown>> => {
    const body: unknown = await answer.clone().json()

    return typeof body === 'object' && body !== null ? Object.fromEntries(Object.entries(body)) : {}
  }
  const ofPath = (path: string) => Number(path.split('/').at(-1))

  return (path: string, init: RequestInit | undefined): Response | Promise<Response> | null => {
    const how = init?.method ?? 'GET'
    const event = /^\/api\/events\/\d+$/.test(path)
    const race = /^\/api\/races\/\d+$/.test(path)

    if (how === 'GET') {
      return path === '/api/events' ? json(events) : path === '/api/races' ? json(races) : null
    }

    if (path !== '/api/events' && path !== '/api/races' && !event && !race) {
      return null
    }

    return (async () => {
      const answer = await floor(path, init)

      if (!answer.ok) {
        return answer
      }

      if (how === 'DELETE') {
        const id = ofPath(path)
        const list = event ? events : races

        list.splice(0, list.length, ...list.filter((one) => one.id !== id))

        if (event) {
          races.splice(0, races.length, ...races.filter((one) => one.eventId !== id))
        }

        return answer
      }

      const told = sent(init)
      const back = await answered(answer)

      if (path === '/api/events') {
        events.push({ ...eventShape, ...told, id: back.id, slug: back.slug })
      } else if (path === '/api/races') {
        races.push({ ...raceShape, ...told, id: back.id })
      } else {
        const id = ofPath(path)
        const list = event ? events : races

        list.splice(
          0,
          list.length,
          ...list.map((one) => (one.id === id ? { ...one, ...told, ...(event ? { slug: back.slug } : {}) } : one)),
        )
      }

      return answer
    })()
  }
}
