import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { MAIL_KINDS, type MailDay, type PanelMail } from '../../../data/types'
import { DEFAULT_LOCALE, type Locale } from '../../../i18n/config'
import { I18nProvider } from '../../../i18n/I18nProvider'
import { render } from '@testing-library/react'
import { ClockProvider } from '../../../clock/ClockProvider'
import { SessionProvider } from '../../../session/SessionProvider'
import { answeredWith, serverThat } from '../../../test/serverAnswers'
import { renderAt } from '../../../test/render'
import { MailBlock } from './MailBlock'

/**
 * THE BLOCK „Mejlovi” OF THE PANEL.
 *
 * Every number of these answers is another, and today is never the only day and never the largest, so no figure on the screen
 * could have come from the wrong day, the wrong kind or the wrong field.
 */
let stop = () => {}

afterEach(() => {
  stop()
  stop = () => {}
})

function day(on: number, account: number, payment: number, result: number, refused = 0, copies = result): MailDay {
  return {
    day: `2027-03-${String(on).padStart(2, '0')}`,
    sent: { account, payment, result },
    refused,
    spent: account + payment + result + copies,
  }
}

/** Thirty days up to 30 March, with nothing on them but what is given. */
function thirty(given: MailDay[]): MailDay[] {
  return Array.from({ length: 30 }, (_, at) => given.find((one) => one.day === day(at + 1, 0, 0, 0).day) ?? day(at + 1, 0, 0, 0))
}

function post(days: MailDay[], over: Partial<PanelMail> = {}): PanelMail {
  return { today: '2027-03-30', since: '2027-01-05', limit: 300, days, ...over }
}

function served(...answers: (PanelMail | Response)[]) {
  let at = 0
  const server = serverThat((path) => {
    if (path !== '/api/panel/mail') {
      return null
    }

    const answer = answers[Math.min(at, answers.length - 1)]

    at += 1

    return answer instanceof Response ? answer : new Response(JSON.stringify(answer), { status: 200 })
  })

  stop = server.stop

  return server
}

function drawn(locale: Locale = DEFAULT_LOCALE) {
  return render(
    <ClockProvider>
      <I18nProvider locale={locale}>
        <SessionProvider>
          <MailBlock />
        </SessionProvider>
      </I18nProvider>
    </ClockProvider>,
  )
}

/** The rows of the table, each as its words in order. */
function rows() {
  return within(screen.getByRole('table', { hidden: true }))
    .getAllByRole('row', { hidden: true })
    .map((row) => [...row.children].map((cell) => cell.textContent).join(' '))
}

const legend = () => screen.getAllByRole('listitem').slice(0, 3).map((one) => one.textContent)

describe('the block of the post', () => {
  it('says how many went today, how much of the limit they took and how much is left at the most', async () => {
    served(post(thirty([day(29, 40, 30, 20), day(30, 5, 3, 2, 0, 1)])))
    drawn()

    expect(await screen.findByText('poslato danas')).toHaveTextContent('10 poslato danas')
    expect(screen.getByRole('region', { name: 'Mejlovi' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Potrošeno 11 od 300 za danas' }).firstElementChild).toHaveStyle({
      width: `${(11 / 300) * 100}%`,
    })
    expect(
      screen.getByText(
        'Za danas je potrošeno 11 od 300, pa je ostalo najviše 289. Mejl o upisanom ili odobrenom rezultatu troši dva, jer kopija ide i ligi.',
      ),
    ).toBeInTheDocument()
  })

  it('never says that less than nothing is left', async () => {
    served(post(thirty([day(30, 310, 0, 0)])))
    drawn()

    expect(await screen.findByText(/potrošeno 310 od 300, pa je ostalo najviše 0\./)).toBeInTheDocument()
    expect(screen.getByRole('img').firstElementChild).toHaveStyle({ width: '100%' })
  })

  it('shows fourteen days, and thirty once they are asked for', async () => {
    served(post(thirty([day(1, 7, 0, 0, 2), day(16, 0, 9, 0), day(17, 4, 1, 0), day(30, 1, 0, 2)])))
    drawn()

    expect(await screen.findByRole('button', { name: '14 dana' })).toHaveAttribute('aria-pressed', 'true')
    await screen.findByText('poslato danas')
    expect(legend()).toEqual(['Nalog i prijava 5', 'Uplate 1', 'Rezultati 2'])
    expect(rows()).toHaveLength(15)
    expect(rows().slice(0, 2)).toEqual(['Dan Nalog Uplate Rezultati Ukupno', '30.03. 1 0 2 3'])
    expect(rows().at(-1)).toBe('17.03. 4 1 0 5')
    expect(screen.getByText('Nijedan mejl nije odbijen pri slanju u poslednjih 14 dana.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: '30 dana' }))

    expect(screen.getByRole('button', { name: '30 dana' })).toHaveAttribute('aria-pressed', 'true')
    expect(legend()).toEqual(['Nalog i prijava 12', 'Uplate 10', 'Rezultati 2'])
    expect(rows()).toHaveLength(31)
    expect(rows().at(-1)).toBe('01.03. 7 0 0 7')
    expect(screen.getByText('U poslednjih 30 dana 2 mejla su odbijena pri slanju.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: '14 dana' }))

    expect(rows()).toHaveLength(15)
  })

  it('draws a column as high as its day and in the three parts of it, and names today', async () => {
    served(post(thirty([day(29, 8, 0, 4), day(30, 1, 3, 2)])))
    const { container } = drawn()

    await screen.findByText('poslato danas')
    const columns = [...container.querySelectorAll<HTMLElement>('.mail-block__column')]
    const parts = (at: number) =>
      [...(columns.at(at)?.querySelectorAll('i') ?? [])].map((one) => [one.className, one.style.flexGrow])

    expect(columns).toHaveLength(14)
    /* The axis goes to fifteen. */
    expect(columns.at(-2)?.style.height).toBe('80%')
    expect(columns.at(-1)?.style.height).toBe('40%')
    expect(columns.at(0)?.style.height).toBe('0%')
    expect(parts(-2)).toEqual([
      ['mail-block__colour--account', '8'],
      ['mail-block__colour--result', '4'],
    ])
    expect(parts(-1)).toEqual([
      ['mail-block__colour--account', '1'],
      ['mail-block__colour--payment', '3'],
      ['mail-block__colour--result', '2'],
    ])
    expect(columns.at(-1)).toHaveTextContent('6')
    expect(columns.at(-2)).toHaveTextContent('')

    const tips = [...container.querySelectorAll('.mail-block__tip')].map((one) => one.textContent)

    expect(tips.at(-1)).toBe('danas ukupno 6Nalog i prijava 1Uplate 3Rezultati 2')
    expect(tips.at(-2)).toBe('29.03. ukupno 12Nalog i prijava 8Uplate 0Rezultati 4')
  })

  /* A DAY NOBODY COUNTED IS NOT A DAY NOTHING WENT: it is in neither the columns nor the table, and the days that were counted
     stand at the end of the row, where they would stand with the rest before them. */
  it('draws only the days that were counted, and says since when', async () => {
    served(post([day(28, 3, 0, 0), day(29, 0, 0, 0, 1), day(30, 0, 2, 0)], { since: '2027-03-28' }))
    const { container } = drawn()

    expect(await screen.findByText('Otkad se mejlovi broje (28.03.) 1 mejl je odbijen pri slanju.')).toBeInTheDocument()
    expect(rows()).toHaveLength(4)
    expect([...container.querySelectorAll<HTMLElement>('.mail-block__day')].map((one) => one.style.gridColumn)).toEqual(['12', '13', '14'])
    expect([...container.querySelectorAll('.mail-block__day')].every((one) => one.classList.contains('mail-block__day--late'))).toBe(true)
  })

  it.each([
    [0, 'Nijedan mejl nije odbijen pri slanju u poslednjih 14 dana.'],
    [1, 'U poslednjih 14 dana 1 mejl je odbijen pri slanju.'],
    [3, 'U poslednjih 14 dana 3 mejla su odbijena pri slanju.'],
    [5, 'U poslednjih 14 dana 5 mejlova je odbijeno pri slanju.'],
  ])('says %i refused in a sentence of its own', async (refused, sentence) => {
    served(post(thirty([day(20, 6, 0, 0, refused), day(30, 2, 0, 0)])))
    drawn()

    expect(await screen.findByText(sentence)).toBeInTheDocument()
  })

  it('says it in English too', async () => {
    served(post(thirty([day(30, 1, 0, 1, 2)])))
    drawn('en')

    expect(await screen.findByText('sent today')).toHaveTextContent('2 sent today')
    expect(screen.getByText('2 e-mails were refused on sending in the last 14 days.')).toBeInTheDocument()
    expect(screen.getByText(/^3 of 300 have been used today, so at most 297 are left\./)).toBeInTheDocument()
  })

  it('says that the numbers did not come, and asks for them again', async () => {
    served(answeredWith(500), post(thirty([day(30, 4, 0, 0)])))
    drawn()

    await userEvent.click(await screen.findByRole('button', { name: /Pokušaj ponovo/ }))

    expect(await screen.findByText('poslato danas')).toHaveTextContent('4 poslato danas')
  })

  it('asks again when the administrator comes back to the panel', async () => {
    const server = served(post(thirty([day(30, 4, 0, 0)])), post(thirty([day(30, 5, 0, 0)])))
    const first = drawn()

    expect(await screen.findByText('poslato danas')).toHaveTextContent('4 poslato danas')
    first.unmount()
    drawn()

    await waitFor(() => {
      expect(screen.getByText('poslato danas')).toHaveTextContent('5 poslato danas')
    })
    expect(server.asked.filter((one) => one.path === '/api/panel/mail')).toHaveLength(2)
  })

  it('stands on the panel the administrator opens', async () => {
    renderAt('/sr/administracija', 'superadmin')

    expect(await screen.findByRole('region', { name: 'Mejlovi' })).toBeInTheDocument()
  })

  it('knows the three words the server counts by, and no other', () => {
    const java = readFileSync(
      join(process.cwd(), '..', 'backend', 'src', 'main', 'java', 'com', 'btl', 'portal', 'domain', 'mail', 'WhatItIsAbout.java'),
      'utf-8',
    )

    expect([...java.matchAll(/^\t[A-Z]+\("(\w+)"\)[,;]/gm)].map((one) => one[1])).toEqual([...MAIL_KINDS])
  })
})
