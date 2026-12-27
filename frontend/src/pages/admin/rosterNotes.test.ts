import { describe, expect, it } from 'vitest'
import { clearResourceCache, timesDropped } from '../../data/client'
import { limitOf } from '../../forms/records'
import { A_COMPETITOR_NOTE, notesIn, theNotesHaveMoved } from './rosterNotes'

/** THE ANSWER OF `CompetitorNotesApi`, NARROWED BY LOOKING AT IT: a list the window cannot trust whole is no list. */

const NOTE = { id: 7, body: 'Tekst.', revision: 3, writtenOn: '2026-12-20', writtenBy: 'Nikola Minić', editedOn: null, editedBy: null }

describe('the notes in an answer', () => {
  it('are read in the order they came, with a change only where both its day and its name are said', () => {
    expect(notesIn({ notes: [NOTE, { ...NOTE, id: 5, editedOn: '2026-12-21', editedBy: 'Milena Savić' }] })).toEqual([
      { id: 7, body: 'Tekst.', revision: 3, writtenOn: '2026-12-20', writtenBy: 'Nikola Minić' },
      {
        id: 5,
        body: 'Tekst.',
        revision: 3,
        writtenOn: '2026-12-20',
        writtenBy: 'Nikola Minić',
        edited: { on: '2026-12-21', by: 'Milena Savić' },
      },
    ])
    expect(notesIn({ notes: [{ ...NOTE, editedOn: '2026-12-21' }] })).toEqual(notesIn({ notes: [NOTE] }))
    expect(notesIn({ notes: [{ ...NOTE, editedBy: 'Milena Savić' }] })).toEqual(notesIn({ notes: [NOTE] }))
    expect(notesIn({ notes: [] })).toEqual([])
  })

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['a text', 'notes'],
    ['a record without them', { competitors: [] }],
    ['notes that are not a list', { notes: {} }],
    ['a note that is a text', { notes: [NOTE, 'x'] }],
    ['a note that is null', { notes: [null] }],
    ...Object.keys(NOTE)
      .filter((field) => !field.startsWith('edited'))
      .map((field): [string, unknown] => [`a note without its ${field}`, { notes: [NOTE, { ...NOTE, [field]: undefined }] }]),
  ])('are none in %s', (_, body) => {
    expect(notesIn(body)).toBeNull()
  })

  it('are written in a field of 500 characters', () => {
    expect(limitOf(A_COMPETITOR_NOTE, 'body')).toBe(500)
  })
})

describe('what is read again', () => {
  const dropped = (act: () => void) => {
    const names = ['roster', 'roster/notes', 'panel/notes'] as const
    const before = names.map(timesDropped)

    act()

    return names.filter((name, at) => timesDropped(name) !== before[at])
  }

  it('after a note: the mark in the row and the block of the panel, and not the list of the competitors', () => {
    expect(dropped(theNotesHaveMoved)).toEqual(['roster/notes', 'panel/notes'])
  })

  it('after a competitor changed or went, his notes with him', () => {
    expect(dropped(() => clearResourceCache('roster'))).toEqual(['roster', 'roster/notes', 'panel/notes'])
  })
})
