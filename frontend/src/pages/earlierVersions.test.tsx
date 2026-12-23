import { cleanup, configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache } from '../data/client'
import type { PageDays, StaticPage } from '../data/types'
import { must } from '../test/at'
import { renderAt } from '../test/render'
import { serverThat, type Asked } from '../test/serverAnswers'
import { SLOW } from '../test/slow'
import { WITH_EARLIER_VERSIONS } from './earlierVersionsApi'

/**
 * WHAT A VISITOR READS OF THE VERSIONS OF A WRITTEN PAGE (the plan of 23.12.2026, accepted whole; the owner of 07.11.2026 on
 * „Poslednja izmena”: it moves whenever the words do).
 *
 * <p><b>THE DAYS ARE KEPT APART</b>: the day the text last changed, the day it changes next, the day in the text itself and
 * the day it is read on are four different days, and every page has days of its own, so a foot that took the days of
 * another page, or the wrong one of the two, says another day.
 */

vi.setConfig({ testTimeout: SLOW })
configure({ asyncUtilTimeout: SLOW / 2 })

it('waits less than a case has, so a miss is an assertion and never the clock', () => {
  expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
})

const DAY = '2027-02-10'

const page = (slug: string, title: string, body: string): StaticPage => ({
  slug,
  title,
  language: 'sr',
  sections: [
    { heading: '1. Prva', body: 'Prva sekcija.' },
    { heading: '2. Poslednja', body },
  ],
})

/* The text of the policy ends by saying its own day, as every one did before there were versions; the others do not. */
const PAGES = [
  page('politika-privatnosti', 'Politika', 'Kraj politike.\n\nPoslednja izmena: 5.11.2026.'),
  page('uslovi-koriscenja', 'Uslovi', 'Kraj uslova.'),
  page('rec-predsednika', 'Reč predsednika', 'Dobro došli.'),
  page('pravilnik', 'Pravilnik lige', 'Kraj pravilnika.'),
]

const HISTORY = [
  { number: 5, standing: 'announced', inForceFrom: '2027-03-01', replacedOn: null },
  { number: 4, standing: 'inForce', inForceFrom: '2027-01-20', replacedOn: null },
  { number: 2, standing: 'past', inForceFrom: '2027-01-05', replacedOn: '2027-01-20' },
  { number: 1, standing: 'past', inForceFrom: null, replacedOn: '2027-01-05' },
]

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

let server: { asked: Asked[]; stop: () => void } | null = null

function answering(days: PageDays[], other: (path: string) => Response | null = () => null): Asked[] {
  server = serverThat((path) => {
    const said = other(path)

    if (said !== null) {
      return said
    }

    if (path.startsWith('/api/pages?')) {
      return json(PAGES)
    }

    if (path === '/api/page-days') {
      return json(days)
    }

    return path.startsWith('/api/page-history/') ? json(HISTORY) : null
  })

  return server.asked
}

const never = PAGES.map(({ slug }): PageDays => ({ slug, lastChangedOn: null, changesOn: null }))
const changed = (slug: string, lastChangedOn: string | null, changesOn: string | null = null): PageDays[] =>
  never.map((one) => (one.slug === slug ? { slug, lastChangedOn, changesOn } : { ...one, lastChangedOn: '2027-01-31' }))

afterEach(() => {
  server?.stop()
  server = null
  clearResourceCache()
})

const at = (path: string) => renderAt(path, 'visitor', null, undefined, DAY)

describe('the foot of a written page', () => {
  it.each(['pravilnik', 'uslovi-koriscenja', 'politika-privatnosti'])(
    'has nothing in it on /%s until somebody changes the page',
    async (slug) => {
      const asked = answering(never)

      at(`/sr/${slug}`)

      await screen.findByRole('heading', { name: '2. Poslednja' })
      await waitFor(() => expect(asked.map((one) => one.path)).toContain('/api/page-days'))

      expect(screen.queryByText(/Ranije verzije/)).toBeNull()
      expect(screen.queryAllByText(/Poslednja izmena/)).toHaveLength(slug === 'politika-privatnosti' ? 1 : 0)
      expect(document.querySelector('.page-foot')).toBeNull()
      expect(document.querySelector('.page-announced')).toBeNull()
    },
  )

  it.each([
    ['pravilnik', 'Kraj pravilnika.'],
    ['uslovi-koriscenja', 'Kraj uslova.'],
  ])('says on /%s the day that page last changed, and leads to its earlier versions', async (slug, end) => {
    answering(changed(slug, '2027-01-20'))
    at(`/sr/${slug}`)

    const day = await screen.findByText('Poslednja izmena: 20.01.2027.')

    /* Under the text and not over it. */
    expect(screen.getByText(end).compareDocumentPosition(day) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    expect(screen.getByRole('link', { name: 'Ranije verzije' })).toHaveAttribute('href', `/sr/ranije-verzije/${slug}`)
    expect(document.querySelector('.page-announced')).toBeNull()
  })

  it('does not say a second day under a text that ends by saying one', async () => {
    answering(changed('politika-privatnosti', '2027-01-20'))
    at('/sr/politika-privatnosti')

    expect(await screen.findByRole('link', { name: 'Ranije verzije' })).toBeVisible()
    expect(screen.getAllByText(/Poslednja izmena/).map((one) => one.textContent)).toEqual(['Poslednja izmena: 5.11.2026.'])
  })

  it('announces a text still to come over the one in force, with a link to that very version', async () => {
    answering(changed('uslovi-koriscenja', null, '2027-03-01'))
    at('/sr/uslovi-koriscenja')

    const said = await screen.findByText(/važi nova verzija/)

    expect(said).toHaveTextContent('Od 1. marta 2027. važi nova verzija.')
    expect(said).not.toHaveTextContent('..')
    expect(await within(said).findByRole('link', { name: 'Pogledaj novu verziju' })).toHaveAttribute(
      'href',
      '/sr/ranije-verzije/uslovi-koriscenja/5',
    )
    expect(said.compareDocumentPosition(screen.getByText('Prva sekcija.')) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    /* Announced and never yet changed: no day at the foot, and the way to the versions. */
    expect(screen.queryByText(/Poslednja izmena/)).toBeNull()
    expect(screen.getByRole('link', { name: 'Ranije verzije' })).toBeVisible()
  })

  it('announces it without the link where the list of the versions cannot be read, or holds none of that day', async () => {
    for (const history of [new Response(null, { status: 500 }), json([{ ...HISTORY[0], inForceFrom: '2027-04-01' }])]) {
      const asked = answering(changed('pravilnik', null, '2027-03-01'), (path) =>
        path === '/api/page-history/pravilnik' ? history : null,
      )

      at('/sr/pravilnik')

      const said = await screen.findByText(/važi nova verzija/)

      await waitFor(() => expect(asked.map((one) => one.path)).toContain('/api/page-history/pravilnik'))
      expect(within(said).queryByRole('link')).toBeNull()

      cleanup()
      server?.stop()
      clearResourceCache()
    }
  })

  it('leaves the page as it was where its days cannot be read', async () => {
    answering([], (path) => (path === '/api/page-days' ? new Response(null, { status: 500 }) : null))
    at('/sr/pravilnik')

    expect(await screen.findByText('Kraj pravilnika.')).toBeVisible()
    expect(document.querySelector('.page-foot')).toBeNull()
  })
})

describe('the versions of a page', () => {
  it('lists every one of them, the last first, with what it is today and when it applied', async () => {
    answering(changed('pravilnik', '2027-01-20', '2027-03-01'))
    at('/sr/ranije-verzije/pravilnik')

    expect(await screen.findByRole('heading', { level: 1, name: 'Ranije verzije: Pravilnik lige' })).toBeVisible()

    const list = await screen.findByRole('list')

    expect(within(list).getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      'Verzija 5 · stupa na snagu 1. marta 2027.',
      'Verzija 4 · važi danas',
      'Verzija 2 · važila od 5. januara 2027. do 19. januara 2027.',
      'Verzija 1 · zamenjena 5. januara 2027.',
    ])
    /* The number of a version and not its place: number 3 was withdrawn and is told to nobody. */
    expect(within(list).getByRole('link', { name: 'Verzija 2' })).toHaveAttribute('href', '/sr/ranije-verzije/pravilnik/2')
    expect(screen.getByRole('link', { name: 'Pogledaj današnju stranu' })).toHaveAttribute('href', '/sr/pravilnik')
  })

  it('counts the days of one that is past up to the day before the next, and says one day as one', async () => {
    answering(changed('pravilnik', '2027-01-20'), (path) =>
      path.startsWith('/api/page-history/')
        ? json([
            { number: 5, standing: 'inForce', inForceFrom: '2027-01-20', replacedOn: null },
            { number: 4, standing: 'past', inForceFrom: '2027-01-20', replacedOn: '2027-01-20' },
            { number: 3, standing: 'past', inForceFrom: '2027-01-19', replacedOn: '2027-01-20' },
            { number: 2, standing: 'past', inForceFrom: '2026-12-30', replacedOn: '2027-01-19' },
          ])
        : null,
    )
    at('/sr/ranije-verzije/pravilnik')

    const list = await screen.findByRole('list')

    expect(within(list).getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      'Verzija 5 · važi danas',
      'Verzija 4 · zamenjena istog dana kad je stupila na snagu, 20. januara 2027.',
      'Verzija 3 · važila samo 19. januara 2027.',
      'Verzija 2 · važila od 30. decembra 2026. do 18. januara 2027.',
    ])
  })

  it('says the title of the page in the language it is written in, and its own words in that of the address', async () => {
    answering(changed('pravilnik', '2027-01-20'))
    at('/en/ranije-verzije/pravilnik')

    const heading = await screen.findByRole('heading', { level: 1, name: 'Earlier versions: Pravilnik lige' })

    expect(within(heading).getByText('Pravilnik lige')).toHaveAttribute('lang', 'sr')
    expect(heading.closest('[lang="sr"]')).toBeNull()
  })

  it('says that the list cannot be read, and asks for it again', async () => {
    let read = 0

    answering(never, (path) => {
      if (path.startsWith('/api/page-history/')) {
        read += 1

        return read === 1 ? new Response(null, { status: 500 }) : null
      }

      return path.startsWith('/api/pages?') ? new Response(null, { status: 500 }) : null
    })
    at('/sr/ranije-verzije/pravilnik')

    expect(await screen.findByText('Podaci se ne mogu učitati.')).toBeVisible()
    /* The name of the page is not known either, and the heading stands without it. */
    expect(screen.getByRole('heading', { level: 1, name: 'Ranije verzije' })).toBeVisible()

    screen.getByRole('button', { name: 'Pokušaj ponovo' }).click()

    expect(await screen.findByRole('link', { name: 'Verzija 4' })).toBeVisible()
  })

  it('has no address for the word of the president, nor for a page that is none', async () => {
    expect(WITH_EARLIER_VERSIONS).not.toContain('rec-predsednika')

    for (const path of ['rec-predsednika', 'nema-je', 'rec-predsednika/1']) {
      const asked = answering(changed('rec-predsednika', '2027-01-20'))

      at(`/sr/ranije-verzije/${path}`)

      expect(await screen.findByRole('heading', { level: 1, name: 'Ove strane nema' }), path).toBeVisible()
      expect(asked.filter((one) => /page-(history|versions)/.test(one.path))).toEqual([])

      cleanup()
      server?.stop()
    }
  })
})

describe('the text of one version', () => {
  const PRICES = [
    { heading: '1. Prva', body: 'Reči te verzije.', gallery: null },
    { heading: '2. Cene', body: 'Pre cene.\n\n[[gallery]]\n\nPosle cene.', gallery: 'prices' },
  ]
  const NOT_KEPT = 'Prikaz koji je stajao na ovom mestu nije sačuvan uz ovu verziju.'

  /** One version of the terms, answered at its own number and at no other. */
  function open(standing: string, more: object = {}, locale = 'sr') {
    const asked = answering(never, (path) =>
      path === `/api/page-versions/uslovi-koriscenja/2?lang=${locale}`
        ? json({
            number: 2,
            standing,
            inForceFrom: '2027-03-01',
            replacedOn: null,
            title: 'Uslovi te verzije',
            language: 'sr',
            sections: PRICES,
            ...more,
          })
        : null,
    )

    at(`/${locale}/ranije-verzije/uslovi-koriscenja/2`)

    return asked
  }

  it('says over an earlier one that it applies no more, and draws none of today’s prices in it', async () => {
    open('past')

    expect(await screen.findByRole('heading', { level: 1, name: 'Uslovi te verzije' })).toBeVisible()

    const over = must(screen.getByText('Verzija 2.').closest('p'), 'the sentence over the text')

    expect(over).toHaveTextContent('Verzija 2. Ovo je ranija verzija i više ne važi. Pogledaj današnju stranu')
    expect(within(over).getByRole('link')).toHaveAttribute('href', '/sr/uslovi-koriscenja')
    expect(screen.getByText('Reči te verzije.')).toBeVisible()

    const instead = must(screen.getByText(NOT_KEPT).closest('p'), 'what stands where the prices stood')

    expect(within(instead).getByRole('link')).toHaveAttribute('href', '/sr/uslovi-koriscenja')
    /* Where the prices stood: after the words before them and before the words after them. */
    expect(screen.getByText('Pre cene.').compareDocumentPosition(instead) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    expect(instead.compareDocumentPosition(screen.getByText('Posle cene.')) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    expect(screen.queryByRole('table')).toBeNull()
    await waitFor(() => expect(document.title).toContain('Verzija 2: Uslovi te verzije'))
    /* And no way back to the list of its own (owner, 05.09.2026: „Obriši sve Nazad linkove koje si pomenuo"): the browser has it. */
    expect(screen.queryByRole('link', { name: 'Ranije verzije' })).toBeNull()
  })

  it('says nothing about a drawing where an earlier version had none', async () => {
    open('past', { sections: PRICES.slice(0, 1) })

    expect(await screen.findByText('Reči te verzije.')).toBeVisible()
    expect(screen.queryByText(NOT_KEPT)).toBeNull()
  })

  it('says over the one that is announced when it begins, and draws the prices as they are', async () => {
    open('announced')

    expect(await screen.findByText(/stupa na snagu/)).toHaveTextContent(
      'Verzija 2. Ova verzija stupa na snagu 1. marta 2027. i do tada ne važi. Pogledaj današnju stranu',
    )
    expect(await screen.findByRole('table')).toBeVisible()
    expect(screen.queryByText(NOT_KEPT)).toBeNull()
  })

  it('says over the one in force that it is, and draws the prices', async () => {
    open('inForce')

    expect(await screen.findByText(/važi danas/)).toHaveTextContent('Verzija 2. Ovo je verzija koja važi danas.')
    expect(await screen.findByRole('table')).toBeVisible()
  })

  it('is asked for in the language of the address, and its words carry the language they are in', async () => {
    open('past', {}, 'en')

    expect(await screen.findByRole('heading', { level: 1, name: 'Uslovi te verzije' })).toHaveAttribute('lang', 'sr')
    expect(screen.getByRole('heading', { level: 2, name: '1. Prva' })).toHaveAttribute('lang', 'sr')
    expect(screen.getByText('Version 2.').closest('[lang="sr"]')).toBeNull()
    expect(must(screen.getByText('Reči te verzije.').closest('[lang]'), 'the language of the text')).toHaveAttribute('lang', 'sr')
    cleanup()

    /* And one that is whole in English says so over every part of it. */
    open('past', { language: 'en' }, 'en')
    expect(await screen.findByRole('heading', { level: 2, name: '1. Prva' })).toHaveAttribute('lang', 'en')
  })

  it('says there is no such page for a number nobody can see, and that it cannot be read where the read failed', async () => {
    answering(never, (path) => (path.includes('/3?') ? new Response(null, { status: 404 }) : path.includes('/4?') ? new Response(null, { status: 500 }) : null))

    at('/sr/ranije-verzije/uslovi-koriscenja/3')
    expect(await screen.findByRole('heading', { level: 1, name: 'Ove strane nema' })).toBeVisible()
    cleanup()

    at('/sr/ranije-verzije/uslovi-koriscenja/4')
    expect(await screen.findByText('Podaci se ne mogu učitati.')).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Ove strane nema' })).toBeNull()
  })
})
