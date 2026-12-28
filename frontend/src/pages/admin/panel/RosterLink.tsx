import type { ComponentProps } from 'react'
import { Link } from 'react-router'
import { rememberRosterTerm } from '../../../session/theRosterChoiceOfTheReader'

/**
 * A LINK OF THE PANEL TO „TAKMIČARI”, which lets go of the words searched for there. Such a link says a number and names
 * the filters that make it, and the words kept from before would narrow the list under it, so it would show fewer than it
 * said (review of PR 1090). Only the panel's links: a return through the menu or by Back keeps the words (PDL, „Pamti se”).
 *
 * <p>Only a plain press lets go of them: with Ctrl, Cmd, Shift or Alt the list opens elsewhere (`Link` leaves such a press
 * to the browser) and this tab stays on the panel with the words it had (review of PR 1113). The middle button is no click.
 */
export function RosterLink(props: Omit<ComponentProps<typeof Link>, 'onClick'>) {
  return (
    <Link
      {...props}
      onClick={(pressed) => {
        if (!(pressed.ctrlKey || pressed.metaKey || pressed.shiftKey || pressed.altKey)) {
          rememberRosterTerm('')
        }
      }}
    />
  )
}
