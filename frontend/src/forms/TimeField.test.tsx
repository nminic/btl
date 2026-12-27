import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { I18nProvider } from '../i18n/I18nProvider'
import { htmlElement } from '../test/at'
import { setupUser } from '../test/user'
import { TimeField } from './TimeField'

type Over = Partial<Parameters<typeof TimeField>[0]>

const told = vi.fn()
const entered = vi.fn()
const beyond = vi.fn()

beforeEach(() => {
  told.mockClear()
  entered.mockClear()
  beyond.mockClear()
})

/** The field with a home for its value, a button before it and one after it, and something round it that hears Escape as
 *  the window of an event does. */
function Held({ starts, over }: { starts: string; over: Over }) {
  const [value, setValue] = useState(starts)

  return (
    <I18nProvider locale="sr">
      <div onKeyDown={(event) => beyond(event.key)}>
        <button type="button">pre</button>
        <TimeField
          id="proba"
          kind="clock"
          label="Start, 2. trka"
          invalid={false}
          value={value}
          onEnter={entered}
          onChange={(next) => {
            told(next)
            setValue(next)
          }}
          {...over}
        />
        <button type="button">posle</button>
      </div>
    </I18nProvider>
  )
}

const draw = (starts = '', over: Over = {}) => render(<Held starts={starts} over={over} />)

const hours = () => screen.getByRole('textbox', { name: 'Start, 2. trka, sati' })
const minutes = () => screen.getByRole('textbox', { name: 'Start, 2. trka, minuti' })
const opener = (word = 'vreme') => screen.getByRole('button', { name: `Izaberi ${word}: Start, 2. trka` })
const picker = (word = 'vreme') => screen.queryByRole('group', { name: `Izaberi ${word}` })
const inPicker = (of: string, one: string) =>
  within(screen.getByRole('group', { name: of })).getByRole('button', { name: one })

const shown = () => {
  const [h, m] = screen.getAllByRole('textbox')

  return [h, m].map((one) => (one instanceof HTMLInputElement ? one.value : 'no box'))
}

describe('typing an hour of a day', () => {
  it.each([
    ['930', ['9', '30'], '9:30'],
    ['0930', ['09', '30'], '09:30'],
    ['9.30', ['9', '30'], '9:30'],
    ['9,30', ['9', '30'], '9:30'],
    ['9:30', ['9', '30'], '9:30'],
    ['1730', ['17', '30'], '17:30'],
    ['9', ['9', ''], '9:'],
  ])('„%s" walks from the hours to the minutes by itself', async (typed, boxes, last) => {
    const user = setupUser()

    draw()
    await user.click(hours())
    await user.keyboard(typed)

    expect(shown()).toEqual(boxes)
    expect(told).toHaveBeenLastCalledWith(last)
    expect(minutes()).toHaveFocus()
  })

  it('stays in the hours while another digit of them may follow', async () => {
    const user = setupUser()

    draw()
    await user.click(hours())
    await user.keyboard('1')
    expect(hours()).toHaveFocus()

    await user.keyboard('7')
    expect(minutes()).toHaveFocus()
    expect(shown()).toEqual(['17', ''])
  })

  it.each([
    ['930', ['9', '30']],
    ['0930', ['09', '30']],
    ['9.30', ['9', '30']],
    [' 17:05 ', ['17', '05']],
  ])('a pasted „%s" is the whole hour', async (pasted, boxes) => {
    const user = setupUser()

    draw('08:15')
    await user.click(hours())
    await user.paste(pasted)

    expect(shown()).toEqual(boxes)
  })

  it('and pasted into the minutes too', async () => {
    const user = setupUser()

    draw('08:15')
    await user.click(minutes())
    await user.paste('17:05')

    expect(shown()).toEqual(['17', '05'])
  })

  it('takes digits alone and two of them in the minutes, and writes over what stands there', async () => {
    const user = setupUser()

    draw('08:15')
    await user.click(minutes())
    await user.keyboard('4a59')

    expect(shown()).toEqual(['08', '45'])
  })

  it('goes back to the hours on Backspace out of empty minutes, and not out of written ones', async () => {
    const user = setupUser()

    draw('08:15')
    await user.click(minutes())
    await user.keyboard('{Backspace}')
    expect(minutes()).toHaveFocus()
    expect(shown()).toEqual(['08', ''])

    await user.keyboard('{Backspace}')
    expect(hours()).toHaveFocus()
    expect(shown()).toEqual(['08', ''])
  })

  it('is written whole on the way out, and not on the way from one box to the other', async () => {
    const user = setupUser()

    draw()
    await user.click(hours())
    await user.keyboard('9')
    expect(minutes()).toHaveFocus()
    expect(shown()).toEqual(['9', ''])

    await user.click(screen.getByRole('button', { name: 'posle' }))
    expect(shown()).toEqual(['09', '00'])
    expect(told).toHaveBeenLastCalledWith('09:00')
  })

  it('emptied, is nothing', async () => {
    const user = setupUser()

    draw('08:15')
    await user.clear(minutes())
    await user.clear(hours())
    await user.tab()
    await user.click(screen.getByRole('button', { name: 'posle' }))

    expect(told).toHaveBeenLastCalledWith('')
    expect(shown()).toEqual(['', ''])
  })

  it.each([
    ['clock', '10:53', ['10', '53']],
    ['limit', '7:48', ['7', '48']],
    ['limit', '2:19:48', ['2', '19']],
    ['limit', '46:00', ['46', '00']],
    ['duration', '100:00', ['100', '00']],
  ] as const)('a %s of „%s" that came so is shown so and never changed by a visit', async (kind, value, boxes) => {
    const user = setupUser()

    draw(value, { kind })
    expect(shown()).toEqual(boxes)

    await user.tab()
    await user.tab()
    await user.tab()
    await user.tab()
    await user.tab()

    expect(screen.getByRole('button', { name: 'posle' })).toHaveFocus()
    expect(told).not.toHaveBeenCalled()
  })

  it('leaves a cursor among the digits on the second press of a box and takes the whole of it on the first', async () => {
    const user = setupUser()

    draw('08:15')

    const box = hours()

    if (!(box instanceof HTMLInputElement)) {
      throw new Error('the hours are not a box')
    }

    await user.click(box)
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, 2])

    await user.click(box)
    expect(box.selectionStart).toBe(box.selectionEnd)
  })
})

describe('typing a length', () => {
  it.each([
    ['3{Tab}30', ['3', '30'], '3:30'],
    ['3:30', ['3', '30'], '3:30'],
    ['46{Tab}', ['46', '00'], '46:00'],
    ['1230', ['12', '30'], '12:30'],
    ['130{Tab}', ['1', '30'], '1:30'],
    ['100:', ['100', '00'], '100:00'],
    ['{Tab}30', ['0', '30'], '0:30'],
  ])('„%s" is „%s", with no last hour', async (typed, boxes, last) => {
    const user = setupUser()

    draw('', { kind: 'limit' })
    await user.click(hours())
    await user.keyboard(typed)
    await user.click(screen.getByRole('button', { name: 'posle' }))

    expect(shown()).toEqual(boxes)
    expect(told).toHaveBeenLastCalledWith(last)
    expect(screen.queryByText(/idu od/)).not.toBeInTheDocument()
  })

  it('says what each figure is counted in', () => {
    draw('3:00', { kind: 'limit' })

    expect(screen.getByRole('group', { name: 'Start, 2. trka' })).toHaveTextContent('h:min')
  })
})

describe('a figure that cannot be', () => {
  it.each([
    ['clock', '25:00', 'Sati idu od 0 do 23.', 'sati'],
    ['clock', '9:60', 'Minuti idu od 0 do 59.', 'minuti'],
    ['limit', '3:75', 'Minuti idu od 0 do 59.', 'minuti'],
  ] as const)('of a %s, „%s", is said under the box and marks that box alone', async (kind, value, words, which) => {
    draw(value, { kind, describedBy: 'pravilo' })

    const wrong = screen.getByRole('textbox', { name: `Start, 2. trka, ${which}` })
    const [other] = screen.getAllByRole('textbox').filter((one) => one !== wrong)

    expect(screen.getByText(words)).toBeInTheDocument()
    expect(wrong).toBeInvalid()
    expect(other).toBeValid()
    expect(wrong).toHaveAttribute('aria-describedby', 'pravilo proba-fault')
    expect(document.getElementById('proba-fault')).toHaveTextContent(words)
  })

  it('stays as it was typed on the way out, so it can be put right', async () => {
    const user = setupUser()

    draw()
    await user.click(hours())
    await user.keyboard('25')
    await user.click(screen.getByRole('button', { name: 'posle' }))

    expect(shown()).toEqual(['25', ''])
  })

  it('is said by the screen alone once the screen has refused it', () => {
    draw('25:00', { invalid: true, describedBy: 'razlog' })

    expect(screen.queryByText('Sati idu od 0 do 23.')).not.toBeInTheDocument()
    expect(hours()).toBeInvalid()
    expect(hours()).toHaveAttribute('aria-describedby', 'razlog')
  })

  it('and an empty field the screen has refused marks the hours, where the cursor goes', () => {
    draw('', { invalid: true, required: true })

    expect(hours()).toBeInvalid()
    expect(hours()).toBeRequired()
    expect(minutes()).toBeValid()
  })

  it('and half an hour nobody finished is no fault yet', () => {
    draw(':30')

    expect(hours()).toBeValid()
    expect(minutes()).toBeValid()
    expect(hours()).not.toHaveAttribute('aria-describedby')
  })
})

describe('choosing an hour', () => {
  it('offers every hour and every fifth minute, and marks the ones that are written', async () => {
    const user = setupUser()

    draw('09:05')
    expect(opener()).toHaveAttribute('aria-expanded', 'false')
    await user.click(opener())
    expect(opener()).toHaveAttribute('aria-expanded', 'true')

    const all = (of: string) =>
      within(screen.getByRole('group', { name: of }))
        .getAllByRole('button')
        .map((one) => one.textContent)

    expect(all('Sati')).toHaveLength(24)
    expect(all('Sati').at(-1)).toBe('23')
    expect(all('Minuti')).toEqual(['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'])
    expect(screen.getAllByRole('button', { pressed: true }).map((one) => one.textContent)).toEqual(['09', '05'])
  })

  it('marks nothing where nothing is written, not even midnight', async () => {
    const user = setupUser()

    draw()
    await user.click(opener())

    expect(screen.queryAllByRole('button', { pressed: true })).toEqual([])
  })

  it('an hour brings its minutes and waits for them, and the minutes end the choice', async () => {
    const user = setupUser()

    draw()
    await user.click(opener())
    await user.click(inPicker('Sati', '09'))
    expect(told).toHaveBeenLastCalledWith('09:00')
    expect(picker()).toBeInTheDocument()

    await user.click(inPicker('Minuti', '30'))
    expect(told).toHaveBeenLastCalledWith('09:30')
    expect(picker()).not.toBeInTheDocument()
    expect(opener()).toHaveFocus()
  })

  it('another hour keeps the minutes that stand there, on a step of five or not', async () => {
    const user = setupUser()

    draw('10:53')
    await user.click(opener())
    await user.click(inPicker('Sati', '11'))

    expect(told).toHaveBeenLastCalledWith('11:53')
  })

  it('minutes with no hour wait for the hour', async () => {
    const user = setupUser()

    draw()
    await user.click(opener())
    await user.click(inPicker('Minuti', '45'))
    expect(told).toHaveBeenLastCalledWith(':45')
    expect(picker()).toBeInTheDocument()

    await user.click(inPicker('Sati', '07'))
    expect(told).toHaveBeenLastCalledWith('07:45')
  })

  it('is taken away with one press and closed with another', async () => {
    const user = setupUser()

    draw('09:30')
    await user.click(opener())
    await user.click(screen.getByRole('button', { name: 'Gotovo' }))
    expect(picker()).not.toBeInTheDocument()
    expect(told).not.toHaveBeenCalled()

    await user.click(opener())
    await user.click(screen.getByRole('button', { name: 'Obriši' }))
    expect(told).toHaveBeenLastCalledWith('')
    expect(picker()).not.toBeInTheDocument()
    expect(opener()).toHaveFocus()
  })
})

describe('choosing a length', () => {
  it('offers the common limits, marks the one that is written, and takes one at a press', async () => {
    const user = setupUser()

    draw('3:00', { kind: 'limit' })
    await user.click(opener('limit'))

    const offered = within(screen.getByRole('group', { name: 'Česti limiti' })).getAllByRole('button')

    expect(offered.map((one) => one.textContent)).toEqual([
      '1:00', '1:30', '2:00', '2:30', '3:00', '3:30', '4:00', '5:00', '6:00', '7:00', '8:00', '12:00',
    ])
    expect(screen.getAllByRole('button', { pressed: true }).map((one) => one.textContent)).toEqual(['3:00'])

    await user.click(inPicker('Česti limiti', '6:00'))
    expect(told).toHaveBeenLastCalledWith('6:00')
    expect(picker('limit')).not.toBeInTheDocument()
    expect(opener('limit')).toHaveFocus()
  })

  it('takes the limit away', async () => {
    const user = setupUser()

    draw('3:00', { kind: 'limit' })
    await user.click(opener('limit'))
    await user.click(screen.getByRole('button', { name: 'Bez limita' }))

    expect(told).toHaveBeenLastCalledWith('')
  })

  it('and never a duration, which a race to a time limit has to have', async () => {
    const user = setupUser()

    draw('6:00', { kind: 'duration' })
    await user.click(opener('trajanje'))

    expect(inPicker('Česta trajanja', '24:00')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Bez|Obriši/ })).not.toBeInTheDocument()
  })
})

describe('the choice, open and closed', () => {
  it('closes on Escape from within, and gives the cursor back to the button', async () => {
    const user = setupUser()

    draw()
    await user.click(opener())
    await user.click(inPicker('Sati', '09'))
    inPicker('Sati', '09').focus()
    await user.keyboard('{Escape}')

    expect(picker()).not.toBeInTheDocument()
    expect(opener()).toHaveFocus()
  })

  it('and from a box of the field, where the cursor stays', async () => {
    const user = setupUser()

    draw()
    await user.click(opener())
    await user.click(hours())
    await user.keyboard('{Escape}')

    expect(picker()).not.toBeInTheDocument()
    expect(hours()).toHaveFocus()
  })

  it('takes that Escape for itself, and the next one is the window it stands in', async () => {
    const user = setupUser()

    draw()
    await user.click(opener())
    await user.keyboard('{Escape}')
    expect(beyond).not.toHaveBeenCalledWith('Escape')

    await user.keyboard('{Escape}')
    expect(beyond).toHaveBeenCalledWith('Escape')
  })

  it('closes on a press beside it and not on a press inside it', async () => {
    const user = setupUser()

    draw()
    await user.click(opener())
    fireEvent.mouseDown(screen.getByText('Sati'))
    expect(picker()).toBeInTheDocument()

    fireEvent.mouseDown(document.body)
    expect(picker()).not.toBeInTheDocument()
  })

  it('closes behind a reader who walks out of it with the keyboard, and lets him go on', async () => {
    const user = setupUser()

    draw()
    await user.click(opener())
    screen.getByRole('button', { name: 'Gotovo' }).focus()
    await user.tab()

    expect(picker()).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'posle' })).toHaveFocus()
  })

  it('is a toggle', async () => {
    const user = setupUser()

    draw()
    await user.click(opener())
    await user.click(opener())

    expect(picker()).not.toBeInTheDocument()
  })

  it('stands by its field again when the page moves under it', async () => {
    const user = setupUser()

    draw()

    const field = screen.getByRole('group', { name: 'Start, 2. trka' })
    const at = vi.spyOn(field, 'getBoundingClientRect')

    at.mockReturnValue(new DOMRect(40, 100, 200, 50))
    /* No width in jsdom, so the window is given one and nothing holds the sheet at its edge. */
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1280)
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(800)
    await user.click(opener())
    expect(htmlElement(picker()).style.top).toBe('158px')
    expect(htmlElement(picker()).style.insetInlineStart).toBe('40px')

    at.mockReturnValue(new DOMRect(40, 60, 200, 50))
    fireEvent.scroll(window)
    expect(htmlElement(picker()).style.top).toBe('118px')

    at.mockReturnValue(new DOMRect(40, 30, 200, 50))
    fireEvent(window, new Event('resize'))
    expect(htmlElement(picker()).style.top).toBe('88px')
    vi.restoreAllMocks()
  })
})

describe('a field the portal holds', () => {
  it('takes no key and opens no choice, and says it is held', async () => {
    const user = setupUser()

    draw('9:30', { locked: true })
    expect(hours()).toHaveAttribute('aria-disabled', 'true')
    expect(hours()).toHaveAttribute('readonly')
    expect(opener()).toHaveAttribute('aria-disabled', 'true')

    await user.click(hours())
    await user.keyboard('11')
    fireEvent.change(hours(), { target: { value: '11' } })
    await user.click(opener())
    await user.click(screen.getByRole('button', { name: 'posle' }))

    expect(picker()).not.toBeInTheDocument()
    expect(told).not.toHaveBeenCalled()
    expect(shown()).toEqual(['9', '30'])
  })

  it('and one held while the choice stands open closes it', async () => {
    const user = setupUser()
    const { rerender } = draw('09:30')

    await user.click(opener())
    expect(picker()).toBeInTheDocument()
    rerender(<Held starts="" over={{ locked: true }} />)

    expect(picker()).not.toBeInTheDocument()
  })
})

describe('coming into the field', () => {
  it('is said once, before anything in it changes, by a box or by the button', async () => {
    const user = setupUser()

    draw()
    await user.click(hours())
    await user.keyboard('930')
    await user.click(opener())
    await user.click(inPicker('Sati', '10'))
    expect(entered).toHaveBeenCalledTimes(1)
    expect(entered.mock.invocationCallOrder[0]).toBeLessThan(told.mock.invocationCallOrder[0] ?? 0)

    await user.click(screen.getByRole('button', { name: 'posle' }))
    await user.click(opener())
    expect(entered).toHaveBeenCalledTimes(2)
  })

  it('and by the button where a press on a button moves no focus', () => {
    draw()
    fireEvent.click(opener())
    fireEvent.click(inPicker('Sati', '10'))

    expect(entered).toHaveBeenCalledTimes(1)
  })

  it('again after a press beside the open choice, whoever had the focus', () => {
    draw()
    fireEvent.click(opener())
    fireEvent.mouseDown(document.body)
    fireEvent.click(opener())

    expect(entered).toHaveBeenCalledTimes(2)
  })
})
