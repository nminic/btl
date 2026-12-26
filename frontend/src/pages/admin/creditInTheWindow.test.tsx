import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderWithI18n } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { RosterDeactivate } from './RosterWindows'

/**
 * „UZ „GREŠKA U EVIDENCIJI” PROZOR KAŽE I KREDIT I STVARNO SKIDANJE” (owner, 20.12.2026): „Kredit od 1.200 RSD se
 * poništava; sa balansa se skida 700 RSD, koliko je od njega ostalo.” When all of it is spent: „Kredit od 1.200 RSD je
 * već potrošen, pa se sa balansa ništa ne skida.” When none of it is: „Kredit od 1.200 RSD se skida sa balansa.” When
 * that is so and the money of today is not the money paid in, both amounts: „Kredit od 1.200 RSD (10,00 EUR) se skida
 * sa balansa.” (owner, 26.12.2026). The
 * amount taken is the server's (`takenBack`), from the function that takes it, and never the credit read off the
 * payment. Each sentence in both languages; the credit (3000), the amount taken (1700) and the payment (9000) are
 * three numbers, so a sentence that said one in place of another would not pass.
 */
const ANSWER = { season: 2027, basis: 'payment', received: 9000, asMembership: 6000, credit: 3000, currency: 'RSD' }

function window(takenBack: number, locale: 'sr' | 'en', today: 'RSD' | 'EUR' = 'RSD', creditToday: number = ANSWER.credit, paid: 'RSD' | 'EUR' = 'RSD') {
  const server = serverThat((path) =>
    path === '/api/members/000027/membership?season=2027'
      ? new Response(JSON.stringify({ ...ANSWER, currency: paid, takenBack, takenBackCurrency: today, creditToday }), { status: 200 })
      : null,
  )
  renderWithI18n(
    <RosterDeactivate
      memberNumber="000027"
      whose="Petar Lazić"
      season={2027}
      basis="payment"
      onDone={() => {}}
      onClose={() => {}}
    />,
    locale,
  )

  return server
}

async function saidBeside(reason: RegExp, sentence: string): Promise<void> {
  const dialog = await screen.findByRole('dialog')

  /* Half the clock of the case, so another sentence fails on this line and not on the clock. */
  await waitFor(
    () => expect(within(dialog).getByRole('radio', { name: reason }).closest('label')?.textContent).toContain(sentence),
    { timeout: SLOW / 2 },
  )
}

describe('the credit „Greška u evidenciji” cancels, and what really comes off the balance', () => {
  it.each([
    [3000, 'sr', /^Greška u evidenciji/, 'Kredit od 3.000 RSD se skida sa balansa.'],
    [1700, 'sr', /^Greška u evidenciji/, 'Kredit od 3.000 RSD se poništava; sa balansa se skida 1.700 RSD, koliko je od njega ostalo.'],
    [0, 'sr', /^Greška u evidenciji/, 'Kredit od 3.000 RSD je već potrošen, pa se sa balansa ništa ne skida.'],
    [3000, 'en', /^Recording error/, 'The credit of 3,000 RSD is taken off the balance.'],
    [1700, 'en', /^Recording error/, 'The credit of 3,000 RSD is cancelled; 1,700 RSD is taken off the balance, as much of it as is left.'],
    [0, 'en', /^Recording error/, 'The credit of 3,000 RSD has already been spent, so nothing is taken off the balance.'],
  ] as const)('takes %s off, said in %s', async (takenBack, locale, reason, sentence) => {
    const server = window(takenBack, locale)

    await saidBeside(reason, sentence)

    for (const other of ['se skida sa balansa.', 'se poništava;', 'je već potrošen', 'is taken off the balance.', 'is cancelled;', 'already been spent']) {
      if (!sentence.includes(other)) {
        expect(screen.getByRole('dialog').textContent, other).not.toContain(other)
      }
    }

    server.stop()
  }, SLOW)

  /* A member who paid in dinars and has moved: the 3,000 RSD of the credit are 25 EUR today. */
  it.each([
    [25, 25, 'sr', /^Greška u evidenciji/, 'Kredit od 3.000 RSD (25 EUR) se skida sa balansa.'],
    [10, 25, 'sr', /^Greška u evidenciji/, 'Kredit od 3.000 RSD se poništava; sa balansa se skida 10 EUR, koliko je od njega ostalo.'],
    [25, 25, 'en', /^Recording error/, 'The credit of 3,000 RSD (25 EUR) is taken off the balance.'],
    [8.33, 8.33, 'sr', /^Greška u evidenciji/, 'Kredit od 3.000 RSD (8,33 EUR) se skida sa balansa.'],
    [10, 25, 'en', /^Recording error/, 'The credit of 3,000 RSD is cancelled; 10 EUR is taken off the balance, as much of it as is left.'],
  ] as const)('takes %s EUR of a credit worth %s EUR, said in %s', async (takenBack, creditToday, locale, reason, sentence) => {
    const server = window(takenBack, locale, 'EUR', creditToday)

    await saidBeside(reason, sentence)

    server.stop()
  }, SLOW)

  /* And the other way round: paid in euros, billed in dinars today. */
  it('says both amounts for a credit paid in euros and taken off in dinars', async () => {
    const server = window(360000, 'sr', 'RSD', 360000, 'EUR')

    await saidBeside(/^Greška u evidenciji/, 'Kredit od 3.000 EUR (360.000 RSD) se skida sa balansa.')

    server.stop()
  }, SLOW)

  /* The same number in two currencies is not the same money: 3,000 EUR off is not the credit of 3,000 RSD. */
  it('does not take an equal number in another currency for the whole credit', async () => {
    const server = window(3000, 'sr', 'EUR', 25)

    await saidBeside(/^Greška u evidenciji/, 'sa balansa se skida 3.000 EUR, koliko je od njega ostalo.')

    server.stop()
  }, SLOW)
})
