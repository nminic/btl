import { Component, type ReactNode } from 'react'

/** The links in the words about an event (`.event__said`, `EventDetail.tsx`), in the order they are read in. */
const linksInTheWords = () => [...document.querySelectorAll<HTMLElement>('.event__said a')]

/**
 * A READER ON A LINK IN THE WORDS STAYS ON IT WHEN THE PAGE THAT WAS WAITED FOR IS DRAWN. On the day of the race the words
 * can stand on the page while the runs hang, and a result of the reader's day then draws the page after the race, with
 * the words under it: they are another part of the page's tree there, so they are drawn anew and the keyboard would be
 * left on nothing. A class, because what had the keyboard has to be read before the page is changed.
 */
export class KeepsThePlaceInTheWords extends Component<{ children: ReactNode }> {
  getSnapshotBeforeUpdate(): number {
    return linksInTheWords().findIndex((link) => link === document.activeElement)
  }

  componentDidUpdate(_props: unknown, _state: unknown, at: number): void {
    /* Only a keyboard left on nothing is given back: one that has been put somewhere else stays there. */
    if (at >= 0 && document.activeElement === document.body) {
      linksInTheWords()
        .slice(at, at + 1)
        .forEach((link) => link.focus())
    }
  }

  render(): ReactNode {
    return this.props.children
  }
}
