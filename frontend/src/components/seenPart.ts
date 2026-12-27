/** A keyboard takes far more than this of the screen; a scrollbar across the foot of a window takes far less,
 *  and `innerHeight` counts that one too.
 *
 *  <p>Not raised past the address bar of a telephone (about 56): the bar a telephone or a tablet draws for a
 *  keyboard attached to it is of about that height too, and it lies over the page. Taken for a keyboard, the
 *  address bar costs a bubble that stands that much higher; taken for nothing, that bar would cover it. */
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

  return { top: view.offsetTop, bottom: view.offsetTop + view.height }
}
