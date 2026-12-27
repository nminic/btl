/** That the reader is going: a tick in a circle, in the blue of his own rows. The circle and the tick are two shapes in two
 *  colours the sheet names, so the mark reads on a gold tile as well. A drawing, and the word is beside it. */
export function GoingTick() {
  return (
    <svg className="going-tick" viewBox="0 0 16 16" aria-hidden="true">
      <circle className="going-tick__disc" cx="8" cy="8" r="8" />
      <path
        className="going-tick__line"
        d="M4.4 8.4 7 11l4.7-5.5"
        fill="none"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** A head and shoulders, before the number of members going. A drawing: the number is said in a sentence. */
export function PersonMark() {
  return (
    <svg className="person-mark" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
      <circle cx="6" cy="3.2" r="2.6" />
      <path d="M.9 11.6c0-3 2.2-4.8 5.1-4.8s5.1 1.8 5.1 4.8z" />
    </svg>
  )
}
