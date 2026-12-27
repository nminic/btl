/** A keyboard takes far more than this of the screen; a scrollbar across the foot of a window takes far less,
 *  and `innerHeight` counts that one too. */
const MORE_THAN_A_SCROLLBAR = 40

/**
 * THE PART OF THE WINDOW A READER SEES, measured the way a box is (`getBoundingClientRect`), from its top edge
 * to its foot. It is less than the window while the keyboard of a telephone is open: Chrome on Android and Safari
 * leave the page its height and draw the keyboard over it, and only `visualViewport` says how much is left.
 *
 * <p>The whole window where nothing is over it, where the browser has no `visualViewport`, and where the reader
 * has pinched the page larger: the part seen is then a piece of the page he moves about by hand, and something
 * that ran after it would cover what he zoomed in to read.
 */
export function seenPart(): { top: number; bottom: number } {
  const view = window.visualViewport

  if (!view || view.scale > 1.01 || window.innerHeight - view.height <= MORE_THAN_A_SCROLLBAR) {
    return { top: 0, bottom: window.innerHeight }
  }

  return { top: view.offsetTop, bottom: Math.min(window.innerHeight, view.offsetTop + view.height) }
}
