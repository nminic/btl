import type { ComponentProps } from 'react'
import { Link } from 'react-router'
import { rememberRosterTerm } from '../../../session/theRosterChoiceOfTheReader'

/**
 * A LINK OF THE PANEL TO „TAKMIČARI”, which lets go of the words searched for there. Such a link says a number and names
 * the filters that make it, and the words kept from before would narrow the list under it, so it would show fewer than it
 * said (review of PR 1090). Only the panel's links: a return through the menu or by Back keeps the words (PDL, „Pamti se”).
 */
export function RosterLink({ onClick, ...rest }: ComponentProps<typeof Link>) {
  return (
    <Link
      {...rest}
      onClick={(pressed) => {
        rememberRosterTerm('')
        onClick?.(pressed)
      }}
    />
  )
}
