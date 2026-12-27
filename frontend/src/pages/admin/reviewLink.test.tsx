import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach } from 'vitest'
import { clearResourceCache } from '../../data/client'
import { NO_RATING, type ServedPendingItem } from '../../data/types'
import {
  OUTSIDE_ADDRESS,
  outsideHost,
  outsideLink,
} from '../../data/outsideLink'
import { must } from '../../test/at'
import { MISLEADING } from '../../test/misleadingAddresses'
import sr from '../../i18n/sr.json'
import { translate } from '../../i18n/translate'
import { renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'

/**
 * The one address a member types that the portal hands to a browser.
 *
 * A result carries a link to the official results, and the moderator's queue draws
 * it as a link. That is the only `href` on the portal whose value somebody outside
 * it chose, so it is the only one worth this file.
 *
 * Two readers ask the same question and neither is trusted to have asked it: the
 * forms refuse a bad address before it is stored, and the screen refuses it again
 * before it is drawn. Until 23.08.2026 the first was written and unmeasured, the
 * second did not exist at all, and deleting the pattern from either form left the
 * whole suite green.
 */

/** The fields of one form definition, as much of them as this file asks about. */
function readForm(at: string): { name: string; pattern?: string; maxLength?: number }[] {
  const parsed: { fields: { name: string; pattern?: string; maxLength?: number }[] } = JSON.parse(
    readFileSync(at, 'utf-8'),
  )

  return parsed.fields
}

/** The words a moderator really reads, out of the one dictionary the portal has,
 *  so a case cannot pass over a sentence nobody wrote. */
function t(key: string): string {
  return translate(sr, 'sr', key)
}

const ME = '000007'

describe('the shape an address of somebody else’s page must have', () => {
  it('is one shape, and every form that asks for one carries it', async () => {
    /* Written once in `data/outsideLink.ts` and copied into the form definitions,
       because a definition is data and cannot import. Held so the copies cannot
       drift, and so that deleting one is not silent: measured on 23.08.2026,
       taking the rule off either form broke nothing at all.

       Read out of the folder rather than named here, and that is the whole lesson
       of 27.08.2026. This loop named two forms while three carried the pattern:
       the admin form of an event had asked for an organiser's address since
       23.08.2026 and no guard knew of it, so the one home nobody watched was the
       one free to drift. Naming three instead of two would fix today and leave the
       fourth form exactly as free as the third was. What the loop asks now is the
       question itself: every form that has a field called `link` carries this
       shape, whichever forms those turn out to be. */
    const definitions = join(process.cwd(), 'src/forms/definitions')
    const forms = readdirSync(definitions)
      .filter((name) => name.endsWith('.form.json'))
      .map((name) => ({
        what: name,
        /* Annotated rather than asserted: `JSON.parse` answers `any`, and the
           assertion that would tidy that away is forbidden (ADL A14). */
        fields: readForm(join(definitions, name)),
      }))
      .filter((form) => form.fields.some((one) => one.name === 'link'))

    /* A sweep that finds nothing answers „nothing is wrong" in the same words as
       one that finds nothing broken. Three today; the number is written down so
       that a folder read wrongly says so instead of passing. */
    /* Five since 23.11.2026: a team's own page, on the administration's form and on the member's
       proposal (PDL P13, „[ODLUKE 23.11.2026 ...]"). */
    expect(forms.map((one) => one.what).sort()).toEqual([
      'admin-dogadjaj.form.json',
      'admin-tim.form.json',
      'predlog-tima.form.json',
      'prijava-sa-trke.form.json',
      'unos-rezultata.form.json',
    ])

    for (const { what, fields } of forms) {
      const link = must(
        fields.find((one) => one.name === 'link'),
        `the link field of ${what}`,
      )

      expect(link.pattern, `${what} does not ask for the shape of an address`).toBe(
        OUTSIDE_ADDRESS.source,
      )
      /* And a ceiling, because a field with none is a column with none the day the
         store arrives. Measured: two million characters passed both forms. */
      expect(link.maxLength, `${what} takes an address of any length`).toBeGreaterThan(0)
    }
  })

  it('refuses everything a browser would read as an instruction', () => {
    /* The shapes that matter, each one an address bar would act on. `javascript:`
       in an `href` is a script running on the portal with the moderator's session
       around it; React 19 happens to refuse that one itself, which is a second
       lock on a door this portal is meant to lock for itself. */
    for (const said of [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      ' javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      '//zlo.example/rezultati',
      '/administracija/moderatori',
      'https:/primer.rs/ok',
      /* And the one an anchored pattern is for: read to the first line break this
         is `primer.rs`, and a browser resolves the whole of it to `zlo.example`. */
      'https://primer.rs\n@zlo.example/p',
      /* The same trick with something that is not a blank at all. `\s` does not
         cover these, and every one of them splits a host exactly as a line break
         does: measured with `new URL`, each resolves to `zlo.example`. Built rather
         than written out, because a control character in a source file is a
         character nobody reading it can see.

         The last seven were found by a round on 23.08.2026, over a rule that named
         six by hand and called them „the characters that split a host". They are
         here so the next hand-written list fails rather than passes: measured, each
         of the seven was accepted while the six were refused. */
      `https://primer.rs${String.fromCharCode(0)}@zlo.example/p`,
      `https://primer.rs${String.fromCharCode(1)}@zlo.example/p`,
      `https://primer.rs${String.fromCharCode(31)}@zlo.example/p`,
      `https://primer.rs${String.fromCharCode(127)}@zlo.example/p`,
      'https://primer.rs\u200b@zlo.example/p',
      'https://primer.rs\u2060@zlo.example/p',
      `https://primer.rs${String.fromCharCode(133)}@zlo.example/p`,
      'https://primer.rs\u00ad@zlo.example/p',
      'https://primer.rs\u180e@zlo.example/p',
      'https://primer.rs\u200c@zlo.example/p',
      'https://primer.rs\u200e@zlo.example/p',
      'https://primer.rs\u202e@zlo.example/p',
      'https://primer.rs\u2066@zlo.example/p',
      /* And the one the anchor is for, which nothing else here refuses. U+00A0 is a
         blank as far as `\s` is concerned, so `[^\s]+` stops in front of it and the
         address ends there; it is **not** `Cc` or `Cf`, so `INVISIBLE` never sees
         it. Without `$` the shape would match the part in front of the blank and the
         whole value would be handed to a browser, which resolves it to
         `zlo.example`. Measured on 23.08.2026: the case the comment above names, a
         line break, is refused by `INVISIBLE` rather than by the anchor, so the
         anchor was written and measured by nothing. */
      'https://primer.rs\u00a0@zlo.example/p',
    ]) {
      expect(outsideLink(said), `${said} was accepted as an address`).toBeUndefined()
    }

    expect(outsideLink('https://primer.rs/rezultati/2026')).toBe(
      'https://primer.rs/rezultati/2026',
    )
    expect(outsideLink('HTTPS://primer.rs/ok'), 'the scheme is read as written')
      .toBeUndefined()
  })

  it('names the host a browser would open, and nothing where there is none', () => {
    /* What the moderator's queue draws beside the name. Read through `new URL`
       rather than off the text, because `@` ends the user part of an address and a
       host read by eye is the trick this is drawn against. */
    expect(outsideHost('https://primer.rs@zlo.example/p')).toBe('zlo.example')
    expect(outsideHost('https://primer.rs:8443/rezultati')).toBe('primer.rs:8443')
    /* Not an address at all, so there is nothing to name. */
    expect(outsideHost('javascript:alert(1)')).toBeUndefined()
    /* And a shape this pattern lets through which a browser still refuses: an
       unclosed IPv6 authority. Nothing to draw, and nothing to say beyond that. */
    expect(outsideHost('https://[::1')).toBeUndefined()
  })

  it('draws no link where it can name no host, because those were two questions', () => {
    /* The two used to be asked separately and could disagree, and the moderator
       paid for it: the pattern accepts anything without a blank in it and a
       browser accepts rather less, so `https://[::1` was a link the queue drew
       and a host it could not name. What the moderator then saw was the name the
       member typed, live and pressable, with an empty box beside it where the
       host belongs, which is the very state this pair exists to prevent.

       Both directions, because either alone would pass on a function that
       answered nothing at all. */
    /* Both of them refused by the reading and not by the pattern, which is what
       this case is about: `https://` is refused by the pattern and would pass this
       whether the two functions agree or not. Measured by a review on 28.08.2026,
       which is how it was found in the first version of this. */
    for (const said of ['https://[::1', 'https://primer.rs:99999/r']) {
      expect(outsideLink(said), `${said} was drawn as a link`).toBeUndefined()
      expect(outsideHost(said), `${said} was given a host`).toBeUndefined()
    }

    for (const said of ['https://primer.rs/rezultati/2026', 'https://primer.rs:8443/r']) {
      expect(outsideLink(said), `${said} was refused`).toBe(said)
      expect(outsideHost(said), `${said} was given no host`).not.toBeUndefined()
    }
  })
})

/**
 * One run waiting in the queue, carrying whatever address is handed here.
 *
 * Answered by the server rather than sent through the form, which is the whole point: the
 * form refuses these, and what is being asked is what the screen does with a value that
 * reached the server by another road. Until R1 of the results flows it was written straight
 * into the session, which is where the queue read it from then.
 */
function aRunWith(link: string, body = ''): ServedPendingItem {
  return {
    queue: 'results',
    id: 801,
    kind: '',
    date: '2026-05-12',
    memberNumber: ME,
    who: 'Probni Član',
    subject: 'Probna trka',
    subjectId: '',
    body,
    city: '',
    country: '',
    photoId: null,
    crop: null,
    rating: NO_RATING,
    raceId: 21,
    raceDate: '2026-05-10',
    raceKind: 'length',
    distanceKm: 21.1,
    ascentM: 540,
    descentM: 540,
    seconds: 6730,
    link,
    eventId: null,
    eventName: null,
    eventKind: null,
    runSentAt: null,
  }
}

/** Every server a case stood in front of the harness, taken down after it in reverse. */
const standing: (() => void)[] = []

afterEach(() => {
  for (const stop of standing.splice(0).reverse()) {
    stop()
  }
})

/**
 * THE WINDOW OF A REPORT ON THE SCREEN „DOGAĐAJI”, where a run is decided since phase 4 of that screen (the plan of 20.12.2026):
 * the queue „Rezultati” and its table are gone, and the window draws the address and the member's words among the facts of the
 * run (`EventTableWork.tsx`). Opened by „Odobri” on the row of the run, which is what opens it.
 */
const WORK_LIST = '/sr/administracija/dogadjaji?prikaz=akcija'

async function theWindowOfTheRun(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: /^Odobri prijavu: Probni Član/ }))

  return screen.findByRole('dialog', { name: /^Prijava rezultata/ })
}

describe('the window the moderator decides in', () => {
  /** The queue, with one run waiting in it. The cache is dropped first because the case
   *  that walks several addresses renders the queue once per address in one visit. */
  async function queueWith(link: string) {
    clearResourceCache()
    standing.push(
      serverThat((path, init) =>
        path === '/api/verification' && (init?.method ?? 'GET') === 'GET'
          ? new Response(JSON.stringify([aRunWith(link)]), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            })
          : null,
      ).stop,
    )
    renderAt(WORK_LIST, 'superadmin', ME)

    return within(await theWindowOfTheRun())
  }

  it('opens the address the member sent, and says nothing of this screen on the way', async () => {
    const table = await queueWith('https://primer.rs/rezultati')
    const link = table.getByRole('link', { name: /primer\.rs/ })

    expect(link).toHaveAttribute('href', 'https://primer.rs/rezultati')
    /* `noreferrer`, because the host on the other end is one the member chose and
       the address of an administrative screen is not theirs to be told. Held as
       the whole value, so dropping either word fails here. */
    expect(link).toHaveAttribute('rel', 'noreferrer noopener')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('says where the press leads, because the words of the link are not the address', async () => {
    /* The words of this link are the name of the race, which a member writes himself for
       a race the calendar does not hold. Measured on 23.08.2026, before: a result named „Zvanicni
       rezultati BTL 2026" pointing at `btl-rezultati.zlo.example` put the host
       **nowhere** in the page, not in the text, not in `title`, not in an
       `aria-label`, so a moderator reading with a screen reader heard only the name.

       `rel="noreferrer noopener"` keeps the attacker's page from learning anything,
       and it is held above; what it cannot do is tell the moderator where the press
       leads. This does.

       The host and not the whole address, and read through `new URL` rather than off
       the text, because `@` ends the user part of an address and a host read by eye
       is exactly the trick this is drawn against. */
    const table = await queueWith('https://primer.rs@zlo.example/rezultati')
    const link = table.getByRole('link', { name: /zlo\.example/ })

    /* The host, and nothing of the user part a reader's eye would take for it. The window draws the race in a fact of its own,
       so the link is the host alone (it was the name of the race and the host in the row of the old queue). */
    expect(link).toHaveTextContent('zlo.example')
    expect(link).not.toHaveTextContent('primer.rs')
  })

  it('draws a name and no link at all where what was stored is not an address', async () => {
    /* Every shape a browser would act on, each one reaching the server past the
       form. The name of the race is still drawn, because the moderator still has
       a result to decide about; what is not drawn is a way to press it. */
    for (const said of ['javascript:alert(1)', 'data:text/html,<b>x</b>', '//zlo.example/p']) {
      const table = await queueWith(said)

      expect(table.queryAllByRole('link'), `${said} was drawn as a link`).toEqual([])
      /* The race is still said, because the moderator still has a result to decide about. */
      expect(table.getAllByText(/Probna trka/).length).toBeGreaterThan(0)
      /* And the moderator is told that something was sent, which is the half that
         was missing: without it a member who attached a picture and no address
         and a member who sent an address the portal refuses draw the same row. */
      expect(table.getByText(t('review.unusableLink'))).toBeVisible()

      cleanup()
    }
  })

  it('says nothing of the sort where nothing was sent at all', async () => {
    /* The rulebook's article „Dokazi" lets a member attach a picture instead of an address, so an empty
       link is the ordinary case and not a fault. A queue that complained about it
       would be complaining about every second result. */
    const table = await queueWith('')

    expect(table.getAllByText(/Probna trka/).length).toBeGreaterThan(0)
    expect(table.queryByText(t('review.unusableLink'))).toBeNull()
  })

  it('tells the moderator when an address the form took cannot be opened', async () => {
    /* The form asks a pattern and this screen asks a browser, and the browser is
       stricter: `https://primer.rs:99999/rezultati` is a port nobody has, and the
       form takes it. Measured by a review on 28.08.2026 in that exact case: the
       queue drew the race name and nothing else, so a moderator was deciding on
       evidence they could not see had been sent.

       The address itself is not drawn, on purpose. It is a string the member
       wrote and this screen has already decided it will not hand it to a browser;
       printing it beside the name would put an unopenable address in front of
       somebody who might copy it out. */
    const table = await queueWith('https://primer.rs:99999/rezultati')

    expect(table.queryAllByRole('link')).toEqual([])
    expect(table.getByText(t('review.unusableLink'))).toBeVisible()
    expect(table.queryByText(/99999/)).toBeNull()
  })
})

/**
 * THE ADDRESSES IN THE WORDS OF THE MEMBER (PENDING 28904; PDL P9, 03.10.2026: „A u tekstu ako se
 * nalazi link, da taj link moderator moze da klikne -> Dakle prepoznavanje linka kao u opisu lige").
 *
 * <p><b>Two axes, each stood on both sides.</b> What the word IS: an address `addressesIn` accepts,
 * and a word that only looks like one (`http://`, a mailbox, an address whose host is not the host
 * that opens, every one of which the league's own text refuses). Where it stands: inside a
 * sentence, with the punctuation of the sentence around it, so the link is the address and not the
 * comma behind it. The words of a member are the one place the moderator reads text somebody else
 * typed, so a link made of a word that is not an address is the case that matters.
 */
describe('the words a member wrote beside the result', () => {
  /** The queue with one run waiting in it that carries these words, and the line they are drawn on. */
  async function said(body: string) {
    clearResourceCache()
    standing.push(
      serverThat((path, init) =>
        path === '/api/verification' && (init?.method ?? 'GET') === 'GET'
          ? new Response(JSON.stringify([aRunWith('', body)]), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            })
          : null,
      ).stop,
    )
    renderAt(WORK_LIST, 'superadmin', ME)

    const window = await theWindowOfTheRun()

    return { line: window.querySelector<HTMLElement>('.review__said') }
  }

  it('draws an address in them as a link the moderator may press, and every other word as it was typed', async () => {
    const body = 'Sat se zaustavio na 12. km, snimak je na www.primer.rs/trka, pa i https://primer.rs/gpx.'
    const { line } = await said(body)
    const words = within(must(line, 'the line of his words'))
    const links = words.getAllByRole('link')

    expect(links.map((one) => one.getAttribute('href'))).toEqual([
      'https://www.primer.rs/trka',
      'https://primer.rs/gpx',
    ])
    /* The address as it was typed for its words, so the host is visible, and nothing but the
       address: the full stop that closes the sentence is outside the link. */
    expect(links.map((one) => one.textContent)).toEqual(['www.primer.rs/trka', 'https://primer.rs/gpx'])

    for (const link of links) {
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noreferrer noopener')
    }

    /* And the text of what is drawn is the text that was sent, character for character. */
    expect(must(line, 'the line of his words').textContent).toBe(body)
  })

  it('draws a word that only looks like an address as the word it is', async () => {
    /* A browser opens `zlo.example` for the first and the league's own text refuses all of them
       (`pages/league/addressesIn.ts`), so a moderator is never given a link to one host written
       as another. `http://` and a mailbox are not the owner's two forms. */
    const looks = [
      'http://primer.rs/trka',
      'ime@www.primer.rs',
      'pogledaj:www.primer.rs',
      'primer.rs/trka',
      ...MISLEADING.map((one) => one.typed),
    ]
    const body = `Pogledaj ${looks.join(' i ')} hvala`
    const { line } = await said(body)

    expect(MISLEADING.length, 'no misleading address to measure').toBeGreaterThan(10)
    expect(within(must(line, 'the line of his words')).queryAllByRole('link')).toEqual([])
    expect(must(line, 'the line of his words').textContent).toBe(body)
  })

  it('draws a line with no address in it as one piece of text, and no line at all where he wrote nothing', async () => {
    const { line } = await said('Startni broj 214, sat je stao.')

    expect(must(line, 'the line of his words').textContent).toBe('Startni broj 214, sat je stao.')
    expect(within(must(line, 'the line of his words')).queryAllByRole('link')).toEqual([])

    cleanup()

    const empty = await said('')

    expect(empty.line).toBeNull()
  })
})

/**
 * WHAT THE ROW OF THE OLD QUEUE SAID OF A RUN BESIDES, CARRIED INTO THE WINDOW in phase 4 of „Događaji” (the plan of 20.12.2026):
 * the town the member wrote, in its own direction and with its country (owner, 10.10.2026: „moderator u redu vidi mesto koje je
 * član upisao”), and that he sent it as a run of an unscored race (PDL, 15.11.2026). Both stated and both left out, so a window
 * that drew either always, or never, is told here.
 */
describe('the window of a run, besides the address and the words', () => {
  async function windowOf(over: Partial<ServedPendingItem>) {
    clearResourceCache()
    standing.push(
      serverThat((path, init) =>
        path === '/api/verification' && (init?.method ?? 'GET') === 'GET'
          ? new Response(JSON.stringify([{ ...aRunWith(''), ...over }]), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            })
          : null,
      ).stop,
    )
    renderAt(WORK_LIST, 'superadmin', ME)

    return within(await theWindowOfTheRun())
  }

  it('says the town the member wrote, with its country, and that the race is unscored', async () => {
    const window = await windowOf({ city: 'Pirot', country: 'RS', eventKind: 'unscored' })

    expect(window.getByText('Mesto')).toBeVisible()
    expect(must(window.getByText('Pirot').closest('dd'), 'the fact of the town').textContent).toBe('Pirot (Srbija)')
    expect(window.getByText('Pirot').tagName).toBe('BDI')
    expect(window.getByText('Vrsta događaja')).toBeVisible()
    expect(window.getByText('Nebodovana trka')).toBeVisible()
  })

  it('says the town alone where the member named no country', async () => {
    const window = await windowOf({ city: 'Struga', country: '' })

    expect(must(window.getByText('Struga').closest('dd'), 'the fact of the town').textContent).toBe('Struga')
  })

  it('says neither where the run names no town and is of a scored race', async () => {
    const window = await windowOf({ city: '', country: '', eventKind: 'race' })

    expect(window.queryByText('Mesto')).toBeNull()
    expect(window.queryByText('Nebodovana trka')).toBeNull()
  })
})
