/**
 * What a cell of the shared table says where it is not a telephone: its words without the ones drawn on a
 * telephone only (`table__phone-only`, `styles/table.css`). jsdom applies no stylesheet, so `textContent`
 * holds both sides of the query at once, and no reader ever hears the two together.
 */
export function offAPhone(element: Element): string {
  const copy = element.cloneNode(true) as Element

  copy.querySelectorAll('.table__phone-only').forEach((one) => one.remove())

  return copy.textContent ?? ''
}
