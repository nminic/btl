import { configure, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'
import type { Role } from '../../roles/context'
import { must } from '../../test/at'
import { renderAt } from '../../test/render'
import { answeredWith, did, serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { theSheet } from '../../test/deleteSheet'
import { whoDraws } from '../../test/whoDraws'
import sr from '../../i18n/sr.json'

/* Every wait is given half of what a case is given, for the reason `rowMembership.test.tsx` gives: a
   mutation then fails on its assertion and not on the clock of the case. */
configure({ asyncUtilTimeout: SLOW / 2 })

/**
 * THE SHEET THAT ASKS „OBRIŠI X?" OUTSIDE THE ADMINISTRATION, ASKED THE SAME THINGS ABOUT THE MOMENT THE DELETION
 * IS OUT (owner, 24.10.2026, PDL „Odgovori od 24.10.2026 (popodne)": the window is given to the four places
 * outside the administration - the team's own page, a result on the page of its event, a member's own result and
 * his own rating - and „Stari „Sigurno?" u redu time nestaje iz portala"; and the rule of 02.10.2026, PDL „Odluke
 * iz ciscenja nalaza", first item: „Ne", „Odustani" and Escape are onemoguceni while the request travels, with the
 * state said in words, and the question is closed by whoever asked it when the answer arrives).
 *
 * <p><b>Why a table and not a case in each screen's own file.</b> `DeleteSheet.test.tsx` asks the component alone,
 * and that cannot see the half that lives in the screens: the sheet knows a deletion is out only if the handler it
 * is given RETURNS the promise of it, and a screen that wrote `() => void deleteOne(one)` instead draws a sheet whose
 * „Odustani" works while the request goes on. So the same question is asked of each screen, with the answer to its
 * `DELETE` held, and the screens are listed here once. (The four lists of the administration are asked in
 * `deletionSheet.test.tsx`, and the members' row in `adminMemberWrites.test.tsx`.)
 *
 * <p><b>The list has a floor of its own</b> (the last block): every file that draws `DeleteSheet` is found by
 * asking the parser for the JSX tag, and each one must be a row of this table. A list kept by hand is the list that
 * goes short the day somebody draws a fifth, so the fifth fails here before it fails anywhere a reader would see it.
 *
 * <p><b>The record asked about is the SECOND where there is a list of them</b> - a member's second counted result, for
 * the reason `member/resultToTheServer.test.tsx` gives. The sentence a refusal is drawn as belongs to each screen and
 * is measured in its own file; here a refusal is the answer that closes the sheet (owner, 02.10.2026, the second half
 * of the same rule) and leaves the sentence and the focus with the cross that asked.
 */

type Screen = {
  /** What a failure calls it. */
  name: string
  /** The file that draws the sheet, relative to `src/pages`. */
  source: string
  /** The question, in the screen's words: it is the sheet's name. */
  asks: string
  /** What the screen says once the deletion is through (PDL, 24.10.2026), and where: the team's page says it on the list it leaves for. */
  gone: string
  /** Whether the page is left once the deletion is through (the team's, the event's), so nothing more can be asked of it. */
  leaves?: true
  /**
   * The window the sheet is asked from, by its name, where the screen draws the thing deleted in a window over a table
   * (the logo of a sponsor, since 21.12.2026, `SponsorWindows.tsx`): it stays when the sheet goes, so it is the one
   * dialog a case lets stand. Left out, no dialog stands once the sheet is gone.
   */
  inWindow?: string
  /** Where it is drawn, as whom, and on which day. */
  at: string
  role: Role
  member?: string
  day?: string
  /** The cross that asks the question about the record to be deleted. */
  ask: () => Promise<HTMLElement>
  /**
   * What the cross is called, where the screen does not call it by a record's name: a member's own rating,
   * „Obriši svoju ocenu". Left out, it is the portal's own „Obriši: {name}", and the sheet names the record.
   */
  words?: { open: string; asks: string }
  /**
   * The number a refusal is answered with here, where a 404 is not a refusal on this screen: the event
   * page reads a 404 to a member's deletion of his rating as „no longer there" and says nothing (the
   * coordinator's decision of 20.10.2026, `event/commentWrites.ts`). Left out, 404.
   */
  refusal?: number
  /**
   * What the screen reads before anything is asked, where no served file answers it: the box of a team's logo reads
   * `GET /api/teams/{id}/own-logo`, which is no resource. Answered under every case of the row, beneath the server of
   * the deletion, which answers only a `DELETE`.
   */
  reads?: (path: string, init: RequestInit | undefined) => Response | null
}

const A_TEAMS_LOGO_STANDS = () =>
  new Response(JSON.stringify({ waiting: null, standing: { photo: '/api/photos/' + 'ab'.repeat(32), crop: { x: 0.3, y: 0.15, size: 0.55 } } }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })

const SCREENS: Screen[] = [
  {
    /* THE WHOLE EVENT, from its own page, since 25.10.2026 (it asked through `window.confirm` until then): the cross in the
       head of the page, named after the event. Its sentence is said on the calendar the reader is taken to. */
    name: 'an event on its own page',
    source: 'event/EventActions.tsx',
    asks: sr.admin.eventDeleteAsk,
    gone: sr.admin.eventGone,
    leaves: true,
    at: '/sr/kalendar/maraton-maratona-2015',
    role: 'superadmin',
    ask: async () => screen.findByRole('button', { name: 'Obriši: Maraton maratona' }),
  },
  {
    name: 'a team on its own page',
    asks: sr.admin.teamDeleteAsk,
    gone: sr.admin.teamGone,
    leaves: true,
    source: 'TeamDetail.tsx',
    at: '/sr/tim/dunavski-trkaci',
    role: 'competitor',
    member: '000001',
    day: '2026-10-15',
    ask: async () => screen.findByRole('button', { name: /^Obriši: Dunavski trkači/ }),
  },
  {
    /* THE X ON A RESULT OF AN EVENT, since 19.10.2026: the league deletes a member's result from
       the page of its event (PDL P9, 18.10.2026), through the same question. The second row of the
       table and not the first, for the reason the member's own list below gives. */
    name: 'a result on the page of its event',
    asks: sr.results.deleteAsk,
    gone: sr.results.deleted,
    source: 'EventDetail.tsx',
    at: '/sr/kalendar/mrazijada-2020',
    role: 'superadmin',
    ask: async () => {
      const table = within(await screen.findByRole('table', { name: 'Rezultati članova' }))
      const rows = table.getAllByRole('row').slice(1)

      expect(rows.length, 'one row cannot tell a row from the first row').toBeGreaterThan(1)

      return within(must(rows[1], 'the second result')).getByRole('button', { name: /^Obriši: / })
    },
  },
  {
    /* A MEMBER'S OWN RATING ON THE PAGE OF ITS EVENT, since 20.10.2026 (PDL P6, „Član uvek sme da
       obriše svoju ocenu ili da je izmeni"), in the owner's words for the question. */
    name: 'a member\'s own rating on the page of its event',
    asks: sr.event.deleteOwnRatingAsk,
    gone: sr.event.ratingGone,
    source: 'event/EventComments.tsx',
    at: '/sr/kalendar/fruskogorski-maraton-2010',
    role: 'competitor',
    member: '000021',
    ask: async () => screen.findByRole('button', { name: sr.event.deleteOwnRating }),
    words: { open: sr.event.deleteOwnRating, asks: sr.event.deleteOwnRatingAsk },
    refusal: 500,
  },
  {
    /* A MEMBER'S PICTURE, TAKEN DOWN BY THE ADMINISTRATION on his card „Podaci", since 06.11.2026 (owner, „Da, i
       uklanjanje"). The cross is named in the screen's own words, and once the picture is down nothing is left on the
       card to take down, so the second deletion of the case about an earlier sentence cannot be asked (`leaves`). */
    name: 'a member\'s picture, taken down by the administration',
    asks: sr.theirBoxes.pictureRemoveAsks,
    gone: sr.theirBoxes.saved,
    leaves: true,
    source: 'profile/TheMembersPictureAndWords.tsx',
    at: '/sr/takmicar/000003/podaci',
    role: 'superadmin',
    ask: async () => screen.findByRole('button', { name: sr.theirBoxes.pictureRemove }),
    words: { open: sr.theirBoxes.pictureRemove, asks: sr.theirBoxes.pictureRemoveAsks },
  },
  {
    /* The mark of a league, taken down in its moderation (owner, PDL 23.11.2026, „Pravi logo lige”). The first
       league of the served file has one; once it is down there is no second to take, so the page is as good as
       left (`leaves`). */
    name: 'a league\'s mark, taken down by the administration',
    asks: sr.leagueMark.removeAsks,
    gone: sr.leagueMark.removed,
    leaves: true,
    source: 'admin/LeagueMarkModeration.tsx',
    at: '/sr/administracija/lige?izmena=1',
    role: 'superadmin',
    ask: async () => screen.findByRole('button', { name: sr.leagueMark.remove }),
    words: { open: sr.leagueMark.remove, asks: sr.leagueMark.removeAsks },
  },
  {
    /* The logo of a sponsor, taken down in its window (owner, PDL 24.11.2026, „Strana za upravljanje sponzorima"; the
       window „Logo sponzora” of the column Logo since 21.12.2026). The first sponsor of the served file has one, and
       the window is opened off its row; once it is down there is no second to take, so the page is as good as left
       (`leaves`). */
    name: 'a sponsor\'s logo, taken down by the administration',
    asks: sr.sponsorLogo.removeAsks,
    gone: sr.sponsorLogo.removed,
    leaves: true,
    inWindow: 'Logo sponzora: Volt',
    source: 'admin/SponsorLogo.tsx',
    at: '/sr/administracija/sponzori',
    role: 'superadmin',
    ask: async () => {
      await setupUser().click(await screen.findByRole('button', { name: 'Logo sponzora: Volt' }))

      return screen.findByRole('button', { name: sr.sponsorLogo.remove })
    },
    words: { open: sr.sponsorLogo.remove, asks: sr.sponsorLogo.removeAsks },
  },
  {
    /* A team's logo, taken down by the administration in the form of the team (owner, PDL 25.11.2026, „Urednik tima
       postavlja znak tima slikom”: „da moze i iz administracije”). The first team of the served file has one; once it is
       down there is no second to take (`leaves`). */
    name: 'a team\'s logo, taken down by the administration',
    asks: sr.teamLogo.removeAsks,
    gone: sr.teamLogo.removed,
    leaves: true,
    source: 'admin/TeamLogoModeration.tsx',
    at: '/sr/administracija/timovi',
    role: 'superadmin',
    ask: async () => {
      await setupUser().click(await screen.findByRole('button', { name: /^Otvori: Dunavski trkači/ }))

      return screen.findByRole('button', { name: sr.teamLogo.remove })
    },
    words: { open: sr.teamLogo.remove, asks: sr.teamLogo.removeAsks },
  },
  {
    /* And by the member who runs the team, at once (owner, 25.11.2026, „i urednik tima sme da ukloni logo, i to važi
       odmah, bez odobrenja”), on „Izmeni tim”. */
    name: 'a team\'s logo, taken down by its editor',
    asks: sr.teamLogo.removeAsks,
    gone: sr.teamLogo.removed,
    leaves: true,
    source: 'member/TeamLogo.tsx',
    at: '/sr/tim/dunavski-trkaci/izmena',
    role: 'competitor',
    member: '000001',
    ask: async () => screen.findByRole('button', { name: sr.teamLogo.remove }),
    words: { open: sr.teamLogo.remove, asks: sr.teamLogo.removeAsks },
    reads: (path, init) => (path === '/api/teams/1/own-logo' && init?.method === undefined ? A_TEAMS_LOGO_STANDS() : null),
  },
  {
    name: 'a member\'s own counted result',
    asks: sr.results.deleteAsk,
    gone: sr.results.deleted,
    source: 'member/MyResults.tsx',
    at: '/sr/moji-rezultati',
    role: 'competitor',
    member: '000001',
    ask: async () => {
      const table = within(await screen.findByRole('table', { name: 'Uračunato' }))
      const rows = table.getAllByRole('row').slice(1)

      expect(rows.length, 'one row cannot tell a row from the first row').toBeGreaterThan(1)

      return within(must(rows[1], 'the second counted result')).getByRole('button', {
        name: /^Obriši: /,
      })
    },
  },
]

/**
 * A server whose answer to every `DELETE` is held until `settle` is called.
 *
 * <p>`settle` takes a FUNCTION that makes the answer, and not the answer: a `Response` body can be
 * read once, so one handed to two requests would be spent by the first, and a case that asks the
 * question a second time would meet a body that is already gone - which reads exactly like a server
 * that never answered.
 */
function holdingEveryDeletion() {
  let settle: (answer: () => Response) => void = () => {}
  const held = new Promise<() => Response>((resolve) => {
    settle = resolve
  })
  const server = serverThat((_, init) =>
    init?.method === 'DELETE' ? held.then((make) => make()) : null,
  )

  return { server, settle }
}

/** The dialogs on the page once a sheet should be gone: every one but the window the sheet was asked from. */
const dialogsBut = (one: Screen): HTMLElement[] =>
  screen
    .queryAllByRole('dialog')
    .filter((each) => one.inWindow === undefined || each.querySelector(':scope > .prompt__title')?.textContent !== one.inWindow)

/** The sentence that says a request is out, wherever on the page it was drawn. */
const sending = () =>
  screen.queryAllByRole('status').filter((one) => one.textContent === sr.results.sending)

describe('a deletion that is out with the server', () => {
  describe.each(SCREENS)('on $name', (one) => {
    let stopReading: (() => void) | undefined

    beforeEach(() => {
      stopReading = one.reads === undefined ? undefined : serverThat(one.reads).stop
    })

    afterEach(() => {
      stopReading?.()
    })

    /**
     * Asks the question and answers it, leaving the deletion out, and hands back what a reader is left looking at:
     * the cross, the sheet, and the name of the record.
     *
     * <p><b>Everything is asked of the sheet and of the cross, never of the whole screen</b>, because a name is not an
     * identity: a member's counted results carry the same race twice, so „Obriši: Iločki polumaraton" is two buttons
     * on the page and one in a row.
     */
    async function leaveItOut() {
      const held = holdingEveryDeletion()
      const user = setupUser()

      renderAt(one.at, one.role, one.member ?? null, undefined, one.day ?? null)

      const ask = await one.ask()

      await user.click(ask)

      const sheet = within(await theSheet(one.asks))

      await user.click(sheet.getByRole('button', { name: 'Obriši' }))

      return { ...held, user, ask, sheet, refusal: one.refusal ?? 404 }
    }

    it('names the record in the sheet, and the cross after the words of the screen', async () => {
      const user = setupUser()

      renderAt(one.at, one.role, one.member ?? null, undefined, one.day ?? null)

      const ask = await one.ask()

      expect(ask).toHaveAccessibleName(one.words?.open ?? /^Obriši: /)

      /* READ BEFORE THE SHEET IS OPENED, because the sheet stands inside the row and would bring its own name
         into the row's text. */
      const holder = (ask.closest('tr') ?? document.querySelector('h1'))?.textContent ?? ''

      await user.click(ask)

      const sheet = await theSheet(one.asks)

      expect(screen.queryByText('Sigurno?')).toBeNull()
      expect(within(sheet).getAllByRole('button').map((each) => each.textContent)).toEqual(['Obriši', 'Odustani'])

      /* A sheet that names a record names the one whose cross was pressed; the rating has none to name.
         THE NAME COMES FROM TWO SOURCES: the cross, and the row (or the heading of the page) the cross stands
         in. Read off the cross alone, a screen that named the sheet and the cross after a constant would agree
         with itself (the mutations „name is a constant" survived the first draft of this case). */
      if (one.words === undefined) {
        const name = must(ask.getAttribute('aria-label'), 'a name').replace('Obriši: ', '')

        expect(holder, 'the cross is named after another record than the one it stands in').toContain(name)
        expect(within(sheet).getByText(name)).toBeInTheDocument()
        /* AND IT IS THE SHEET'S DESCRIPTION, which is what a reader hears after the question (PDL, 25.10.2026). */
        expect(sheet).toHaveAccessibleDescription(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
      } else {
        /* Its own body, and not the body of a window it stands in (`inWindow`). */
        expect(sheet.querySelectorAll(':scope .prompt__body p')).toHaveLength(0)
      }
    }, SLOW)

    it('tells „Odustani" off, says that it is sending, and keeps the sheet when it is pressed', async () => {
      const { server, settle, user, sheet } = await leaveItOut()

      const keep = sheet.getByRole('button', { name: 'Odustani' })

      /* TOLD OFF AND NOT SWITCHED OFF: the portal's own answer. */
      expect(keep).toHaveAttribute('aria-disabled', 'true')
      expect(keep).not.toBeDisabled()
      expect(sending()).toHaveLength(1)

      await user.click(keep)
      await user.keyboard('{Escape}')

      /* THE SHEET IS STILL THERE, which is what putting it away would have undone. */
      expect(screen.getByRole('dialog', { name: one.asks })).toBeInTheDocument()

      /* AND WHEN THE ANSWER COMES IT GOES, which is the owner's „list se zatvara sam kad stigne odgovor":
         nothing was pressed to close it. */
      settle(did)
      await waitFor(() => {
        expect(dialogsBut(one)).toEqual([])
      })
      expect(sending()).toHaveLength(0)

      server.stop()
    }, SLOW)

    it('closes the sheet by itself when a refusal is in, and leaves the sentence and the focus with the cross that asked', async () => {
      /* THE OWNER'S RULE OF 02.10.2026 (PDL, „Odbijanje zatvara pitanje kao i uspeh"): „na svaki odgovor
         servera pitanje se zatvara, a razlog odbijanja stoji uz dugme". The sentence is the screen's own and is
         said in an alert, and the focus goes back to the cross that asked, because the sheet that had it is gone. */
      const { server, settle, ask, refusal } = await leaveItOut()

      settle(() => answeredWith(refusal))

      await waitFor(() => {
        expect(dialogsBut(one)).toEqual([])
      })

      /* The focus goes back a tick after the sheet is gone, so it is waited for like the sheet is: read once, it
         raced the move under a loaded runner (CI of PR 649, twice in three runs) and passed alone every time. */
      await waitFor(() => {
        expect(ask).toHaveFocus()
      })
      expect(sending()).toHaveLength(0)
      expect(await screen.findByText(new RegExp(`greška ${String(refusal)}`))).toBeInTheDocument()

      server.stop()
    }, SLOW)

    it('can be asked again after a refusal, and the second asking is sent', async () => {
      /* The guard that refuses a second press while one is out is a ref, and one left standing after the answer
         would answer every press with nothing beside a sheet that looks live. */
      const { server, settle, user, ask, refusal } = await leaveItOut()

      settle(() => answeredWith(refusal))
      await waitFor(() => {
        expect(dialogsBut(one)).toEqual([])
      })

      await user.click(ask)

      const again = within(await theSheet(one.asks))

      /* AND NOTHING OF THE FIRST ATTEMPT IS LEFT ON IT: not told off, and no sentence about sending. */
      expect(again.getByRole('button', { name: 'Obriši' })).not.toHaveAttribute('aria-disabled')
      expect(again.getByRole('button', { name: 'Odustani' })).not.toHaveAttribute('aria-disabled')
      expect(sending()).toHaveLength(0)

      await user.click(again.getByRole('button', { name: 'Obriši' }))

      await waitFor(() => {
        expect(server.asked.filter((each) => each.init?.method === 'DELETE')).toHaveLength(2)
      })

      /* AND THE SECOND REFUSAL BRINGS THE FOCUS BACK AS WELL. */
      await waitFor(() => {
        expect(dialogsBut(one)).toEqual([])
      })
      expect(ask).toHaveFocus()

      server.stop()
    }, SLOW)

    it('puts a sheet asked again after a refusal away', async () => {
      const { server, settle, user, ask, refusal } = await leaveItOut()

      settle(() => answeredWith(refusal))
      await waitFor(() => {
        expect(dialogsBut(one)).toEqual([])
      })

      await user.click(ask)
      await user.click(within(await theSheet(one.asks)).getByRole('button', { name: 'Odustani' }))

      expect(dialogsBut(one)).toEqual([])
      expect(ask).toHaveFocus()

      server.stop()
    }, SLOW)
  })

  /**
   * THE FLOOR: NO SCREEN DRAWS THE SHEET WITHOUT BEING ON THE LIST ABOVE.
   *
   * <p>Asked of the IMPORT and not of the text of the tag (`test/whoDraws.ts`), over the whole of `src` and
   * not only `src/pages`: a file that imports the sheet under another name, through a namespace, or from
   * the components folder is the same sheet and is found. `EntityEditor.tsx` itself is the one file left
   * out: it draws the sheet inside `RowActions`, whose callers are on the table of `deletionSheet.test.tsx`.
   * A file that re-exports the sheet is a door the import cannot follow, so there is none.
   */
  /* SLOW: the program of the whole of `src` is built here, and on a loaded runner that ran past the five seconds of a
     case (CI of PR 945, 21.12.2026: „Test timed out in 5000ms”, the same case passing locally in a fraction of it). */
  it('has a row for every screen that draws the sheet', () => {
    const found = whoDraws('pages/admin/DeleteSheet.tsx', 'DeleteSheet', ['pages/admin/EntityEditor.tsx'])

    expect(found.reExports).toEqual([])
    expect(found.draws).toEqual(SCREENS.map((each) => `pages/${each.source}`).sort())
  }, SLOW)
})

/**
 * WHAT IS SAID WHEN THE DELETION IS THROUGH, ON THE FOUR PLACES OUTSIDE THE ADMINISTRATION (owner, 24.10.2026, PDL „Posle
 * brisanja na četiri mesta van administracije stoji vidljiva poruka", with the owner's choice of my recommendation):
 * „Rezultat je obrisan." on the page of an event and in „Moji rezultati", „Ocena je obrisana." on the rating, and „Tim je
 * obrisan." on the list of teams that the team's own page leaves for.
 *
 * <p>Each is DRAWN and not only said (`admin/DeletionSaid.tsx`), once, and taken back by a refusal of the next deletion. The
 * rating is the one that needs a case of its own: deleting his only rating takes the list it stood in away, and a sentence kept
 * in that list would go with it.
 */
describe('what the screen says once a deletion is through', () => {
  describe.each(SCREENS)('on $name', (one) => {
    let stopReading: (() => void) | undefined

    beforeEach(() => {
      stopReading = one.reads === undefined ? undefined : serverThat(one.reads).stop
    })

    afterEach(() => {
      stopReading?.()
    })

    /** Asks, says yes, and lets the server answer with what the case gives it. */
    async function deleteWith(answer: () => Response) {
      const server = serverThat((_, init) => (init?.method === 'DELETE' ? answer() : null))
      const user = setupUser()

      renderAt(one.at, one.role, one.member ?? null, undefined, one.day ?? null)

      const ask = await one.ask()

      await user.click(ask)
      await user.click(within(await theSheet(one.asks)).getByRole('button', { name: 'Obriši' }))

      return { server, user, ask }
    }

    it('draws the sentence, once, where a reader looks, and not in the clipped region', async () => {
      const { server } = await deleteWith(did)

      const said = await screen.findByText(one.gone)

      expect(said).toHaveAttribute('role', 'status')
      expect(said.closest('.visually-hidden')).toBeNull()
      expect(screen.getAllByText(one.gone)).toHaveLength(1)

      server.stop()
    }, SLOW)

    it('says nothing when the server refused, and the sentence of an earlier deletion is not about this one', async () => {
      let answered = 0
      const { server, user } = await deleteWith(() => {
        answered += 1

        return answered === 1 ? did() : answeredWith(one.refusal ?? 404)
      })

      await screen.findByText(one.gone)

      /* A SECOND DELETION, which the server refuses. The page of a team or of an event has left by then, so only the others can be asked. */
      if (one.leaves) {
        server.stop()

        return
      }

      const next = await one.ask()

      await user.click(next)
      await user.click(within(await theSheet(one.asks)).getByRole('button', { name: 'Obriši' }))
      await waitFor(() => {
        expect(screen.queryByText(one.gone)).toBeNull()
      })

      server.stop()
    }, SLOW)

    it('says nothing when the deletion was refused to begin with', async () => {
      const { server } = await deleteWith(() => answeredWith(one.refusal ?? 404))

      await waitFor(() => {
        expect(dialogsBut(one)).toEqual([])
      })

      expect(screen.queryByText(one.gone)).toBeNull()

      server.stop()
    }, SLOW)
  })
})

describe('the list of teams', () => {
  it('says nothing to a reader who comes to it any other way than by deleting a team', async () => {
    renderAt('/sr/timovi', 'competitor', '000001', undefined, '2026-10-15')

    await screen.findByRole('table', { name: 'Timovi' })

    expect(screen.queryByText(sr.admin.teamGone)).toBeNull()
  }, SLOW)
})
