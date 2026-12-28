/** What was asked to be brought into sight, and how. jsdom lays nothing out and has no `scrollIntoView`, so one is put on. */
export function recordScrolls(): { seen: { at: Element; how: unknown }[]; stop: () => void } {
  const seen: { at: Element; how: unknown }[] = []

  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value(this: Element, how?: unknown) {
      seen.push({ at: this, how })
    },
  })

  return {
    seen,
    stop: () => {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    },
  }
}
