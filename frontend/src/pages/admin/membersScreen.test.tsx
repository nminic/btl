import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import type { Member } from '../../data/types'
import { must } from '../../test/at'
import { matchingMedia } from '../../test/media'
import { memberRowOf as rowOf } from '../../test/memberRow'
import { asMember, person } from '../../test/plate'
import { renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'

/**
 * THE SCREEN „ČLANOVI" OF THE NEW ADMINISTRATION (owner, 28.11.2026: „Odobravam ekrane", the approved draft
 * `04-clanovi`, and O3 and O7 of the plan of administration): the bar in one row, and the row of a member in the two
 * shapes `AdminMembers.css` draws. What the stylesheet decides (which shape, how tall) is asked of Chrome
 * (`geometry/membersTable.geometry.ts`); what is asked here is what each shape SAYS, and of whom.
 *
 * **NOTHING IN THE FIXTURE IS THE ONLY ONE OF ITS KIND, AND EVERY SECOND SOURCE IS SEPARATED:**
 *
 * - **The season the line of a telephone names is the one HE holds of the season on sale**, which is neither the
 *   season the screen is read in nor the last season he holds: 2028 is on sale for everybody, Bora holds 2027 only,
 *   so a line that read the season on sale says „2028" of him and one that read his last season says „2027", where
 *   the owner's word is a dash („a bez članstva te sezone crtica", 22.10.2026).
 * - **Each row carries a category, a basis and a town of its own**, and the first row is nobody's in particular, so
 *   a line that read the first member's says the first member's words on every row.
 * - **One member asked for Viber, and he is not the first row**, so a mark drawn on everybody, on nobody, or with
 *   another number is told apart.
 */
describe('the screen of the members', () => {
  const ana = person('000009', 'Ana', 'Aktivna', { membershipBasis: 'balance', membershipSeason: 2028, gender: 'F', city: 'Niš' })
  const bora = person('000003', 'Bora', 'Bezobnove', {
    membershipBasis: undefined,
    membershipSeason: undefined,
    city: 'Skoplje',
    country: 'MK',
    category: { season: 2027, ageBand: '55+', beginner: false },
  })
  const vesna = person('000021', 'Vesna', 'Viber', {
    membershipBasis: 'feeExempt',
    membershipSeason: 2028,
    gender: 'F',
    city: 'Subotica',
    category: { season: 2027, ageBand: '24-', beginner: false },
  })
  const dule = person('000012', 'Dule', 'Džonić', { membershipBasis: 'payment', membershipSeason: 2028, city: 'Banja Luka', country: 'BA' })

  const MEMBERS: Member[] = [
    asMember(ana, {
      seasonOnSale: 2028,
      seasons: [
        { season: 2027, basis: 'payment', ranked: true },
        { season: 2028, basis: 'balance', ranked: true },
      ],
    }),
    asMember(bora, { seasonOnSale: 2028, seasons: [{ season: 2027, basis: 'payment', ranked: true }] }),
    asMember(vesna, { seasonOnSale: 2028, seasons: [{ season: 2028, basis: 'feeExempt', ranked: true }], viberPhone: '+381 64 765 4321' }),
    asMember(dule, { active: false, seasonOnSale: 2028, seasons: [{ season: 2028, basis: 'payment', ranked: true }] }),
  ]

  const PUBLIC = [bora, ana, vesna]

  const asked = window.matchMedia

  afterEach(() => {
    window.matchMedia = asked
  })

  function serving() {
    clearResourceCache()

    return serverThat((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        return null
      }

      const body = path === '/api/members' ? MEMBERS : path === '/api/competitors' ? PUBLIC : null

      return body === null
        ? null
        : new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    })
  }

  /** The line of a telephone under the name, by what it says after the category: the basis, the season, the town. */
  function lineOf(row: HTMLElement): string {
    /* The part that begins with a dot and is more than the dot, and is not the mark Viber, which is the other part
       of that line that begins with one. */
    const line = within(row).getByText((_, element) => {
      const said = element?.textContent ?? ''

      return said.startsWith(' · ') && said.length > ' · '.length && !said.startsWith(' · Viber')
    })

    return line.textContent
  }

  it('keeps the filter and the search in one bar, each with its label, and counts what the list shows', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    await screen.findByRole('table', { name: 'Članovi' })

    expect(screen.getByLabelText('Članstvo')).toHaveValue('active')
    /* Below the width of the strip the box says the short words (`AdminMembers.tsx`, `WIDE_BAR`). */
    expect(screen.getByLabelText('Pretraga')).toHaveAttribute('placeholder', 'Ime ili broj')
    /* Counted over the rows shown, never over everybody ever given a number. */
    expect(screen.getByText('3 takmičara')).toBeVisible()

    await user.selectOptions(screen.getByLabelText('Članstvo'), 'Neaktivni')
    expect(screen.getByText('1 takmičar')).toBeVisible()

    await user.selectOptions(screen.getByLabelText('Članstvo'), 'Svi')
    await user.type(screen.getByLabelText('Pretraga'), 'Skoplje')
    expect(screen.getByText('1 takmičar')).toBeVisible()

    server.stop()
  })

  it('says all it searches by where the bar is wide', async () => {
    window.matchMedia = matchingMedia((query) => query === '(min-width: 51.25em)')
    const server = serving()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    await screen.findByRole('table', { name: 'Članovi' })

    expect(screen.getByLabelText('Pretraga')).toHaveAttribute('placeholder', 'Ime, prezime ili članski broj')

    server.stop()
  })

  it('says, on the line of a telephone, the basis and the season he holds of the season on sale, and his town', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    await screen.findByRole('table', { name: 'Članovi' })
    await user.selectOptions(screen.getByLabelText('Članstvo'), 'Svi')

    expect(lineOf(await rowOf('000009'))).toBe(' · Balans · 2028 · Niš')
    expect(lineOf(await rowOf('000021'))).toBe(' · Oslobođena · 2028 · Subotica')
    expect(lineOf(await rowOf('000012'))).toBe(' · Uplata · 2028 · Banja Luka')
    /* A dash for each, and the words behind the first for a reader; not „2028", the season on sale, and not
       „2027", the last season he holds. */
    expect(lineOf(await rowOf('000003'))).toBe(' · –Bez članstva u ovoj sezoni · – · Skoplje')

    /* And the category under the name is each member's own. */
    expect(within(await rowOf('000003')).getByText('M 55+')).toHaveClass('table__category')
    expect(within(await rowOf('000021')).getByText('Ž 24-')).toHaveClass('table__category')

    server.stop()
  })

  it('draws the mark Viber in the line of the number only on the row of the member who asked', async () => {
    const server = serving()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const marks = within(await rowOf('000021')).getAllByText('Viber')

    expect(marks).toHaveLength(2)
    /* The first is in the line under the name, after the category. */
    expect(must(marks[0]?.closest('td'), 'its cell').textContent).toContain('000021 - Ž 24- · Viber +381 64 765 4321')

    for (const number of ['000009', '000003']) {
      expect(within(await rowOf(number)).queryByText('Viber'), `the row of ${number}`).toBeNull()
    }

    server.stop()
  })

  it('opens one row at a time by its arrow, which says it is open and names the parts of its own row', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const first = await rowOf('000009')
    const second = await rowOf('000003')
    const arrowOf = (row: HTMLElement, word: 'Prikaži' | 'Sakrij', name: string) =>
      within(row).getByRole('button', { name: `${word}: ${name}` })

    expect(arrowOf(first, 'Prikaži', 'Ana Aktivna')).toHaveAttribute('aria-expanded', 'false')

    expect(arrowOf(first, 'Prikaži', 'Ana Aktivna')).toHaveTextContent(/^Prikaži$/)

    await user.click(arrowOf(first, 'Prikaži', 'Ana Aktivna'))
    expect(arrowOf(first, 'Sakrij', 'Ana Aktivna')).toHaveAttribute('aria-expanded', 'true')
    /* And its word, which its box shows on the pointer and on the keyboard, says what a press does now. */
    expect(arrowOf(first, 'Sakrij', 'Ana Aktivna')).toHaveTextContent(/^Sakrij$/)

    /* What it opens is in its own row: the country and the list of seasons of this member. */
    const parts = (arrowOf(first, 'Sakrij', 'Ana Aktivna').getAttribute('aria-controls') ?? '')
      .split(' ')
      .map((id) => must(document.getElementById(id), `the part ${id}`))

    expect(parts).toHaveLength(2)
    expect(parts.every((part) => first.contains(part))).toBe(true)
    expect(parts.some((part) => within(part).queryByText('Srbija') !== null)).toBe(true)
    expect(parts.some((part) => within(part).queryByRole('button', { name: 'Sezone, Ana Aktivna: 2028' }) !== null)).toBe(true)

    /* Another row opened closes the first. */
    await user.click(arrowOf(second, 'Prikaži', 'Bora Bezobnove'))
    expect(arrowOf(second, 'Sakrij', 'Bora Bezobnove')).toHaveAttribute('aria-expanded', 'true')
    expect(arrowOf(first, 'Prikaži', 'Ana Aktivna')).toHaveAttribute('aria-expanded', 'false')

    /* And the open one closes again. */
    await user.click(arrowOf(second, 'Sakrij', 'Bora Bezobnove'))
    expect(arrowOf(second, 'Prikaži', 'Bora Bezobnove')).toHaveAttribute('aria-expanded', 'false')

    server.stop()
  })
})
