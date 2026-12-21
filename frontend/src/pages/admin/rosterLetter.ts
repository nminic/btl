/**
 * WHAT THE ROUTES OF THE LETTERS OF THE COLUMN AKCIJE REFUSE, in the words of the window before a letter (phase 4 of
 * the screen „Takmičari”): `RosterLetterApi` for a new link, the reset and the reminder, and `MemberInvitationApi` for
 * the invitation, which takes the same check of the last sending from this window (owner, 21.12.2026, (e): „Server
 * odbija drugo slanje ako je u međuvremenu poslato novije”).
 */
export const WHEN_SENDING_A_LETTER: Record<string, string> = {
  aNewerOneWent: 'rosterScreen.letterRefused.aNewerOneWent',
  notThisLetter: 'rosterScreen.letterRefused.notThisLetter',
  thePostDidNotTakeIt: 'rosterScreen.letterRefused.thePostDidNotTakeIt',
}

/** The one bare number a route of a letter gives a meaning to: the relay did not take it. */
export const WHAT_THE_NUMBER_SAYS_OF_A_LETTER: Record<number, string> = {
  503: 'rosterScreen.letterRefused.thePostDidNotTakeIt',
}
