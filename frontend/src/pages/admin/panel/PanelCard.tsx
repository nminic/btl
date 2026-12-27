import { useId, type ReactNode } from 'react'
import './PanelCard.css'

type Props = {
  /** The heading of the block, already in the language of the reader. */
  title: string
  /** What stands in the row of the heading: a number beside it, or a choice of the period at its far end. */
  beside?: ReactNode
  /** The block that takes the whole width of the panel, over the two columns. */
  wide?: boolean
  children: ReactNode
}

/**
 * THE FRAME OF ONE BLOCK OF THE PANEL THE ADMINISTRATION OPENS ON (owner, 27.12.2026, PDL „Početni panel administracije se
 * pravi po nacrtu”): the heading, the edge and the space, and nothing about what is inside. Every block of the panel is
 * drawn in it, so five blocks written on three branches are one shape.
 *
 * It is a region named by its own heading, so a reader who moves by landmarks hears which block he is in.
 */
export function PanelCard({ title, beside, wide = false, children }: Props) {
  const heading = useId()

  return (
    <section className={wide ? 'panel-card panel-card--wide' : 'panel-card'} aria-labelledby={heading}>
      <div className="panel-card__head">
        <h2 className="panel-card__title" id={heading}>
          {title}
        </h2>
        {beside}
      </div>
      {children}
    </section>
  )
}
