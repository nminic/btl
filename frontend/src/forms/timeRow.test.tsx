import { useState } from 'react'
import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { inputElement } from '../test/at'
import { renderWithI18n } from '../test/render'
import { setupUser } from '../test/user'
import { TimeRow } from './TimeRow'
import type { FieldDef, FieldError, FormValues } from './types'

/**
 * THE TIME OF A RESULT IN ONE GO (owner, 30.12.2026, over the draft), at the keys: which box holds what and where the cursor
 * is. How digits are read is `timeRun.test.ts`.
 */
const FIELDS: FieldDef[] = [
  { name: 'hours', type: 'number', labelKey: 'newResult.hours', integer: true, partOfATime: true },
  { name: 'minutes', type: 'number', labelKey: 'newResult.minutes', required: true, integer: true, partOfATime: true },
  { name: 'seconds', type: 'number', labelKey: 'newResult.seconds', required: true, integer: true, partOfATime: true },
]

function Row({
  km = 21.1,
  start = {},
  errors = {},
  locked = false,
  onEach,
}: {
  km?: number | null
  start?: FormValues
  errors?: Record<string, FieldError>
  locked?: boolean
  onEach?: (values: FormValues) => void
}) {
  const [values, setValues] = useState<FormValues>({ hours: '', minutes: '', seconds: '', ...start })

  return (
    <>
      <button type="button">pre</button>
      <TimeRow
        fields={FIELDS}
        values={values}
        errors={errors}
        locked={locked}
        about={{ km: () => km, says: (now) => <p>{`rečeno ${String(now.minutes)}`}</p> }}
        onChange={(boxes) => {
          onEach?.(boxes)
          setValues(boxes)
        }}
      />
      <button type="button">posle</button>
    </>
  )
}

const LABELS = ['Sati', 'Minuti', 'Sekunde']
const box = (label: string) => inputElement(screen.getByLabelText(label))
const stands = () => LABELS.map((label) => box(label).value).join('|')
/** Which box the cursor is in, or what else it is on. */
const cursor = () => {
  const on = document.activeElement

  return LABELS.find((label) => box(label) === on) ?? on?.textContent
}

function inTheRow(props: Parameters<typeof Row>[0] = {}) {
  const user = setupUser()

  renderWithI18n(<Row {...props} />)

  return user
}

describe('a time typed in one go', () => {
  it.each([
    ['1:45:30 on a half marathon', 21.1, '14530', '1|45|30'],
    ['48:10 on ten kilometres, with no hour', 10, '4810', '|48|10'],
    ['a hundred hours and more on a long race', 330, '1200500', '120|05|00'],
    ['28:15:00 on a race of a hundred', 100, '281500', '28|15|00'],
    ['25:00 where nobody knows the length', null, '2500', '|25|00'],
  ])('is %s', async (_, km, keys, whole) => {
    const user = inTheRow({ km })

    await user.click(box('Sati'))
    await user.keyboard(keys)

    expect(stands()).toBe(whole)
    expect(cursor()).toBe('Sekunde')
  })

  it.each([
    ['one digit up to a marathon', 42.2, '28', '2|8|', 'Minuti'],
    ['two past it', 50, '28', '28||', 'Minuti'],
    ['and the first of two is waited for there', 50, '2', '2||', 'Sati'],
  ])('gives the hours %s', async (_, km, keys, whole, where) => {
    const user = inTheRow({ km })

    await user.click(box('Sati'))
    await user.keyboard(keys)

    expect([stands(), cursor()]).toEqual([whole, where])
  })

  it.each([
    ['a time of its own on ten kilometres', 10, '|45|00'],
    ['hours on a half marathon, which nobody ran in 45 minutes', 21.1, '4|50|0'],
  ])('takes „4500" for %s', async (_, km, whole) => {
    const user = inTheRow({ km })

    await user.click(box('Sati'))
    await user.keyboard('4500')

    expect(stands()).toBe(whole)
  })

  it('takes no eighth digit', async () => {
    const user = inTheRow({ km: 330 })

    await user.click(box('Sati'))
    await user.keyboard('12005009')

    expect(stands()).toBe('120|05|00')
  })

  it.each([
    ['colons', '1:45:30', '1|45|30'],
    ['dots', '1.45.30', '1|45|30'],
    ['commas', '1,45,30', '1|45|30'],
    ['ten hours', '10:05:09', '10|05|09'],
    ['no hours', '45:30', '|45|30'],
    ['no hours, and a second of one digit', '45:3', '|45|3'],
    ['two colons one after the other', '10::05', '|10|05'],
    ['more minutes than an hour has', '72:', '72||'],
  ])('takes %s between the parts', async (_, keys, whole) => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard(keys)

    expect(stands()).toBe(whole)
  })

  it('forgets a colon once the reader has gone elsewhere', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('45:30')
    await user.click(box('Minuti'))
    await user.click(box('Sekunde'))
    await user.keyboard('{End}:')

    expect(stands()).toBe('|45|30')
  })

  it('spreads a pasted time over the three, wherever it was pasted', async () => {
    const user = inTheRow()

    await user.click(box('Minuti'))
    await user.paste('1:45:30')

    expect(stands()).toBe('1|45|30')
    expect(cursor()).toBe('Sekunde')
  })

  it('takes the last digit back from the run, and walks back with it', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('145{Backspace}')
    /* The cursor waits in the seconds, which are empty: that press goes back to the minutes. */
    expect([stands(), cursor()]).toEqual(['1|45|', 'Minuti'])

    /* One digit and not the whole box. */
    await user.keyboard('{Backspace}')
    expect(stands()).toBe('1|4|')

    await user.keyboard('{Backspace}{Backspace}')
    expect([stands(), cursor()]).toEqual(['1||', 'Sati'])
  })

  it('takes a digit back while the run is still being typed', async () => {
    const user = inTheRow({ km: 10 })

    await user.click(box('Sati'))
    await user.keyboard('4810{Backspace}')
    expect(stands()).toBe('|48|1')

    await user.keyboard('5')
    expect(stands()).toBe('|48|15')
  })

  it('stays in the hours at Backspace, which have nothing in front of them', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('{Backspace}')

    expect(cursor()).toBe('Sati')
  })
})

/* A CLICK IN A BOX, THE ONE THE CURSOR IS IN AS WELL, ENDS THE RUN: what is typed next is that box and no other. */
describe('a box clicked after the time was typed', () => {
  /** Where in the box the pointer comes down: before the figures, between them, behind them. */
  const PLACES = [0, 1, 2]
  const clicked = async (user: ReturnType<typeof setupUser>, label: string, offset: number) => {
    await user.pointer({ target: box(label), offset, keys: '[MouseLeft]' })
  }

  it.each(PLACES.flatMap((place) => ([
    ['a half marathon', 21.1, '14530', '1|45|59'],
    ['ten kilometres', 10, '4810', '|48|59'],
    ['a long race', 330, '1200500', '120|05|59'],
    ['a length nobody knows', null, '4530', '|45|59'],
  ] as const).map(([name, km, keys, whole]) => [name, place, km, keys, whole] as const)))('writes the seconds the cursor is already in, on %s, clicked at %i', async (_, place, km, keys, whole) => {
    const user = inTheRow({ km })

    await user.click(box('Sati'))
    await user.keyboard(keys)
    expect(cursor()).toBe('Sekunde')
    await clicked(user, 'Sekunde', place)
    await user.keyboard('59')

    expect(stands()).toBe(whole)
    expect(cursor()).toBe('Sekunde')
  })

  it.each(PLACES)('writes the minutes clicked twice and leaves the seconds, clicked at %i', async (place) => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('14530')
    await clicked(user, 'Minuti', place)
    await clicked(user, 'Minuti', place)
    await user.keyboard('59')

    expect(stands()).toBe('1|59|30')
    expect(cursor()).toBe('Sekunde')
  })

  it('writes the hours clicked twice and leaves the rest', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('14530')
    await clicked(user, 'Sati', 1)
    await clicked(user, 'Sati', 1)
    await user.keyboard('2')

    expect(stands()).toBe('2|45|30')
    expect(cursor()).toBe('Sati')
  })

  it('writes over a box of one digit the run is still in', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('1453')
    expect(stands()).toBe('1|45|3')
    await clicked(user, 'Sekunde', 1)
    await user.keyboard('59')

    expect(stands()).toBe('1|45|59')
  })

  it('goes on in the empty box the cursor was walked into', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('145')
    await clicked(user, 'Sekunde', 0)
    await user.keyboard('30')

    expect(stands()).toBe('1|45|30')
  })

  it('leaves the empty box with the first Tab once it was clicked', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('145')
    expect(cursor()).toBe('Sekunde')
    await clicked(user, 'Sekunde', 0)
    await user.tab()

    expect(cursor()).toBe('posle')
  })

  it('is no run any more where a finger was only held on the box', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('14530')
    await user.pointer({ target: box('Sekunde'), offset: 2, keys: '[TouchA>]' })
    await user.keyboard('5')

    expect(stands()).toBe('1|45|30')
  })

  it('goes nowhere with a digit the full box has no room for', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('14530')
    await user.click(box('Minuti'))
    await user.keyboard('{End}59')

    expect(stands()).toBe('1|45|30')
    expect(cursor()).toBe('Minuti')
  })

  it('changes one digit with the arrows and Backspace after a click', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('14530')
    await clicked(user, 'Sekunde', 1)
    await user.keyboard('{End}{Backspace}5')
    expect(stands()).toBe('1|45|35')
    await user.click(box('Minuti'))
    await user.keyboard('{End}{ArrowLeft}{Backspace}3')

    expect(stands()).toBe('1|35|35')
  })
})

/* THE HOURS CHOSEN AGAIN: a whole time typed from there is what it is in an empty row, whatever stands in the three, and up to
   three digits are the hours and nothing else. What is expected is written here from the time itself, and nothing of the
   reading is asked for it. */
describe('a time typed again from the hours', () => {
  const written = (seconds: number) => {
    const [hours, minutes, left] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    const two = (figure: number) => String(figure).padStart(2, '0')

    return {
      digits: `${hours === 0 ? '' : String(hours)}${two(minutes)}${two(left)}`,
      colons: `${hours === 0 ? '' : `${String(hours)}:`}${two(minutes)}:${two(left)}`,
      stands: `${hours === 0 ? '' : String(hours)}|${two(minutes)}|${two(left)}`,
    }
  }
  /** The length, and the times that are run on it: a little over the best there is, up to a slow walk. */
  const RACES: [number | null, number, number][] = [
    [5, 780, 7199],
    [10, 1620, 10799],
    [21.1, 3480, 17999],
    [42.2, 7320, 43199],
    [50, 10020, 53999],
    [100, 22020, 172799],
    [null, 600, 359999],
  ]
  const STANDING: FormValues[] = [
    {},
    { hours: '1' },
    { hours: '10' },
    { hours: '150' },
    { hours: '1', minutes: '45', seconds: '30' },
    { hours: '10', minutes: '45', seconds: '30' },
    { hours: '150', minutes: '10', seconds: '30' },
    { minutes: '48', seconds: '10' },
    { hours: '1', minutes: '45' },
    { hours: '4', seconds: '30' },
  ]
  const stood = (start: FormValues) => `${String(start.hours ?? '')}|${String(start.minutes ?? '')}|${String(start.seconds ?? '')}`
  /** Steps of the golden section, so the times are spread over the whole and are none of them round. */
  const timesOf = (from: number, to: number, count: number) =>
    Array.from({ length: count }, (_, at) => Math.round(from + (to - from) * ((at * 0.618034) % 1)))

  it.each(RACES.flatMap(([km, from, to]) => STANDING.map((start) => [km, stood(start), start, from, to] as const)))(
    'is the same as in an empty row, on %s km over „%s"',
    async (km, _, start, from, to) => {
      const user = inTheRow({ km, start })

      for (const [at, one] of [from, to, ...timesOf(from, to, 3)].entries()) {
        const { digits, colons, stands: whole } = written(one)

        /* Each time over the one before it as well, and by each of the ways the hours are chosen. */
        for (const keys of [colons, digits]) {
          await user.click(box('Sati'))
          await user.keyboard(`${at % 3 === 1 ? '{Backspace}' : ''}${keys}`)
          expect([keys, stands(), cursor()]).toEqual([keys, whole, 'Sekunde'])
        }
      }
    },
    20_000,
  )

  it.each([21.1, 100, null].flatMap((km) => STANDING.slice(1).map((start) => [km, stood(start), start] as const)))(
    'changes the hours alone with up to three digits, on %s km over „%s"',
    async (km, _, start) => {
      const user = inTheRow({ km, start })

      for (const hours of ['0', '1', '10', '46', '100', '145', '200']) {
        await user.click(box('Sati'))
        await user.keyboard(hours)
        expect([stands(), cursor()]).toEqual([stood({ ...start, hours }), 'Sati'])
      }
    },
  )

  it.each([
    ['a hundred and twenty hours', 330, '120:05:09', '120|05|09'],
    ['the same where nobody knows the length', null, '120:05:09', '120|05|09'],
    ['the same with no break', null, '1200509', '120|05|09'],
    ['ten hours on a race of an hour of one digit', 21.1, '10:05:09', '10|05|09'],
    ['more minutes than an hour has', 21.1, '72:', '72||'],
    ['the hours alone, and the rest to be typed', 100, '12:', '12||'],
  ])('takes %s over a time that stands', async (_, km, keys, whole) => {
    const user = inTheRow({ km, start: { hours: '1', minutes: '45', seconds: '30' } })

    await user.click(box('Sati'))
    await user.keyboard(keys)

    expect(stands()).toBe(whole)
    expect(cursor()).toBe(keys.endsWith(':') ? 'Minuti' : 'Sekunde')
  })

  it.each([
    ['{End}3', '145|10|30'],
    ['{Home}1', '114|10|30'],
    ['{ArrowRight}3', '145|10|30'],
    ['{End}{Backspace}6', '146|10|30'],
  ])('mends the hours alone once the cursor was moved inside them, %s', async (keys, whole) => {
    const user = inTheRow({ km: null, start: { hours: '145', minutes: '10', seconds: '30' } })

    await user.click(box('Sati'))
    await user.keyboard(keys)
    expect([stands(), cursor()]).toEqual([whole, 'Sati'])

    await user.click(box('Sati'))
    await user.keyboard('15010')
    expect(stands()).toBe('1|50|10')
  })

  it('walks from the new hours with Tab and with Enter to the minutes that stand', async () => {
    const user = inTheRow({ start: { hours: '1', minutes: '45', seconds: '30' } })

    await user.click(box('Sati'))
    await user.keyboard('120{Enter}')
    expect([stands(), cursor()]).toEqual(['120|45|30', 'Minuti'])
    await user.click(box('Sati'))
    await user.keyboard('2{Tab}5{Tab}')

    expect([stands(), cursor()]).toEqual(['2|5|30', 'Sekunde'])
  })
})

describe('a time walked with Tab', () => {
  it('is typed box by box, as before, with a press that finds the cursor already moved', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('1{Tab}45{Tab}30')

    expect(stands()).toBe('1|45|30')

    await user.keyboard('{Tab}')
    expect(cursor()).toBe('posle')
  })

  it('is ten hours where Tab closes „10", and not one hour and no minutes', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('10{Tab}')
    expect([stands(), cursor()]).toEqual(['10||', 'Minuti'])

    await user.keyboard('05{Tab}09')
    expect(stands()).toBe('10|05|09')
  })

  it('is closed by Enter in the first two boxes, which sends nothing from there', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('10{Enter}05{Enter}9')

    expect(stands()).toBe('10|05|9')
  })

  it('leaves the hours empty and goes on, which is a time under an hour', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('{Tab}48{Tab}10')

    expect(stands()).toBe('|48|10')
  })

  it('goes back with Shift and Tab, out of the row and through it', async () => {
    const user = inTheRow()

    await user.click(box('Sati'))
    await user.keyboard('145')
    expect(cursor()).toBe('Sekunde')

    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(cursor()).toBe('Minuti')
    await user.keyboard('{Shift>}{Tab}{Tab}{/Shift}')
    expect(cursor()).toBe('pre')
  })

  it('writes one box alone where the time already stands, and puts the others nowhere else', async () => {
    const user = inTheRow({ start: { hours: '1', minutes: '45', seconds: '30' } })

    await user.click(box('Minuti'))
    await user.keyboard('5')
    expect([stands(), cursor()]).toEqual(['1|5|30', 'Minuti'])

    await user.keyboard('0')
    expect([stands(), cursor()]).toEqual(['1|50|30', 'Sekunde'])
  })

  it('starts nothing over in the hours where minutes already stand', async () => {
    const user = inTheRow({ start: { minutes: '45', seconds: '30' } })

    await user.click(box('Sati'))
    await user.keyboard('1')

    expect([stands(), cursor()]).toEqual(['1|45|30', 'Sati'])
  })
})

describe('the row of the time', () => {
  it('writes the minutes and the seconds with two digits once it is left, and not while it is walked', async () => {
    const user = inTheRow({ start: { hours: '1' } })

    await user.click(box('Minuti'))
    await user.keyboard('5{Tab}9')
    expect(stands()).toBe('1|5|9')

    await user.keyboard('{Tab}')
    expect(stands()).toBe('1|05|09')
  })

  it('writes nothing when it is left as it was found', async () => {
    const each = vi.fn()
    const user = inTheRow({ start: { hours: '1', minutes: '05', seconds: '09' }, onEach: each })

    await user.click(box('Sekunde'))
    await user.click(screen.getByRole('button', { name: 'posle' }))

    expect(each).not.toHaveBeenCalled()
  })

  it('is one group with its name, and what is said under it is announced', () => {
    inTheRow({ start: { minutes: '48' } })

    expect(screen.getByRole('group', { name: 'Vreme' })).toBeVisible()
    expect(screen.getByText('rečeno 48').closest('[aria-live]')).toHaveAttribute('aria-live', 'polite')
  })

  it('takes nothing while the race answers for the time, and leaves it as the race says it', async () => {
    const each = vi.fn()
    const user = inTheRow({ start: { hours: '6', minutes: '0', seconds: '0' }, locked: true, onEach: each })

    await user.click(box('Minuti'))
    await user.keyboard('5')
    await user.paste('1:45:30')
    await user.click(screen.getByRole('button', { name: 'posle' }))

    expect(box('Sati')).toHaveAttribute('aria-disabled', 'true')
    expect(each).not.toHaveBeenCalled()
  })

  it.each([
    [
      'nothing was typed, on all three',
      {},
      { minutes: { key: 'form.errors.required' }, seconds: { key: 'form.errors.required' } },
      'Upiši vreme. Ako je trka trajala manje od sata, sate preskoči.',
      [true, true, true],
    ],
    [
      'the seconds are missing, on the seconds',
      { minutes: '48' },
      { seconds: { key: 'form.errors.required' } },
      'Upiši vreme. Ako je trka trajala manje od sata, sate preskoči.',
      [false, false, true],
    ],
    [
      'the hours are past what there is, on the hours',
      { hours: '201', minutes: '00', seconds: '00' },
      { hours: { key: 'form.errors.max', params: { max: 200 } } },
      'Sati idu do 200.',
      [true, false, false],
    ],
    [
      'the minutes are past sixty, on the minutes',
      { hours: '1', minutes: '75', seconds: '00' },
      { minutes: { key: 'form.errors.max', params: { max: 59 } } },
      'Minuti i sekunde idu do 59.',
      [false, true, false],
    ],
    [
      'something is missing and something is past, what is missing',
      { minutes: '75' },
      { minutes: { key: 'form.errors.max', params: { max: 59 } }, seconds: { key: 'form.errors.required' } },
      'Upiši vreme. Ako je trka trajala manje od sata, sate preskoči.',
      [false, true, true],
    ],
    [
      'the screen has its own word for it',
      { hours: '0', minutes: '00', seconds: '00' },
      { minutes: { key: 'newResult.needsTime' } },
      'Vreme mora da bude uneto. Sati, minuti i sekunde ne mogu svi biti nula.',
      [false, true, false],
    ],
  ])('says one sentence where %s', (_, start: FormValues, errors: Record<string, FieldError>, sentence, marked) => {
    inTheRow({ start, errors })

    expect([...document.querySelectorAll('.field__error')].map((one) => one.textContent)).toEqual([sentence])
    expect(LABELS.map((label) => box(label).getAttribute('aria-invalid') === 'true')).toEqual(marked)
    for (const label of LABELS.filter((_label, at) => marked[at])) {
      expect(box(label)).toHaveAccessibleDescription(sentence)
    }
  })
})
