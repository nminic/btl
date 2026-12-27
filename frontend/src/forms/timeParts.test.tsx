import { screen } from '@testing-library/react'
import { must } from '../test/at'
import { renderWithI18n } from '../test/render'
import { FORMS } from './definitions'
import { FormRenderer } from './FormRenderer'

/**
 * THE TIME OF A RESULT KEEPS ITS THREE BOXES AND STANDS IN ONE FRAME (owner, 27.12.2026: „vreme rezultata zadržava tri polja
 * i dobija isti izgled"), on every form that asks for one: the form is found by the three fields and not named here.
 */
const PARTS = ['hours', 'minutes', 'seconds']
const OF_A_RESULT = Object.entries(FORMS).filter(([, form]) =>
  PARTS.every((name) => form.fields.some((field) => field.name === name)),
)

it('is asked for by the two forms of a result', () => {
  expect(OF_A_RESULT.map(([file]) => file).toSorted()).toEqual(['prijava-sa-trke.form.json', 'unos-rezultata.form.json'])
})

it.each(OF_A_RESULT)('is three boxes of one frame and nothing else in it, with no choice beside them: %s', (_, form) => {
  renderWithI18n(<FormRenderer form={form} onSubmit={vi.fn()} />)

  const boxes = [/^Sati/, /^Minuti/, /^Sekunde/].map((name) => screen.getByLabelText(name))
  const frame = must(boxes[0]?.closest<HTMLElement>('.timeparts'), 'the frame')

  expect([...frame.querySelectorAll('input, select, button')]).toEqual(boxes)
  expect(document.querySelectorAll('.timeparts')).toHaveLength(1)
  /* The colons are drawn before the second and the third by the sheet, and stand on the box of each. */
  expect(frame.querySelectorAll('.timeparts__one')).toHaveLength(3)
})
