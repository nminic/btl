import { screen, within } from '@testing-library/react'
import { must } from './at'
import type { Pressing } from './user'

/** A field of time (`forms/TimeField.tsx`) by what it is called: „Start, 2. trka", „Limit, 1. trka". It is a group of
 *  two boxes, so the cases that read and write one ask for it here. */
export const timeField = (name: string | RegExp): HTMLElement => screen.getByRole('group', { name })

/** Its two boxes, the hours and the minutes. */
export function boxesOfTime(field: HTMLElement): [HTMLInputElement, HTMLInputElement] {
  const [hours, minutes] = within(field).getAllByRole<HTMLInputElement>('textbox')

  return [must(hours, 'the box of the hours'), must(minutes, 'the box of the minutes')]
}

/** What stands in it, „09:00", and nothing where both boxes are empty. */
export function timeIn(field: HTMLElement): string {
  const [hours, minutes] = boxesOfTime(field).map((one) => one.value)

  return hours === '' && minutes === '' ? '' : `${String(hours)}:${String(minutes)}`
}

export async function emptyTime(user: Pressing, field: HTMLElement): Promise<void> {
  const [hours, minutes] = boxesOfTime(field)

  await user.clear(minutes)
  await user.clear(hours)
}

/** Typed from the hours on, over whatever stood there, and left the way a reader leaves it, by the Tab key. */
export async function typeTime(user: Pressing, field: HTMLElement, what: string): Promise<void> {
  await emptyTime(user, field)
  await user.type(boxesOfTime(field)[0], what)

  while (field.contains(document.activeElement)) {
    await user.tab()
  }
}
