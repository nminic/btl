import { saysItsDay, theDayToWrite, withoutItsDay } from './lastChange'

const SR = 'Sportsko udruženje BTL\nPoslednja izmena: 28.11.2026.'
const EN = 'BTL Sports Association\nLast amended: 28.11.2026.'

describe('the line a text ends with to say its day', () => {
  it.each([SR, EN, 'Poslednja izmena: 1.2.2027.'])('is found at the end of a text', (text) => {
    expect(saysItsDay(text)).toBe(true)
  })

  /* Everything else that only looks like it: in the middle, inside a sentence, without a day, and with words after it. */
  it.each(['Poslednja izmena: 28.11.2026.\nJoš jedan red.', 'Ovo je Poslednja izmena: 28.11.2026.', 'Poslednja izmena: juče.', ''])(
    'and is not found in: %s',
    (text) => {
      expect(saysItsDay(text)).toBe(false)
      expect(withoutItsDay(text)).toBe(text)
    },
  )

  it('is taken out with the end of the line before it', () => {
    expect(withoutItsDay(SR)).toBe('Sportsko udruženje BTL')
    expect(withoutItsDay('Poslednja izmena: 1.2.2027.')).toBe('')
  })
})

describe('the day the portal writes', () => {
  const plain = { key: 'a', heading: 'A', body: 'Tekst.' }

  it('is the server’s where no section says one, and nothing where one does or nothing has changed', () => {
    expect(theDayToWrite([plain], '2027-02-10')).toBe('2027-02-10')
    expect(theDayToWrite([plain, { ...plain, body: SR }], '2027-02-10')).toBeNull()
    expect(theDayToWrite([plain], null)).toBeNull()
  })
})
