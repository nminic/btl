import { act, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import en from '../i18n/en.json'
import sr from '../i18n/sr.json'
import { must } from '../test/at'
import { renderAt } from '../test/render'
import { setupUser } from '../test/user'
import { applyHead, SITE_ORIGIN } from './head'
import { PageMeta } from './PageMeta'

const LEAGUE = 'Balkanska trkačka liga'

function content(attribute: 'name' | 'property', key: string): string | null {
  const tag = document.head.querySelector(`meta[${attribute}="${key}"]`)

  return tag === null ? null : tag.getAttribute('content')
}

function href(rel: string, hreflang?: string): string | null {
  const selector =
    hreflang === undefined ? `link[rel="${rel}"]` : `link[rel="${rel}"][hreflang="${hreflang}"]`
  const tag = document.head.querySelector(selector)

  return tag === null ? null : tag.getAttribute('href')
}

describe('the name of a page', () => {
  it('gives the home page the league and its slogan, and never the word "Naslovna"', async () => {
    renderAt('/sr')

    await waitFor(() => expect(document.title).toBe('Balkanska trkačka liga - svaka trka se broji!'))
    expect(document.title).not.toContain('Naslovna')
  })

  it('names a screen from the navigation more fully than the navigation does', async () => {
    renderAt('/sr/kalendar')

    // "Kalendar" alone is enough inside the navigation, where the rest of the
    // portal is the context. A browser tab and a search result have no context.
    /* Whole, with the year of the season shown and no name of the League after it: „BTL kalendar trka 2027 - to je pun
       naslov" (owner, 27.12.2026). The heading on the screen carries no year. */
    await waitFor(() => expect(document.title).toBe('BTL kalendar trka 2027'))
    expect(content('property', 'og:title')).toBe('BTL kalendar trka 2027')
    await screen.findByRole('heading', { level: 1, name: sr.calendar.title })
    expect(sr.seo.calendar.title).not.toBe(sr.nav.calendar)
  })

  it('lands on the front page when the address is not one, and says so in the tab', async () => {
    // The address is gone rather than named (owner, 30.07.2026), so the tab ends
    // up saying what the front page says.
    renderAt('/sr/ovoga-nema')

    await waitFor(() => expect(document.title).toBe('Balkanska trkačka liga - svaka trka se broji!'))
  })

  it('carries the person on a competitor profile, not "Ove strane nema"', async () => {
    renderAt('/sr/takmicar/000007')

    await waitFor(() =>
      expect(document.title).toBe(`Strahinja Vukićević, Banja Luka · ${LEAGUE}`),
    )
    expect(content('name', 'description')).toContain('Strahinja Vukićević')
  })

  it('carries the event, its days and its town, and nothing after them', async () => {
    renderAt('/sr/kalendar/podgoricka-desetka-2027')

    await waitFor(() =>
      expect(document.title).toBe('Podgorička desetka 2027, 30. januar, Čačak'),
    )
    expect(content('property', 'og:title')).toBe('Podgorička desetka 2027, 30. januar, Čačak')
    expect(content('name', 'description')).toMatch(/^Čačak, 30\. januar 2027\./)
  })

  it('carries the team', async () => {
    renderAt('/sr/tim/dunavski-trkaci')

    await waitFor(() => expect(document.title).toBe(`Dunavski trkači, Novi Sad · ${LEAGUE}`))
  })

  it('carries the competition', async () => {
    renderAt('/sr/liga/runtrace-2027')

    await waitFor(() => expect(document.title).toBe(`RunTrace liga 2027 · ${LEAGUE}`))
  })

  it('keeps a record it cannot find out of the name', async () => {
    renderAt('/sr/tim/nepostojeci')

    // The address exists even when the record does not, so it keeps the name of
    // the address rather than falling back to "Ove strane nema".
    await waitFor(() => expect(document.title).toBe(`${sr.seo.team.title} · ${LEAGUE}`))
  })

  it('gives the page its own name back on the way out of a record', async () => {
    const { router } = renderAt('/sr/tim/dunavski-trkaci')

    await waitFor(() => expect(document.title).toContain('Dunavski trkači'))
    await router.navigate('/sr/timovi')

    await waitFor(() => expect(document.title).toBe(`${sr.seo.teams.title} · ${LEAGUE}`))
  })

  /* „MOJ PROFIL" NAMES NO PAGE OF ITS OWN since 16.11.2026 (owner, PDL P11, „Moj profil vodi na javnu
     adresu člana”): it leads a member on to his public profile, and the tab there is the one his profile
     has for everybody, his name. It kept the member area's own name until that day, when the profile was
     drawn at that address too. */
  it('names the member on his profile when he arrives by „Moj profil", and not the member area', async () => {
    const { router } = renderAt('/sr/moj-profil', 'competitor', '000007')

    await screen.findByRole('heading', { level: 1, name: /Strahinja Vukićević/ })
    await waitFor(() => expect(router.state.location.pathname).toBe('/sr/takmicar/000007-strahinja-vukicevic'))
    await waitFor(() => expect(document.title).toContain('Strahinja Vukićević'))

    /* And it stays that: given a turn of the loop, a name declared later has arrived if it is coming. */
    await act(async () => {
      await new Promise((settled) => {
        setTimeout(settled, 0)
      })
    })

    expect(document.title).toContain('Strahinja Vukićević')
    expect(document.title).not.toContain(sr.seo.myProfile.title)
  })

  it('never puts the subject or the body of a message in the name (PDL P23)', async () => {
    /* A message the SERVER kept (`test/mock/inbox.json`, row 41), since 28.09.2026. This
       opened a seeded record until that day; PDL 34 („NECU MOCK PODATKE NIGDE", owner) took
       the seed out of the bundle, and what the tab may say about a message did not move. */
    renderAt('/sr/poruke/41', 'competitor', '000007')

    await screen.findByRole('heading', { level: 1, name: 'Fotografija je prihvaćena' })
    await waitFor(() => expect(document.title).toBe(`${sr.seo.message.title} · ${LEAGUE}`))
    expect(document.title).not.toContain('Fotografija')
    expect(content('name', 'description')).not.toContain('Tvoja profilna fotografija')
  })
})

describe('the description of a page', () => {
  it('says what the screen is for, in words the title does not repeat', async () => {
    renderAt('/sr/kalendar')

    await waitFor(() => expect(content('name', 'description')).toBe(sr.seo.calendar.description))
    expect(content('name', 'description')).not.toBe(document.title)
  })

  it('follows the screen from one address to the next', async () => {
    const user = setupUser()
    renderAt('/sr')

    await waitFor(() => expect(content('name', 'description')).toBe(sr.seo.home.description))
    await user.click(screen.getByRole('link', { name: sr.nav.calendar }))

    await waitFor(() => expect(content('name', 'description')).toBe(sr.seo.calendar.description))
  })
})

describe('the address of a page', () => {
  it.each([
    ['/sr/registracija/7f07b38ff7ee7543', 'sr'],
    ['/en/registracija/7f07b38ff7ee7543', 'en'],
  ])('names %s as the registration page, without the code', async (address, locale) => {
    /* The code is not part of the page (derived 25.10.2026 from the owner's decision of
       22.10.2026, PDL): the canonical link, both alternates and `og:url` name the registration page,
       which is what the old `?preporuka=` link has always named. Read after the tab has the
       registration page's name, so a tag left by an earlier case cannot answer for this one. */
    renderAt(address)

    const words = locale === 'sr' ? sr : en

    /* Each wait ends before the case's own clock does, so a page that names itself otherwise fails
       on the assertion and not on the clock (`btl/CLAUDE.md`, section 25). */
    await waitFor(() => expect(document.title.startsWith(words.seo.register.title)).toBe(true), {
      timeout: 2000,
    })
    await waitFor(() => expect(href('canonical')).toBe(`${SITE_ORIGIN}/${locale}/registracija`), {
      timeout: 2000,
    })
    expect(href('alternate', 'sr')).toBe(`${SITE_ORIGIN}/sr/registracija`)
    expect(href('alternate', 'en')).toBe(`${SITE_ORIGIN}/en/registracija`)
    expect(href('alternate', 'x-default')).toBe(`${SITE_ORIGIN}/sr/registracija`)
    expect(content('property', 'og:url')).toBe(`${SITE_ORIGIN}/${locale}/registracija`)
    expect(document.head.innerHTML).not.toContain('7f07b38ff7ee7543')
  })

  it('declares itself canonical, and offers the languages that have words', async () => {
    renderAt('/sr/kalendar')

    await waitFor(() => expect(href('canonical')).toBe(`${SITE_ORIGIN}/sr/kalendar`))
    expect(href('alternate', 'sr')).toBe(`${SITE_ORIGIN}/sr/kalendar`)
    expect(href('alternate', 'x-default')).toBe(`${SITE_ORIGIN}/sr/kalendar`)

    /* And English, since 26.09.2026: it has a dictionary of its own, so /en is a page
       of its own and is announced as one. Until that day it was not, and announcing it
       then would have handed a search engine the same Serbian text under two sets of
       addresses and an English reader a page they could not read either way. What
       decides is not the list of locales but whether the words differ
       (`head.ts`, `dictionaryLocale`), which is why this test could be left to say the
       opposite of what it says today without either half being rewritten. */
    expect(href('alternate', 'en')).toBe(`${SITE_ORIGIN}/en/kalendar`)
  })

  it('moves a profile opened by number alone to the one address, and names it', async () => {
    /* The centre of PDL P11, and nothing measured it: a review replaced the
       condition on the profile's redirect with `if (false)` and all 1912 tests
       stayed green.
     *
       Both halves are here, because they are one promise. The reader is moved,
       so what they share afterwards is the canonical address; and the canonical
       link says the same thing to a search engine. What the query carries is
       left alone by both: it never was part of the address. */
    const { router } = renderAt('/sr/takmicar/000007?sezona=2019')

    await screen.findByRole('heading', { level: 1, name: /Strahinja Vukićević/ })

    expect(router.state.location.pathname).toBe('/sr/takmicar/000007-strahinja-vukicevic')
    expect(router.state.location.search).toBe('?sezona=2019')

    await waitFor(() =>
      expect(href('canonical')).toBe(`${SITE_ORIGIN}/sr/takmicar/000007-strahinja-vukicevic`),
    )
  })

  it('replaces the address rather than stacking one on top of it', async () => {
    /* PDL P11: the reader is moved „u mestu". Without `replace` the old address
       stays in the history, so Back returns to it and it redirects again at
       once: a loop the reader cannot get out of by going back. Nothing held it;
       taking `replace` off either screen passed the whole suite. */
    const { router } = renderAt('/sr/takmicar/000007')

    await screen.findByRole('heading', { level: 1, name: /Strahinja Vukićević/ })

    /* One entry, not two: the address arrived at replaced the one typed. */
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('moves the trophies of one person the same way, keeping the tail', async () => {
    const { router } = renderAt('/sr/takmicar/000007/priznanja')

    await screen.findByRole('heading', { level: 1, name: /Strahinja Vukićević/ })

    expect(router.state.location.pathname).toBe(
      '/sr/takmicar/000007-strahinja-vukicevic/priznanja',
    )

    await waitFor(() =>
      expect(href('canonical')).toBe(
        `${SITE_ORIGIN}/sr/takmicar/000007-strahinja-vukicevic/priznanja`,
      ),
    )
  })

  it.each([
    ['/sr/kalendar/', 'a slash on the end'],
    ['/sr/KALENDAR', 'the section in capitals'],
    ['/sr/Kalendar/', 'both at once'],
    /* Two slashes, because one `+` in the pattern is what tells them apart from
       one, and nothing held it: `/\/+$/` written as `/\/$/` passed the whole
       suite, and on this address the calendar then titled itself „Događaj iz
       kalendara" again. */
    ['/sr/kalendar//', 'two slashes on the end'],
  ])('names one canonical address for %s, %s', async (address) => {
    /* A path is case sensitive and a trailing slash is a different path, so these
       are three addresses for one page. Left alone, each of them told a search
       engine „I am the original", which is the one thing a canonical link exists
       to prevent (owner, 16.08.2026: do what everybody else does).
     *
       The reader is not moved: they typed it, they get the page they asked for at
       the address they asked for. Only the link that names the original is
       tidied, and it is tidied for every screen at once (app/head.ts), not for
       the two that used to do it for themselves. */
    renderAt(address)

    await waitFor(() => expect(href('canonical')).toBe(`${SITE_ORIGIN}/sr/kalendar`))

    /* And the same address under the same name everywhere else on the page. The
       router matches without regard to case, so this really is the calendar and
       not a miss; while only the canonical link was tidied, the page named
       /sr/kalendar as the original and then titled itself „Ove strane nema". */
    expect(document.title).toBe('BTL kalendar trka 2027')
    expect(content('name', 'description')).toBe(sr.seo.calendar.description)
    /* `calendar.title` and not `nav.calendar`: the two happen to be the same word
       today, and this is the one the screen's own heading is drawn from
       (pages/calendar/Calendar.tsx). Held to the wrong one, a rename of either
       would fail this test for a reason that has nothing to do with addresses. */
    await screen.findByRole('heading', { level: 1, name: sr.calendar.title })
    /* And what a screen reader is told the page is now, which is the wording from
       the navigation. It comes from a second lookup off the same path
       (`ROUTES.find` in app/useRouteChrome.ts), and that half of the
       normalisation was not measured: taken back out, the whole suite passed and
       the announcement said „BTL kalendar" instead of „Kalendar". */
    expect(await screen.findByRole('status')).toHaveTextContent(sr.nav.calendar)
  })

  it('lets the English branch be its own page, now that it has its own words', async () => {
    renderAt('/en/kalendar')

    /* Still the address of the language the text is written in rather than the address
       being read, and since 26.09.2026 those are the same thing here: English has a
       dictionary, so /en is not one page competing with itself but a second page. The
       rule in `head.ts` did not change; its answer did. */
    await waitFor(() => expect(href('canonical')).toBe(`${SITE_ORIGIN}/en/kalendar`))
    expect(href('alternate', 'sr')).toBe(`${SITE_ORIGIN}/sr/kalendar`)
    expect(href('alternate', 'en')).toBe(`${SITE_ORIGIN}/en/kalendar`)
    // A link shared off /en gathers its shares on the English address, not the Serbian.
    expect(content('property', 'og:url')).toBe(`${SITE_ORIGIN}/en/kalendar`)
    // And what the text is written in, which is the whole reason the two parted.
    expect(content('property', 'og:locale')).toBe('en_GB')
    /* The Serbian branch is untouched by that, and this is here so that a change which
       simply made every page answer „en" could not pass. */
    expect(href('alternate', 'x-default')).toBe(`${SITE_ORIGIN}/sr/kalendar`)
  })

  it('follows the language switch', async () => {
    const user = setupUser()
    renderAt('/sr/top-liste')

    await waitFor(() => expect(href('canonical')).toBe(`${SITE_ORIGIN}/sr/top-liste`))

    await user.click(screen.getByRole('button', { name: 'Jezik, SR' }))
    await user.click(screen.getByRole('option', { name: 'English' }))

    /* The canonical follows the switch, because there are English words now. Before
       26.09.2026 it deliberately did not, the English address being the Serbian page;
       what makes this move is `head.ts` reading whether the words differ, not the
       address. */
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'English' })).toHaveAttribute(
        'aria-selected',
        'true',
      ),
    )
    await waitFor(() => expect(href('canonical')).toBe(`${SITE_ORIGIN}/en/top-liste`))
  })

  it('leaves the home page without a path of its own', async () => {
    renderAt('/sr')

    await waitFor(() => expect(href('canonical')).toBe(`${SITE_ORIGIN}/sr`))
  })

  it('keeps a filter out of the canonical address, and carries the name', async () => {
    renderAt('/sr/takmicar/000007?sezona=2027')

    /* Waited on the record rather than on the address. The profile declares its
       own canonical once it knows whose it is (PDL P11: one address, and it
       carries the name), and until then the head holds the address being read.
       Asked without waiting, `waitFor` catches that first state and passes: the
       old form of this test passed against both answers, which is the same as
       passing against none. */
    await screen.findByRole('heading', { level: 1, name: 'Strahinja Vukićević' })

    // A filtered profile is the same page as the unfiltered one; two addresses
    // for it would be one page competing with itself.
    await waitFor(() =>
      expect(href('canonical')).toBe(`${SITE_ORIGIN}/sr/takmicar/000007-strahinja-vukicevic`),
    )
  })
})

describe('what a shared link shows', () => {
  it('carries the name, the sentence and the name of the site', async () => {
    renderAt('/sr/takmicar/000007')

    /* The record first, for the same reason as above: the address a link shares
       is the one the profile declares once it knows whose it is. */
    await screen.findByRole('heading', { level: 1, name: 'Strahinja Vukićević' })

    /* The title of the shared link is the owner's sentence and not the tab's (PDL P11,
       15.11.2026: „boldovan naslov treba da glasi Nikola Minić u Balkanskoj trkačkoj ligi"), and
       it is the sentence the server sends for this address too (CompetitorPreviewApi).
       Waited on through the tab, which the same effect writes in the same breath: a shared title
       that never comes then fails on its own sentence at once, and never on the clock of the case
       (btl/CLAUDE.md, section 25). */
    await waitFor(() => expect(document.title).toBe(`Strahinja Vukićević, Banja Luka · ${LEAGUE}`))
    expect(content('property', 'og:title')).toBe('Strahinja Vukićević u Balkanskoj trkačkoj ligi')
    expect(content('property', 'og:description')).toBe(content('name', 'description'))
    expect(content('property', 'og:site_name')).toBe(LEAGUE)
    /* Waited on, like the canonical it mirrors: the address a profile shares is
       declared when the record arrives, one render after the title. */
    await waitFor(() =>
      expect(content('property', 'og:url')).toBe(
        `${SITE_ORIGIN}/sr/takmicar/000007-strahinja-vukicevic`,
      ),
    )
    expect(content('name', 'twitter:title')).toBe('Strahinja Vukićević u Balkanskoj trkačkoj ligi')
    expect(content('name', 'twitter:description')).toBe(content('name', 'description'))
  })

  it('titles the shared profile in English on the English address', async () => {
    renderAt('/en/takmicar/000007')

    await screen.findByRole('heading', { level: 1, name: 'Strahinja Vukićević' })
    await waitFor(() => expect(document.title).toContain('Strahinja Vukićević, Banja Luka'))
    expect(content('property', 'og:title')).toBe(
      en.seo.competitor.shareTitle.replace('{name}', 'Strahinja Vukićević'),
    )
    expect(content('name', 'twitter:title')).toBe(content('property', 'og:title'))
  })

  it('titles every other shared page as its tab, the record of a team included', async () => {
    /* Only the profile names a title of its own, so a page that names none, and a record that
       names none, share the tab's: the title one page declares does not stay behind on the next. */
    const { router } = renderAt('/sr/takmicar/000007')

    await waitFor(() => expect(document.title).toBe(`Strahinja Vukićević, Banja Luka · ${LEAGUE}`))
    expect(content('property', 'og:title')).toBe('Strahinja Vukićević u Balkanskoj trkačkoj ligi')

    await router.navigate('/sr/tim/dunavski-trkaci')

    await waitFor(() => expect(document.title).toBe(`Dunavski trkači, Novi Sad · ${LEAGUE}`))
    expect(content('property', 'og:title')).toBe(document.title)
    expect(content('name', 'twitter:title')).toBe(document.title)
  })
})

describe('PageMeta', () => {
  it('refuses to work outside the shell that writes the head', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(() => render(<PageMeta title="Naslov" description="Opis" />)).toThrow(
      'PageMeta must be used inside PageMetaContext',
    )

    logged.mockRestore()
  })
})

describe('a competition, which is one page and one address', () => {
  it('names itself by the record it is showing', async () => {
    /* It was two addresses until 07.09.2026, and both were indexable, so each had to name itself
       apart from the other or a search engine would meet one title over two pages. The parts
       collapsed into one when the owner took the terms, the prizes and the events off this page
       („a ni dugme rezultati jer se odmah prikazuju rezultati"), and the second address went with
       them rather than being kept as an alias: two addresses for one page is what the portal
       refuses everywhere else (P11).

       Waited for rather than read straight away: until the record arrives the address shows its
       own generic name, and reading too early would pass on a page that never names the record at
       all. */
    renderAt('/sr/liga/brdska-2019')

    await waitFor(() => {
      expect(document.title).toContain('Brdska liga 2019')
    })

    expect(
      document.querySelector('meta[name="description"]')?.getAttribute('content'),
    ).toContain('Brdska liga 2019')
  })
})

/** Every text under `seo` whose name says it is a description, wherever it sits:
 *  `description` on a screen, `recordDescription` and its like on the screens
 *  named after one record. Paired with the path it was found at, so a failure
 *  says which one. */
function descriptions(): [string, string][] {
  return Object.entries(sr.seo).flatMap(([screen, entry]) =>
    Object.entries(entry)
      .filter(([key, text]) => key.toLowerCase().includes('description') && typeof text === 'string')
      .map(([key, text]): [string, string] => [`${screen}.${key}`, String(text)]),
  )
}

describe('the titles as a set, rather than one at a time', () => {
  /* Every screen is named in one dictionary and each name was chosen against
     the screen it belongs to. What nobody checks that way is the set: two
     screens can be given the same name months apart and each reads fine on its
     own, while a search engine is handed two pages that claim to be the same
     one and keeps whichever it likes. */
  it('gives no two screens the same name', () => {
    const titles = Object.entries(sr.seo).map(([key, entry]) => [key, entry.title] as const)
    const seen = new Map<string, string>()
    const clashes: string[] = []

    for (const [key, title] of titles) {
      const first = seen.get(title)

      if (first === undefined) {
        seen.set(title, key)
      } else {
        clashes.push(`${first} i ${key}: "${title}"`)
      }
    }

    expect(clashes).toEqual([])
  })

  it('gives no two screens the same description either', () => {
    const seen = new Set<string>()
    const clashes: string[] = []

    for (const [key, entry] of Object.entries(sr.seo)) {
      if (seen.has(entry.description)) {
        clashes.push(key)
      }

      seen.add(entry.description)
    }

    expect(clashes).toEqual([])
  })

  it('keeps every description short enough to be shown whole', () => {
    /* A search result shows about a hundred and sixty characters and cuts the
       rest mid-word. The limit is written in the type of PageHead; nothing had
       ever measured against it.

       Every description under `seo`, not only the ones called `description`. The
       screens that are named after a record carry `recordDescription`, and those
       are the ones a long name is interpolated into, so they are the ones nearest
       the limit rather than the ones furthest from it. */
    /* Measured with something in the gaps. A description with `{name}` in it is
       shortest exactly where nothing has been put in it yet, and the screens
       that are named after a record are the ones a long name is interpolated
       into. Forty characters is longer than any name in the data and shorter
       than a name nobody would enter. */
    const long = 'x'.repeat(40)
    const tooLong = descriptions()
      .map(([where, text]): [string, string] => [where, text.replace(/\{\w+\}/g, long)])
      .filter(([, text]) => text.length > 160)

    expect(tooLong).toEqual([])
  })

  it('has descriptions under every one of those names, so the sweep is not empty', () => {
    expect(descriptions().length).toBeGreaterThan(Object.keys(sr.seo).length)
  })
})

describe('the title in index.html', () => {
  /* The one title that is not applied by applyHead. It is what a search engine
     and a link preview see before any script has run, and what somebody with
     scripting off sees for good, so it has to be the front page's own title
     word for word. Nothing held it there: sr.json could be edited and the file
     would go on claiming last month's title, on the one page the portal most
     wants found. */
  const html = readFileSync(join(process.cwd(), 'index.html'), 'utf-8')

  const held = (pattern: RegExp, what: string) =>
    must(pattern.exec(html), `${what} u index.html`)[1]

  it('is the front page title as the portal itself writes it', () => {
    /* Measured through applyHead rather than against the dictionary entry.
       applyHead adds the name of the league unless the title already begins
       with it, and today the front page title does, so the two happen to be the
       same string. Comparing against the entry would let somebody rename the
       front page to "Početna", copy that into this file, and go green while the
       browser shows "Početna" before the scripts run and "Početna · Balkanska
       trkačka liga" after. */
    applyHead({
      title: sr.seo.home.title,
      description: sr.seo.home.description,
      siteName: sr.app.name,
      path: '',
      textLocale: 'sr',
    })

    const written = document.title

    expect(held(/<title>([^<]*)<\/title>/, 'naslov')).toBe(written)
    expect(held(/<meta\s+property="og:title"\s+content="([^"]*)"/, 'og:title')).toBe(written)
    expect(held(/<meta\s+name="twitter:title"\s+content="([^"]*)"/, 'twitter:title')).toBe(written)
  })

  it('carries the front page description, the same three times over', () => {
    expect(held(/<meta\s+name="description"\s+content="([^"]*)"/, 'opis')).toBe(
      sr.seo.home.description,
    )
    expect(held(/<meta\s+property="og:description"\s+content="([^"]*)"/, 'og:description')).toBe(
      sr.seo.home.description,
    )
    expect(held(/<meta\s+name="twitter:description"\s+content="([^"]*)"/, 'twitter:description')).toBe(
      sr.seo.home.description,
    )
  })
})
