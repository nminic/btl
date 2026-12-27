import type { Asked } from './serverAnswers'
import { refused, serverThat } from './serverAnswers'
import { bodyOf, json, sample } from './theRosterScreen'
import { clearResourceCache } from '../data/client'
import type { RosterRow } from '../data/types'

/**
 * THE NOTES OF THE ADMINISTRATION AS `CompetitorNotesApi` KEEPS THEM, for the cases of the window „Beleške”: the same
 * revisions, the same refusals, and the whole list in every answer. Another window over the same note is `behindHisBack`.
 */
export type ServedNote = {
  id: number
  body: string
  revision: number
  writtenOn: string
  writtenBy: string
  editedOn: string | null
  editedBy: string | null
}

export const TODAY = '2026-12-27'
export const WHO = 'Milena Savić'

/** Petar (105) has two and Marko (103) one, so no case reads „his” off the only list there is. */
function atFirst(): Record<number, ServedNote[]> {
  const never = { editedOn: null, editedBy: null }

  return {
    105: [
      { id: 31, body: 'Uplatio sa računa supruge.', revision: 1, writtenOn: '2026-12-20', writtenBy: 'Nikola Minić', ...never },
      { id: 12, body: 'Prva beleška o Petru.', revision: 4, writtenOn: '2026-11-02', writtenBy: 'Nikola Minić', editedOn: '2026-11-15', editedBy: WHO },
    ],
    103: [{ id: 19, body: 'Traži da ga zovemo.', revision: 2, writtenOn: '2026-11-30', writtenBy: 'Nikola Minić', ...never }],
  }
}

export function theNotesOnTheServer(
  own: (path: string, init: RequestInit | undefined) => Response | Promise<Response> | null = () => null,
  change: (rows: RosterRow[]) => RosterRow[] = (rows) => rows,
): { asked: Asked[]; notes: Record<number, ServedNote[]>; stop: () => void } {
  const notes = atFirst()
  const roster = sample(change)
  let next = 100

  clearResourceCache()

  const server = serverThat((path, init) => {
    const answered = own(path, init)

    if (answered !== null) {
      return answered
    }

    if (path === '/api/roster') {
      return json(roster)
    }

    if (path === '/api/roster/notes') {
      return json({
        competitors: Object.entries(notes)
          .filter(([, his]) => his.length > 0)
          .map(([id, his]) => ({ competitorId: Number(id), notes: his.length })),
      })
    }

    const at = /^\/api\/roster\/(\d+)\/notes(?:\/(\d+)(?:\/(\d+))?)?$/.exec(path)

    if (at === null) {
      return null
    }

    const whose = Number(at[1])
    const his = (notes[whose] ??= [])
    const one = his.find((note) => note.id === Number(at[2]))
    const said: unknown = bodyOf(init)
    const field = (name: string): unknown => (typeof said === 'object' && said !== null ? Reflect.get(said, name) : undefined)
    const method = init?.method ?? 'GET'
    const revision = method === 'DELETE' ? Number(at[3]) : field('revision')

    if (method === 'POST') {
      next += 1
      his.unshift({ id: next, body: String(field('body')), revision: 1, writtenOn: TODAY, writtenBy: WHO, editedOn: null, editedBy: null })
    }

    if (method === 'PUT' && one === undefined) {
      return refused('theNoteIsGone', 409)
    }

    if (one !== undefined && revision !== one.revision) {
      return refused('theNoteHasMovedOn', 409)
    }

    if (method === 'PUT' && one !== undefined) {
      Object.assign(one, { body: String(field('body')), revision: one.revision + 1, editedOn: TODAY, editedBy: WHO })
    }

    if (method === 'DELETE') {
      notes[whose] = his.filter((note) => note !== one)
    }

    return Response.json({ notes: notes[whose] }, { status: method === 'POST' ? 201 : 200 })
  })

  return { ...server, notes }
}
