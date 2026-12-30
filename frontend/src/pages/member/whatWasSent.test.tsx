import { screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { renderWithI18n } from '../../test/render'
import { ChangeWhatWasSent, proofIn, whatIsSent, WhatWasSent } from './WhatWasSent'

/**
 * WHAT THE CONFIRMATION SHOWS OF WHAT WAS SENT (owner, 30.12.2026, over the draft), after the trip through the history of the
 * browser, which keeps plain data and nothing else.
 */
const RACE = { name: 'Trka kroz šumu', date: '2027-05-09', kind: 'length', distanceKm: 21.1 } as const

function shown(sent: unknown, locale: 'sr' | 'en' = 'sr') {
  const kept: unknown = sent === undefined ? undefined : JSON.parse(JSON.stringify(sent))

  renderWithI18n(
    <MemoryRouter>
      <WhatWasSent sent={kept} />
      <ChangeWhatWasSent sent={kept} />
    </MemoryRouter>,
    locale,
  )

  return [...document.querySelectorAll('.race-line__words > *')].map((one) => one.textContent)
}

describe('what was sent', () => {
  it.each([
    ['a race of a length', { ...RACE }, 6330, ['link'], ['Trka kroz šumu', '9. 5. 2027. · 21,1 km', '1:45:30', 'Dokaz: link']],
    [
      'a timed race, by what was run in it',
      { ...RACE, kind: 'time', distanceKm: 61.3 },
      21600,
      ['photo', 'comment'],
      ['Trka kroz šumu', '9. 5. 2027. · 6 h', '61,3 km', 'Dokaz: slika i komentar'],
    ],
    [
      'a free race, by both',
      { ...RACE, kind: 'free', distanceKm: 61.3 },
      21600,
      ['link', 'photo', 'comment'],
      ['Trka kroz šumu', '9. 5. 2027.', '61,3 km · 6:00:00', 'Dokaz: link, slika i komentar'],
    ],
  ] as const)('shows %s', (_, race, seconds, proof, words) => {
    expect(shown(whatIsSent(race, seconds, [...proof], { id: 7 }))).toEqual(words)
  })

  it('says it in English', () => {
    expect(shown(whatIsSent(RACE, 6330, ['photo', 'comment'], { id: 7 }), 'en').at(-1)).toBe('Proof: a picture and a comment')
  })

  it('leads to the change of what was sent, by the number the server gave it', () => {
    shown(whatIsSent(RACE, 6330, ['link'], { id: 4711 }))

    expect(screen.getByRole('link', { name: 'Izmeni' })).toHaveAttribute('href', '/sr/rezultat/novi?izmena=4711')
  })

  it.each([['an empty answer', undefined], ['an answer without a number', {}], ['a number that is a word', { id: '7' }]])(
    'offers no change after %s, and still shows the race',
    (_, body) => {
      expect(shown(whatIsSent(RACE, 6330, ['link'], body))).toHaveLength(4)
      expect(screen.queryByRole('link')).toBeNull()
    },
  )

  it.each([['the entry before 30.12.2026', true], ['one that carries another thing', { again: true }], ['half of it', { name: 'Trka' }]])(
    'draws nothing for %s',
    (_, sent) => {
      expect(shown(sent)).toEqual([])
      expect(screen.queryByRole('link')).toBeNull()
    },
  )
})

describe('the proof in the boxes', () => {
  it('is what holds something, and blanks hold nothing', () => {
    expect(proofIn({ link: '', photo: 'sat.jpg', comment: 'Sat' })).toEqual(['photo', 'comment'])
    expect(proofIn({ link: 'https://primer.rs', photo: '', comment: '   ' })).toEqual(['link'])
  })
})
