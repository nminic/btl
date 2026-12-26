import { screen } from '@testing-library/react'

/** The box of the races of an event (`pages/event/StartLanes.tsx`), under whichever of its three names it has that day. */
const NAMED = { name: /^(Na startu|Danas na startu|Trke)$/ }

export const theLanes = (): HTMLElement => screen.getByRole('region', NAMED)

/** The same, waited for: the races are read, and may arrive, after the event has. */
export const findTheLanes = (): Promise<HTMLElement> => screen.findByRole('region', NAMED)

/** No lanes on the page. For an absence asked once something that comes after them is there. */
export const noLanes = (): boolean => screen.queryByRole('region', NAMED) === null

/** The lane of every race, in the order they stand. By the element and not by its role: the faces on a lane are a list too. */
export const everyLane = (box: HTMLElement = theLanes()): HTMLElement[] => [
  ...box.querySelectorAll<HTMLElement>('.event-lanes > li'),
]

/** The measure at the finish of a lane, as it is drawn. */
export const measureOf = (lane: HTMLElement): string => lane.querySelector('.event-lane__end')?.textContent ?? ''
