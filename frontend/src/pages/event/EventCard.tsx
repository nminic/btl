import { useId, type ReactNode } from 'react'
import './AfterRace.css'

/** A box on the page of an event: its heading, what stands at the end of that line (a key, a choice), and what is in it. */
export function EventCard({
  title,
  aside,
  className,
  children,
}: {
  title: string
  aside?: ReactNode
  className?: string
  children: ReactNode
}) {
  const id = useId()

  return (
    <section className={className === undefined ? 'profile__card' : `profile__card ${className}`} aria-labelledby={id}>
      <div className="event-page__box-head">
        <h2 className="profile__card-title" id={id}>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  )
}
