import { clearResourceCache } from '../../data/client'
import type { FormDef } from '../../forms/types'

/**
 * WHAT THE WINDOW „BELEŠKE” READS AND WRITES (`CompetitorNotesApi`, 27.12.2026): the internal notes of the administration about
 * a competitor, „vidljive samo administraciji” (PDL P21). Every route answers his whole list, and it is narrowed here by looking
 * at it.
 */

/** One note as the window draws it. The days are the league's, and the names stay when the account goes. */
export type CompetitorNote = {
  id: number
  body: string
  /** Which writing of it this is: a change says which one it was made over. */
  revision: number
  writtenOn: string
  writtenBy: string
  /** The last change, absent on a note nobody has changed. */
  edited?: { on: string; by: string }
}

export function notesAt(competitorId: number): string {
  return `/api/roster/${competitorId}/notes`
}

/** One field of a record, or null where it is not a text. */
function textIn(record: object, field: string): string | null {
  const value: unknown = Reflect.get(record, field)

  return typeof value === 'string' ? value : null
}

function noteIn(value: unknown): CompetitorNote | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }

  const id: unknown = Reflect.get(value, 'id')
  const revision: unknown = Reflect.get(value, 'revision')
  const body = textIn(value, 'body')
  const writtenOn = textIn(value, 'writtenOn')
  const writtenBy = textIn(value, 'writtenBy')
  const on = textIn(value, 'editedOn')
  const by = textIn(value, 'editedBy')

  if (typeof id !== 'number' || typeof revision !== 'number' || body === null || writtenOn === null || writtenBy === null) {
    return null
  }

  return { id, revision, body, writtenOn, writtenBy, ...(on === null || by === null ? {} : { edited: { on, by } }) }
}

/** His notes, the newest first as the server has them, or null where the answer is not a list of notes. */
export function notesIn(body: unknown): CompetitorNote[] | null {
  const notes: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'notes') : null

  if (!Array.isArray(notes)) {
    return null
  }

  const read = notes.map(noteIn).filter((one) => one !== null)

  return read.length === notes.length ? read : null
}

/** His notes as they stand at this moment, or null where they cannot be read. */
export async function readTheNotes(competitorId: number): Promise<CompetitorNote[] | null> {
  try {
    const answer = await fetch(notesAt(competitorId))

    return answer.ok ? notesIn(await answer.json()) : null
  } catch {
    return null
  }
}

/** The mark in the row and the block of the panel are read again wherever they stand (`GO_WITH`, `data/client.ts`). */
export function theNotesHaveMoved(): void {
  clearResourceCache('roster/notes')
}

/** The field, for its limit: 500, as every longer text of the administration and `CompetitorNotesApi.A_NOTE_AT_MOST`. */
export const A_COMPETITOR_NOTE: FormDef = {
  id: 'beleska-o-takmicaru',
  titleKey: 'rosterNotes.new',
  submitKey: 'rosterNotes.save',
  fields: [{ name: 'body', type: 'textarea', labelKey: 'rosterNotes.new', required: true, maxLength: 500 }],
}

export const THE_NOTE_HAS_MOVED_ON = 'theNoteHasMovedOn'
export const THE_NOTE_IS_GONE = 'theNoteIsGone'

/** What the writing and the changing of a note refuse. */
export const WHEN_SAVING_A_NOTE: Record<string, string> = {
  theFormIsNotComplete: 'rosterNotes.refused.theFormIsNotComplete',
  theNoteIsTooLong: 'rosterNotes.refused.theNoteIsTooLong',
  [THE_NOTE_HAS_MOVED_ON]: 'rosterNotes.refused.theNoteHasMovedOn',
  [THE_NOTE_IS_GONE]: 'rosterNotes.refused.theNoteIsGone',
}

/** What the deletion refuses: only a note somebody changed after it was read, since one that is gone is what was asked for. */
export const WHEN_DELETING_A_NOTE: Record<string, string> = {
  [THE_NOTE_HAS_MOVED_ON]: 'rosterNotes.refused.movedBeforeTheDeletion',
}
