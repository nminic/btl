/**
 * WHAT EACH ROUTE'S REFUSALS ARE CALLED, AND THE SENTENCE EACH ONE GETS.
 *
 * <p>Both routes that take a link out of a message refuse by name rather than by
 * number, on purpose: `PasswordReset.decide` says at length that „no" without a
 * reason is a form somebody retries with the same password. These are the names, and
 * what the screen turns each of them into.
 *
 * <p><b>Written out by hand and held to the server in the same commit</b>, which is
 * the shape `CLAUDE.md` asks of any list a guard depends on: `refusals.test.ts` reads
 * the two Java sources, takes every reason constant they declare, and fails when one
 * is not here or when one here is not there. A reason added on the server is
 * therefore a red gate on the day it is written rather than a reader shown a code he
 * cannot read.
 *
 * <p><b>Their own module rather than a constant beside each screen</b>, which is what
 * `react/only-export-components` asks for and what the guard above wants anyway: a
 * test reading a component file to get at a constant is a test that mounts React to
 * ask a question about a table.
 */

/** `PasswordResetApi`, which names three. */
export const WHEN_SETTING_A_PASSWORD: Record<string, string> = {
  /* The link has run out, has been spent, or was never one of ours. How long it
     lasted is deliberately not repeated in the words: that number is the schema's
     (`WhatTheMessageSays.Message`, held to the column default by
     `HowLongALinkLastsMatchesTheSchemaTest`), the message that carried the link
     already said it, and a copy on a screen is a second home for a fact the server
     owns. */
  theLinkIsNotValid: 'newPassword.linkIsNotValid',
  /* One name for three causes, and that is the server's own choice, stated in its
     own comment: a blank field, the two not agreeing, and one too short all have the
     same fix, which is to type it again. The sentence therefore names all three
     rather than guessing which of them it was. */
  theFormIsNotComplete: 'newPassword.formIsNotComplete',
  thePasswordHasLeaked: 'newPassword.passwordHasLeaked',
}

/** `EmailConfirmationApi`, which names one, and says in its own comment why there is
 *  nothing a second reason could add: a token is not a field anybody edits. */
export const WHEN_CONFIRMING_AN_ADDRESS: Record<string, string> = {
  theLinkIsNotValid: 'confirmAddress.linkIsNotValid',
}

/** `EmailChangeApi`, where the link sent to a new address is opened: the link is no good, or somebody took the
 *  address while it waited, which only another address mends. What it answers the form in the settings is
 *  `WHEN_CHANGING_MY_ADDRESS` (`pages/member/myAccount.ts`). */
export const WHEN_MOVING_TO_A_NEW_ADDRESS: Record<string, string> = {
  theLinkIsNotValid: 'confirmNewAddress.linkIsNotValid',
  theAddressIsTaken: 'confirmNewAddress.addressIsTaken',
}

/**
 * `RegistrationApi`, which names three, and one of them arrives under 409 rather than
 * 400.
 *
 * <p><b>The number is the route's business and not this table's.</b> `askTheServer`
 * reads both numbers the same way because both carry a named reason, so all three land
 * here by name. A table keyed by number would have to be right about which refusal got
 * which, and it has no way to be.
 *
 * <p><b>„The address is taken" says so plainly, and that is a decision rather than a
 * choice of words.</b> `btl-produkt/ADL.md`, 08.09.2026: „Registracija na vec zauzetu
 * adresu kaze da je zauzeta." The owner weighed it against silently sending a fresh
 * link to whoever holds the box, was shown the price - anybody can then test whether an
 * address belongs to a member - and chose the explicit message. A vaguer sentence here
 * would quietly undo that, so the sentence names the thing.
 */
export const WHEN_REGISTERING: Record<string, string> = {
  /* One name for a great many causes, exactly as on the other route: a field left
     empty, a date that is not one, a town neither the codebook nor a country resolves,
     two passwords that disagree, and a password under the length. The route names none
     of them apart on purpose („Why a registration was refused, and never which field"),
     so the sentence cannot point at a field either and says what it honestly can. */
  theFormIsNotComplete: 'registration.formIsNotComplete',
  thePasswordHasLeaked: 'registration.passwordHasLeaked',
  theAddressIsTaken: 'registration.addressIsTaken',
  /* The fourth since 21.11.2026: five attempts an hour from one network, every attempt counted,
     answered 429 (owner, ADL, „Ograničenje broja pokušaja"). */
  tooManyAttempts: 'server.tooManyAttempts',
  /* Two names and one sentence (owner, 27.12.2026): what looks like a machine's, and a form whose
     time of opening the server could not read. The sentence says neither. */
  registrationNotSent: 'registration.notSent',
  registrationNotSentOpenAgain: 'registration.notSent',
}

/**
 * `POST /api/email-confirmation/resend`, which names one, and only since 21.11.2026.
 *
 * <p>Every other answer of that route is 204, on purpose: an address nobody holds, one already
 * confirmed and one waiting on exactly this letter are told the same thing. The one reason is three
 * letters for one address within the hour (owner, 21.11.2026), and it too is the same for all three,
 * because the server counts the address as typed before it looks it up. It lived beside the screen,
 * empty, until it had a name in it; here the guard in `refusals.test.ts` reads it.
 */
export const WHEN_ASKING_FOR_THE_LINK_AGAIN: Record<string, string> = {
  tooManyAttempts: 'server.tooManyAttempts',
}

/**
 * `POST /api/password-reset/request`, which names one, the same one and for the same reason as the
 * route above: three letters with a new password's link for one address within the hour (owner,
 * 21.11.2026), refused alike whether the address belongs to anybody or not.
 */
export const WHEN_ASKING_FOR_A_NEW_PASSWORD: Record<string, string> = {
  tooManyAttempts: 'server.tooManyAttempts',
}

/**
 * `TeamWriteApi`, which names six, and answers a member proposing a team.
 *
 * <p><b>The sixth, `theSeasonIsNotPaid`, is the owner's sentence word for word</b> (PDL, ODLUKA
 * 30.10.2026, „U prelaznom roku svaki ulaz u tim traži plaćenu narednu sezonu": „U tim za sezonu
 * [sezona] ulaziš kad platiš članarinu za tu sezonu. Uplatu ćeš naći na strani Moja članarina.").
 * The screen draws the same sentence INSTEAD of the form when the server says he owes the season
 * (`member/ProposeTeam.tsx`), so this entry answers a race: a fee cancelled between the drawing
 * and the press. It takes the season, which `ServerSaid` is handed.
 *
 * <p><b>Two of the five say what the form already checks at the door</b>
 * ({@code nameError} in {@code pages/admin/teamProposal.ts}, read by
 * {@code ProposeTeam.tsx}'s own {@code check}), so the sentences these two names draw
 * are the same ones a member normally never reaches the server to hear: a name already
 * taken, and a name that makes no address at all. They are answered here all the same,
 * because the door only checks the team list as it stood at the last render, and a name
 * taken a moment before this request lands is a race the form cannot see.
 */
export const WHEN_PROPOSING_A_TEAM: Record<string, string> = {
  theFormIsNotComplete: 'teams.proposeFormIncomplete',
  theCountryIsNotKnown: 'teams.proposeCountryUnknown',
  theNameMakesNoAddress: 'teams.proposeNoAddress',
  theLinkIsNotShaped: 'teams.proposeLinkNotShaped',
  theAddressIsTaken: 'teams.proposeTaken',
  theSeasonIsNotPaid: 'teams.joinWhenPaid',
  /* A description longer than 360 (PDL P13, 23.11.2026), the box's own `maxLength` being the
     door and this the race past it. The sentence is `profile.textIsTooLong`'s shape for a
     biography that is too long, about the team's words. */
  theTextIsTooLong: 'teams.proposeTextTooLong',
}

/**
 * `TeamWriteApi` once more, for the change a team's own administrator asks for
 * (`POST /api/teams/{id}/changes`, sent by `member/EditTeam.tsx` since 23.11.2026). The same
 * questions about the same form as a proposal, so the same sentences; the window and the fee are
 * not asked of a change, and everything else it turns away is one empty 404 (ADL A8).
 */
export const WHEN_CHANGING_A_TEAM: Record<string, string> = {
  theFormIsNotComplete: 'teams.proposeFormIncomplete',
  theCountryIsNotKnown: 'teams.proposeCountryUnknown',
  theNameMakesNoAddress: 'teams.proposeNoAddress',
  theLinkIsNotShaped: 'teams.proposeLinkNotShaped',
  theAddressIsTaken: 'teams.proposeTaken',
  theTextIsTooLong: 'teams.proposeTextTooLong',
}

/**
 * `TeamWriteApi` again, for the OTHER act it holds: a member leaving his team.
 *
 * <p><b>A second dictionary and not a sixth line in the one above</b>, because the two
 * are two acts at two addresses and a reader of that one should not have to work out
 * which of its names can reach which screen. One file now names the reasons of both,
 * which is why `refusals.test.ts` reads a file against the union of the screens that
 * meet it rather than against one.
 *
 * <p><b>The sentence is one the portal already draws, and that is the point.</b>
 * `membership.transferShut` is what the Članarina page says when the window is shut,
 * and its last clause is this refusal word for word - „Ako se do tada ništa ne dogovori,
 * ostaješ tamo gde jesi." A second sentence for the same fact would be the portal
 * saying one thing on one page and another here. It is the shape `WHEN_RATING_AN_EVENT`
 * already uses for two of its three.
 *
 * <p><b>And it is the one refusal this route names.</b> Everything else it turns away -
 * a team he is not in, a team that is not there, a member whose fee has lapsed - is one
 * empty 404, by ADL A8, so there is nothing for a screen to say about any of them.
 */
export const WHEN_LEAVING_A_TEAM: Record<string, string> = {
  theWindowIsShut: 'membership.transferShut',
}

/**
 * `CommentWriteApi`, which names three, and answers a member rating an event.
 *
 * <p><b>Two of the three reuse a sentence the screen already draws for a client-side
 * reason</b>, because the two questions are the same question asked twice: the button
 * that sends a rating is already disabled while any of the three marks is missing
 * ({@code event.commentNeedsMarks}), and the event page already refuses to open the
 * form at all for a race still to come ({@code event.notRunYetWhy}). Both can still
 * reach the server - a typed address, or a race the calendar has since moved - and the
 * server answers with the identical words rather than a second sentence for the same
 * fact.
 */
export const WHEN_RATING_AN_EVENT: Record<string, string> = {
  theFormIsNotComplete: 'event.commentNeedsMarks',
  theEventIsNotKnown: 'event.commentEventUnknown',
  theEventHasNotBeenRun: 'event.notRunYetWhy',
}

/**
 * `InboxWriteApi`, which names two, and answers one member writing to another about a
 * race they are both going to (`profile/WriteToMember.tsx` since 28.11.2026, PDL P10).
 *
 * <p><b>BOTH GET A SENTENCE OF THEIR OWN, AND THAT IS THE ONE PLACE THIS DICTIONARY
 * DIFFERS FROM THE ONE ABOVE IT.</b> `WHEN_RATING_AN_EVENT` points two of its three at
 * sentences the screen already draws, and gives the reason: there the two doors refuse
 * the same fact, so one sentence answers for both. Here they do not, and it was
 * measured rather than assumed:
 *
 * <ul>
 * <li>`theFormIsNotComplete` is the route's answer to a BLANK ADDRESSEE OR A BLANK
 * TITLE, or a body it could not read at all. It is emphatically NOT its answer to an
 * empty text - V13 writes `message_subject_not_blank` and deliberately writes no such
 * check over `body`, and the class says so in as many words: „AN EMPTY TEXT IS ALLOWED
 * AND AN EMPTY TITLE IS NOT". So `event.writeNeedsWords`, which is what the screen
 * says while the box is empty, would be the nearest sentence rather than the true one,
 * and `ServerSaid`'s own note says why that is the worse answer of the two: it „tells
 * the reader to fix something that is not wrong". Nothing the reader can type produces
 * this refusal; the screen fills both fields itself, so it says so.
 * <li>`theMemberIsNotKnown` has no sentence anywhere on the portal to borrow. The
 * nearest are `theRaceIsNotKnown` and `theEventIsNotKnown`, which are about other
 * things on other screens, so this one is written in their family and in their words.
 * </ul>
 *
 * <p><b>IT IS ONE SENTENCE FOR TWO STATES AND THAT IS THE SERVER'S DECISION, NOT A
 * CHOICE OF WORDS HERE.</b> `THE_MEMBER_IS_NOT_KNOWN` covers both a number nobody
 * holds and a member whose membership has lapsed, and says why: „PDL P11 says the two
 * get the same outcome, and a caller who could tell them apart would be reading which
 * numbers belong to hidden members off the difference." A sentence naming either state
 * would hand back exactly that difference, so this one names neither.
 *
 * <p><b>AND IT IS REACHABLE, which is why it is answered at all.</b> The envelope is
 * only drawn beside a member the served list carries, but `memberShown` asks `active`
 * at the moment the row is written - so a membership that lapses between the drawing
 * and the press is this refusal. That is the same race `WHEN_PROPOSING_A_TEAM` names
 * for a name taken a moment before the request lands.
 */
export const WHEN_WRITING_TO_A_MEMBER: Record<string, string> = {
  theFormIsNotComplete: 'event.writeFormIncomplete',
  theMemberIsNotKnown: 'event.writeMemberUnknown',
}

/**
 * `AttendanceWriteApi`, which names one, and answers the switch that says a member is going to
 * a race (`event/GoingToEvent.tsx`, by the race since 28.11.2026, PDL P6).
 *
 * <p><b>IT IS REACHABLE FROM THE SCREEN, AND THAT IS WHY IT HAS A SENTENCE.</b> The page hides
 * the switch once the event is past by its own day, and its day is the Belgrade one
 * (`clock/context.ts`, `realToday`, since 20.10.2026), the server's own. It was the day in UTC
 * until then, and for the first hour of a Belgrade day in winter and the first two in summer
 * the switch was still drawn on the event of the day before. It is still reachable by a tab
 * left open across midnight, where the clock looks again only once a minute or on return to
 * the tab, and a press meets `theEventHasBeenRun`. The sentence says what happened and what is
 * true of the event, and asks nothing of the reader he could change.
 *
 * <p><b>Somebody the server does not let say it is not here, on purpose.</b> A member whose fee
 * has lapsed, or an account that races for nobody, is answered 404, the answer of an address
 * that maps nothing (ADL A8), and that is no reason with a name; the general sentence for a bare
 * number is what such a reader is shown, if a lapse lands between the drawing and the press.
 */
export const WHEN_SAYING_YOU_ARE_GOING: Record<string, string> = {
  theEventHasBeenRun: 'event.goingRunAlready',
}
