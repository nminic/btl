import { act, configure, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import sr from '../../i18n/sr.json'
import { must } from '../../test/at'
import { forgetTheRosterChoice } from '../../session/theRosterChoiceOfTheReader'
import { moderatorWith, renderAt } from '../../test/render'
import { answeredWith, refused } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { theNotesOnTheServer, TODAY, WHO } from '../../test/theNotesOnTheServer'
import { ADDRESS, bodyOf, theRosterRow, written } from '../../test/theRosterScreen'
import { setupUser } from '../../test/user'

/**
 * THE NOTES OF THE ADMINISTRATION ON THE SCREEN „TAKMIČARI” (PDL P21, „interne beleške o članu vidljive samo
 * administraciji”; 27.12.2026): the mark in the row, the window, and two windows over one note.
 */

/* Every wait is given half of the time a case has (`btl/CLAUDE.md`, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

let server: ReturnType<typeof theNotesOnTheServer> | null = null

beforeEach(() => {
  forgetTheRosterChoice()
})
afterEach(() => {
  server?.stop()
  server = null
})

type User = ReturnType<typeof setupUser>

async function theWindowOf(user: User, name: string): Promise<HTMLElement> {
  await user.click(await within(await theRosterRow(user, name)).findByRole('button', { name: new RegExp(`^Beleške.*, ${name}$`) }))

  return screen.findByRole('dialog', { name: new RegExp(`^Beleške: ${name}`) })
}

const notesIn = (sheet: HTMLElement) =>
  within(within(sheet).getByRole('list', { name: 'Beleške' }))
    .getAllByRole('listitem')
    .map((one) => Array.from(one.querySelectorAll('p'), (line) => line.textContent))

/** The note of a day, as another window leaves it while this one stands. */
function behindHisBack(change: (his: NonNullable<typeof server>['notes'][number]) => typeof his) {
  const notes = must(server, 'a server').notes

  notes[105] = change(must(notes[105], 'the notes of Petar'))
}

const theWrites = () =>
  written(must(server, 'a server').asked).map((one) => [one.path, one.init?.method, bodyOf(one.init)])

describe('the mark in the row', () => {
  it('says how many notes there are about him and nothing on whoever has none', async () => {
    server = theNotesOnTheServer()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const petar = await theRosterRow(user, 'Petar Lazić')
    const his = await within(petar).findByRole('button', { name: 'Beleške (2), Petar Lazić' })

    expect(his.querySelector('.roster__face--marked')).not.toBeNull()
    expect(within(await theRosterRow(user, 'Marko Petrović')).getByRole('button', { name: 'Beleške (1), Marko Petrović' })).toBeVisible()

    const without = within(await theRosterRow(user, 'Sara Nikolić')).getByRole('button', { name: 'Beleške, Sara Nikolić' })

    expect(without.querySelector('.roster__face--marked')).toBeNull()
    /* The deletion stays the last of the row, and the note stands before it. */
    expect(his.compareDocumentPosition(within(petar).getByRole('button', { name: /^Obriši/ }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  }, SLOW)

  it('is not drawn to a moderator, who asks for no note', async () => {
    server = theNotesOnTheServer()
    const user = setupUser()
    renderAt(ADDRESS, 'moderator', null, moderatorWith(['entity:members']))

    const petar = await theRosterRow(user, 'Petar Lazić')

    expect(within(petar).getByRole('button', { name: /^Obriši/ })).toBeVisible()
    expect(within(petar).queryByRole('button', { name: /^Beleške/ })).toBeNull()
    expect(server.asked.filter((one) => one.path.includes('notes'))).toEqual([])
  }, SLOW)
})

describe('the window „Beleške”', () => {
  it('draws his notes as typed, the newest first, with who and when, and who changed one', async () => {
    server = theNotesOnTheServer()
    behindHisBack((his) =>
      his.map((one) => (one.id === 31 ? { ...one, body: '**Važno** https://primer.rs\n<b>drugi red</b>' } : one)),
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    expect(sheet).toHaveAccessibleName('Beleške: Petar Lazić · 000027')
    await within(sheet).findByText('Prva beleška o Petru.')
    expect(notesIn(sheet)).toEqual([
      ['**Važno** https://primer.rs\n<b>drugi red</b>', '20.12.2026. · Nikola Minić'],
      ['Prva beleška o Petru.', '02.11.2026. · Nikola Minićizmenjeno 15.11.2026. · Milena Savić'],
    ])
    expect(within(sheet).queryByRole('link')).toBeNull()
    expect(within(sheet).getByText('Beleške vidi samo administrator. Takmičar ih ne vidi i ne dobija obaveštenje o njima.')).toBeVisible()

    await user.click(within(sheet).getByRole('button', { name: 'Zatvori' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(theWrites()).toEqual([])
  }, SLOW)

  it('writes a new one about him, and the mark in his row follows', async () => {
    server = theNotesOnTheServer()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Sara Nikolić')

    expect(sheet).toHaveAccessibleName('Beleške: Sara Nikolić')
    await within(sheet).findByText('O ovom takmičaru još nema beleški.')

    const field = within(sheet).getByRole('textbox', { name: 'Nova beleška' })

    expect(field).toHaveAttribute('maxlength', '500')
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj belešku' }))
    expect(field).toHaveAccessibleDescription('Upiši tekst beleške.')
    expect(field).toBeInvalid()
    await waitFor(() => expect(field).toHaveFocus())

    await user.type(field, '  Javiće se u januaru.  ')
    expect(field).not.toHaveAccessibleDescription()
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj belešku' }))

    expect(await within(sheet).findByText('Beleška je sačuvana.')).toHaveFocus()
    expect(notesIn(sheet)).toEqual([['Javiće se u januaru.', `27.12.2026. · ${WHO}`]])
    expect(field).toHaveValue('')
    expect(theWrites()).toEqual([['/api/roster/110/notes', 'POST', { body: 'Javiće se u januaru.' }]])

    await user.type(field, 'x')
    expect(within(sheet).queryByText('Beleška je sačuvana.')).toBeNull()
    await user.click(within(sheet).getByRole('button', { name: 'Zatvori' }))
    expect(await within(await theRosterRow(user, 'Sara Nikolić')).findByRole('button', { name: 'Beleške (1), Sara Nikolić' })).toBeVisible()
    expect(TODAY).toBe('2026-12-27')
  }, SLOW)

  it('changes one, over the writing it was made over, and keeps what was begun of a new one', async () => {
    server = theNotesOnTheServer()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    await user.type(await within(sheet).findByRole('textbox', { name: 'Nova beleška' }), 'Započeto')
    await user.click(within(sheet).getByRole('button', { name: 'Izmeni belešku od 02.11.2026.' }))

    const field = within(sheet).getByRole('textbox', { name: 'Izmena beleške od 02.11.2026.' })

    await waitFor(() => expect(field).toHaveFocus())
    expect(field).toHaveValue('Prva beleška o Petru.')
    expect(within(sheet).queryByRole('button', { name: /^Izmeni belešku/ })).toBeNull()

    await user.clear(field)
    await user.type(field, 'Druga verzija.')
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj izmenu' }))

    await within(sheet).findByText('Beleška je izmenjena.')
    expect(notesIn(sheet)).toEqual([
      ['Uplatio sa računa supruge.', '20.12.2026. · Nikola Minić'],
      ['Druga verzija.', `02.11.2026. · Nikola Minićizmenjeno 27.12.2026. · ${WHO}`],
    ])
    expect(theWrites()).toEqual([['/api/roster/105/notes/12', 'PUT', { body: 'Druga verzija.', revision: 4 }]])
    await waitFor(() => expect(within(sheet).getByRole('button', { name: 'Izmeni belešku od 02.11.2026.' })).toHaveFocus())
    expect(within(sheet).getByRole('textbox', { name: 'Nova beleška' })).toHaveValue('Započeto')
  }, SLOW)

  it('sends nothing for a change that changed nothing, and nothing for one given up', async () => {
    server = theNotesOnTheServer()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    /* What was begun of a new one is there again after each, and nothing of the text given up. */
    await user.type(await within(sheet).findByRole('textbox', { name: 'Nova beleška' }), 'Započeto.')
    await user.click(within(sheet).getByRole('button', { name: 'Izmeni belešku od 20.12.2026.' }))
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj izmenu' }))
    await waitFor(() => expect(within(sheet).getByRole('button', { name: 'Izmeni belešku od 20.12.2026.' })).toHaveFocus())

    await user.click(within(sheet).getByRole('button', { name: 'Izmeni belešku od 02.11.2026.' }))
    await user.type(within(sheet).getByRole('textbox', { name: /^Izmena/ }), ' Još.')
    await user.click(within(sheet).getByRole('button', { name: 'Odustani' }))
    await waitFor(() => expect(within(sheet).getByRole('button', { name: 'Izmeni belešku od 02.11.2026.' })).toHaveFocus())
    expect(within(sheet).getByRole('textbox', { name: 'Nova beleška' })).toHaveValue('Započeto.')
    expect(theWrites()).toEqual([])
  }, SLOW)

  it('asks before it deletes one, says which, and deletes that one', async () => {
    server = theNotesOnTheServer()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')
    const remove = { name: 'Obriši belešku od 02.11.2026.' }

    await user.click(await within(sheet).findByRole('button', remove))
    await waitFor(() => expect(within(sheet).getByText('Beleška će biti trajno obrisana:')).toHaveFocus())
    expect(within(sheet).getByRole('blockquote')).toHaveTextContent('Prva beleška o Petru.')
    expect(within(sheet).queryByRole('textbox')).toBeNull()
    await user.click(within(sheet).getByRole('button', { name: 'Odustani' }))
    expect(theWrites()).toEqual([])

    await user.click(within(sheet).getByRole('button', remove))
    await user.click(within(sheet).getByRole('button', { name: 'Obriši belešku' }))

    expect(await within(sheet).findByText('Beleška je obrisana.')).toHaveFocus()
    expect(notesIn(sheet)).toEqual([['Uplatio sa računa supruge.', '20.12.2026. · Nikola Minić']])
    expect(theWrites()).toEqual([['/api/roster/105/notes/12/4', 'DELETE', {}]])
  }, SLOW)
})

describe('two windows over one note', () => {
  it('keeps what he typed over a note somebody changed, shows the new text, and saves over that one', async () => {
    server = theNotesOnTheServer()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    await user.click(await within(sheet).findByRole('button', { name: 'Izmeni belešku od 02.11.2026.' }))

    const field = within(sheet).getByRole('textbox', { name: /^Izmena/ })

    await user.clear(field)
    await user.type(field, 'Moj tekst.')
    behindHisBack((his) => his.map((one) => (one.id === 12 ? { ...one, body: 'Tuđi tekst.', revision: 7 } : one)))
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj izmenu' }))

    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      'Ovu belešku je u međuvremenu neko izmenio i gore sada stoji njen novi tekst. Tvoj tekst je i dalje u polju. Ako ga sačuvaš, zameniće ovaj gore.',
    )
    expect(field).toHaveValue('Moj tekst.')
    expect(notesIn(sheet)[1]?.[0]).toBe('Tuđi tekst.')

    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj izmenu' }))
    await within(sheet).findByText('Beleška je izmenjena.')
    expect(within(sheet).queryByRole('alert')).toBeNull()
    expect(notesIn(sheet)[1]?.[0]).toBe('Moj tekst.')
    expect(theWrites().map(([, , body]) => body)).toEqual([
      { body: 'Moj tekst.', revision: 4 },
      { body: 'Moj tekst.', revision: 7 },
    ])
  }, SLOW)

  it('saves as a new one what he typed over a note somebody deleted', async () => {
    server = theNotesOnTheServer()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    await user.type(await within(sheet).findByRole('textbox', { name: 'Nova beleška' }), 'Započeto')
    await user.click(within(sheet).getByRole('button', { name: 'Izmeni belešku od 20.12.2026.' }))
    await user.type(within(sheet).getByRole('textbox', { name: /^Izmena/ }), ' Još.')
    behindHisBack((his) => his.filter((one) => one.id !== 31))
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj izmenu' }))

    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      'Ova beleška je u međuvremenu obrisana. Tvoj tekst je i dalje u polju i možeš da ga sačuvaš kao novu belešku.',
    )
    expect(within(sheet).getByRole('textbox', { name: 'Nova beleška' })).toHaveValue('Uplatio sa računa supruge. Još.')
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj belešku' }))

    await within(sheet).findByText('Beleška je sačuvana.')
    expect(notesIn(sheet).map(([text]) => text)).toEqual(['Uplatio sa računa supruge. Još.', 'Prva beleška o Petru.'])
    expect(within(sheet).getByRole('textbox', { name: 'Nova beleška' })).toHaveValue('Započeto')
  }, SLOW)

  it('lets go of a text whose note is gone, back to the new one', async () => {
    server = theNotesOnTheServer()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    await user.click(await within(sheet).findByRole('button', { name: 'Izmeni belešku od 20.12.2026.' }))
    await user.type(within(sheet).getByRole('textbox', { name: /^Izmena/ }), ' Još.')
    behindHisBack((his) => his.filter((one) => one.id !== 31))
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj izmenu' }))
    await within(sheet).findByRole('alert')
    await user.click(within(sheet).getByRole('button', { name: 'Odustani' }))

    await waitFor(() => expect(within(sheet).getByRole('textbox', { name: 'Nova beleška' })).toHaveFocus())
    expect(within(sheet).getByRole('textbox', { name: 'Nova beleška' })).toHaveValue('')
    expect(within(sheet).queryByRole('alert')).toBeNull()
  }, SLOW)

  it('says a note is gone where it was changed and then deleted before the list was read again', async () => {
    let first = true
    server = theNotesOnTheServer((path) => {
      if (path === '/api/roster/105/notes/12' && first) {
        first = false
        behindHisBack((his) => his.filter((one) => one.id !== 12))

        return refused('theNoteHasMovedOn', 409)
      }

      return null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    await user.click(await within(sheet).findByRole('button', { name: 'Izmeni belešku od 02.11.2026.' }))
    await user.type(within(sheet).getByRole('textbox', { name: /^Izmena/ }), ' Još.')
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj izmenu' }))

    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Ova beleška je u međuvremenu obrisana.')
  }, SLOW)

  it('has what it asked for where the note it deletes was changed and then deleted before the list was read again', async () => {
    server = theNotesOnTheServer((path, init) => {
      if (init?.method !== 'DELETE') {
        return null
      }

      behindHisBack((his) => his.filter((one) => one.id !== 12))

      return path === '/api/roster/105/notes/12/4' ? refused('theNoteHasMovedOn', 409) : null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    await user.click(await within(sheet).findByRole('button', { name: 'Obriši belešku od 02.11.2026.' }))
    await user.click(within(sheet).getByRole('button', { name: 'Obriši belešku' }))
    await waitFor(() => expect(within(sheet).getByText('Beleška je obrisana.')).toHaveFocus())
    expect(within(sheet).queryByRole('alert')).toBeNull()
    expect(within(sheet).getByRole('textbox', { name: 'Nova beleška' })).toHaveValue('')
    expect(notesIn(sheet)).toHaveLength(1)
    expect(theWrites()).toHaveLength(1)
  }, SLOW)

  it('does not delete a note somebody changed until its new text is read', async () => {
    server = theNotesOnTheServer()
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    await user.click(await within(sheet).findByRole('button', { name: 'Obriši belešku od 02.11.2026.' }))
    behindHisBack((his) => his.map((one) => (one.id === 12 ? { ...one, body: 'Tuđi tekst.', revision: 7 } : one)))
    await user.click(within(sheet).getByRole('button', { name: 'Obriši belešku' }))

    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      'Ovu belešku je u međuvremenu neko izmenio. Pročitaj njen novi tekst, pa je obriši ako to i dalje želiš.',
    )
    expect(within(sheet).getByRole('blockquote')).toHaveTextContent('Tuđi tekst.')
    await user.click(within(sheet).getByRole('button', { name: 'Obriši belešku' }))
    await within(sheet).findByText('Beleška je obrisana.')
    expect(theWrites().map(([path]) => path)).toEqual(['/api/roster/105/notes/12/4', '/api/roster/105/notes/12/7'])
  }, SLOW)
})

describe('what the window says when the server does not do it', () => {
  it('says the notes cannot be read and reads them again, and never that there are none', async () => {
    let times = 0
    server = theNotesOnTheServer((path) => {
      if (path !== '/api/roster/105/notes') {
        return null
      }

      times += 1

      return times === 1 ? answeredWith(500) : times === 2 ? Response.json({ notes: [{ id: 1 }] }) : times === 3 ? Promise.reject(new TypeError('Failed to fetch')) : null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    for (const time of [1, 2, 3]) {
      expect(await within(sheet).findByRole('alert')).toHaveTextContent(/^Beleške trenutno ne mogu da se učitaju\./)
      expect(times).toBe(time)
      expect(within(sheet).queryByRole('textbox')).toBeNull()
      await user.click(within(sheet).getByRole('button', { name: 'Pokušaj ponovo' }))
    }

    expect(await within(sheet).findByText('Prva beleška o Petru.')).toBeVisible()
  }, SLOW)

  it('keeps the text and says what is wrong with it, and sends one press once', async () => {
    let answer: (said: Response) => void = () => undefined
    server = theNotesOnTheServer((path, init) =>
      path === '/api/roster/105/notes' && init?.method === 'POST'
        ? new Promise((resolve) => {
            answer = resolve
          })
        : null,
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')
    const field = await within(sheet).findByRole('textbox', { name: 'Nova beleška' })
    const save = within(sheet).getByRole('button', { name: 'Sačuvaj belešku' })

    await user.type(field, 'Tekst.')
    /* Two presses before the window is drawn again, which the word of the window cannot stop, and one after. */
    act(() => {
      save.click()
      save.click()
    })
    await user.click(save)
    await within(sheet).findByText('Šalje se')
    answer(refused('theNoteIsTooLong'))
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Beleška može da ima najviše 500 znakova. Skrati je i sačuvaj ponovo.')
    expect(field).toHaveValue('Tekst.')
    expect(theWrites()).toHaveLength(1)
    expect(notesIn(sheet)).toHaveLength(2)
  }, SLOW)

  it.each([
    ['writes', 'POST'],
    ['changes', 'PUT'],
    ['deletes', 'DELETE'],
  ])('says the site is locked and keeps what was typed, where he %s one', async (_, verb) => {
    let locked = true
    server = theNotesOnTheServer((path, init) =>
      locked && path.startsWith('/api/roster/105/notes') && init?.method === verb
        ? new Response('', { status: 401, headers: { 'www-authenticate': 'Basic realm="restricted"' } })
        : null,
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    await within(sheet).findByRole('textbox', { name: 'Nova beleška' })

    if (verb === 'DELETE') {
      await user.click(within(sheet).getByRole('button', { name: 'Obriši belešku od 02.11.2026.' }))
    } else {
      if (verb === 'PUT') {
        await user.click(within(sheet).getByRole('button', { name: 'Izmeni belešku od 02.11.2026.' }))
      }

      await user.type(within(sheet).getByRole('textbox'), ' Otkucano.')
    }

    const typed = within(sheet).queryByRole<HTMLTextAreaElement>('textbox')?.value
    const send = { POST: 'Sačuvaj belešku', PUT: 'Sačuvaj izmenu', DELETE: 'Obriši belešku' }[verb] ?? ''

    await user.click(within(sheet).getByRole('button', { name: send }))
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(sr.server.locked)
    expect(within(sheet).getByRole('link', { name: sr.server.lockedOpen })).toBeVisible()
    expect(within(sheet).queryByRole<HTMLTextAreaElement>('textbox')?.value).toBe(typed)
    expect(notesIn(sheet)).toHaveLength(2)

    locked = false
    await user.click(within(sheet).getByRole('button', { name: send }))
    await waitFor(() => expect(within(sheet).queryByRole('alert')).toBeNull())
    await waitFor(() => expect(notesIn(sheet)).toHaveLength({ POST: 3, PUT: 2, DELETE: 1 }[verb] ?? 0))
    expect(theWrites()).toHaveLength(2)
  }, SLOW)

  it('keeps the list it had where the note moved and the list cannot be read again', async () => {
    let read = 0
    server = theNotesOnTheServer((path, init) => {
      if (path === '/api/roster/105/notes' && (init?.method ?? 'GET') === 'GET') {
        read += 1

        return read === 2 ? answeredWith(500) : null
      }

      return null
    })
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    await user.click(await within(sheet).findByRole('button', { name: 'Obriši belešku od 02.11.2026.' }))
    behindHisBack((his) => his.map((one) => (one.id === 12 ? { ...one, revision: 7 } : one)))
    await user.click(within(sheet).getByRole('button', { name: 'Obriši belešku' }))
    await within(sheet).findByRole('alert')
    expect(notesIn(sheet)).toHaveLength(2)

    await user.click(within(sheet).getByRole('button', { name: 'Obriši belešku' }))
    await waitFor(() => expect(read).toBe(3))
    await user.click(within(sheet).getByRole('button', { name: 'Obriši belešku' }))
    await within(sheet).findByText('Beleška je obrisana.')
    expect(theWrites().map(([path]) => String(path).slice(-2))).toEqual(['/4', '/4', '/7'])
  }, SLOW)

  it('says the notes cannot be read where the answer to a saved one is no list, and does not write it twice', async () => {
    server = theNotesOnTheServer((path, init) =>
      path === '/api/roster/105/notes' && init?.method === 'POST' ? Response.json({}, { status: 201 }) : null,
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    await user.type(await within(sheet).findByRole('textbox', { name: 'Nova beleška' }), 'Tekst.')
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj belešku' }))
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(/^Beleške trenutno ne mogu da se učitaju\./)

    await user.click(within(sheet).getByRole('button', { name: 'Pokušaj ponovo' }))
    expect(await within(sheet).findByRole('textbox', { name: 'Nova beleška' })).toHaveValue('')
    expect(theWrites()).toHaveLength(1)
  }, SLOW)

  it('keeps a new one that is refused as if it were a change, and says what the server said', async () => {
    server = theNotesOnTheServer((path, init) =>
      path === '/api/roster/105/notes' && init?.method === 'POST' ? refused('theNoteIsGone', 409) : null,
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    await user.type(await within(sheet).findByRole('textbox', { name: 'Nova beleška' }), 'Tekst.')
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj belešku' }))
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(/^Ova beleška je u međuvremenu obrisana\./)
    expect(within(sheet).getByRole('textbox', { name: 'Nova beleška' })).toHaveValue('Tekst.')
    expect(notesIn(sheet)).toHaveLength(2)
  }, SLOW)

  it('closes while the notes are on their way, and what arrives after is of no window', async () => {
    let answer: (said: Response) => void = () => undefined
    server = theNotesOnTheServer((path) =>
      path === '/api/roster/105/notes'
        ? new Promise((resolve) => {
            answer = resolve
          })
        : null,
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')

    expect(within(sheet).getByText('Učitava se…')).toBeVisible()
    await user.click(within(sheet).getByRole('button', { name: 'Zatvori' }))
    await act(async () => answer(Response.json({ notes: [] })))
    expect(screen.queryByRole('dialog')).toBeNull()
  }, SLOW)
})

describe('while a note is being saved', () => {
  it('holds the box and the two buttons of every note, so nothing typed or begun meanwhile can be lost', async () => {
    let answer: (said: Response) => void = () => undefined
    server = theNotesOnTheServer((path, init) =>
      path === '/api/roster/105/notes' && init?.method === 'POST'
        ? new Promise((resolve) => {
            answer = resolve
          })
        : null,
    )
    const user = setupUser()
    renderAt(ADDRESS, 'superadmin')

    const sheet = await theWindowOf(user, 'Petar Lazić')
    const field = await within(sheet).findByRole('textbox', { name: 'Nova beleška' })

    await user.type(field, 'Prvi deo.')
    expect(field).not.toHaveAttribute('readonly')
    await user.click(within(sheet).getByRole('button', { name: 'Sačuvaj belešku' }))
    await within(sheet).findByText('Šalje se')

    await user.type(field, ' Drugi deo.')
    expect(field).toHaveValue('Prvi deo.')

    for (const name of ['Izmeni belešku od 02.11.2026.', 'Obriši belešku od 20.12.2026.']) {
      const one = within(sheet).getByRole('button', { name })

      expect(one).toHaveAttribute('aria-disabled', 'true')
      await user.click(one)
    }

    expect(within(sheet).getByRole('textbox')).toHaveAccessibleName('Nova beleška')

    await act(async () => answer(Response.json({ notes: [] }, { status: 201 })))
    expect(field).not.toHaveAttribute('readonly')
    expect(field).toHaveValue('')
  }, SLOW)
})
