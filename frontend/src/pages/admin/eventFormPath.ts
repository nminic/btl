import { EVENTS } from './entityForms'
import { EVENT_TABLE_PATH } from './eventTableList'
import { useMayOpen } from './mayOpen'

/**
 * WHERE THE FORM OF AN EVENT IS OPENED FROM THE CALENDAR AND FROM THE EVENT'S PAGE: the window „Podaci događaja” over
 * the screen „Događaji” for a reader who may open that screen, and the old screen for everybody else (the plan of
 * 20.12.2026, „Faza 1”: „veze iz kalendara otvaraju prozor … stari ekrani rade dalje”). Both screens read the same three
 * words of the address (`?nov=`, `?izmena=`, `?kopija=`), so a link is the same link on either.
 */
export function useEventFormPath(): string {
  return useMayOpen()(EVENT_TABLE_PATH) ? EVENT_TABLE_PATH : EVENTS.path
}
