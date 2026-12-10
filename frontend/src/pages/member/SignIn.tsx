import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { AskedLabel } from '../../forms/AskedLabel'
import { useI18n } from '../../i18n/useI18n'
import { ServerSaid } from '../account/ServerSaid'
import type { Answer } from '../account/askTheServer'
import { useRole } from '../../roles/useRole'
import { moderatorAtTheKeyboard, signInWith, whoTheServerSaysIAm } from '../../session/theServer'
import { useSession } from '../../session/useSession'
import { backAfterSignIn } from './backAfterSignIn'
import './Member.css'

/**
 * SIGNING IN, WHICH SINCE 20.09.2026 IS A CONVERSATION WITH THE SERVER RATHER THAN A
 * QUESTION TO THE READER.
 *
 * <p>It was a `select` of members until that day, and the note above it said so: „Do
 * tada biraš ko si i portal ti veruje na reč." Both are gone, and this paragraph is
 * here instead of that sentence because a note claiming a prototype that no longer
 * exists is an instruction to the next reader to put it back.
 *
 * <p><b>THE ROLE IS NOT SOMETHING THE READER PICKS AND NOT SOMETHING THIS FORM
 * DECIDES.</b> The form sends an address and a password; the server answers 204 and an
 * empty body; the role comes from `GET /api/me` afterwards and from nowhere else. That
 * order is the whole of the increment: a role taken off this screen would be a role the
 * person at the keyboard chose, and the administration is behind it.
 *
 * <p><b>Every refusal is one refusal, and that is the server's decision rather than
 * this screen's caution.</b> `SignIn` (backend) answers the same bare 401 to an address
 * nobody has, a wrong password, an account with no password, an address nobody has
 * confirmed and an account that is shut, and says why in its own words: told apart,
 * this form becomes a way of asking the portal who its members are. So there is nothing
 * in the answer to tell apart, and the one sentence below names both of the things it
 * can be. It carries no number of tries and no length of lock: those are
 * `SignIn.ENOUGH_MISSES_TO_LOCK` and `SignIn.LOCKED_FOR` on the server, and a copy of
 * them on a screen is a second home for a fact the server owns.
 *
 * <p><b>THE WAY TO A FORGOTTEN PASSWORD IS HERE, AND SINCE 28.09.2026 IT LEADS
 * SOMEWHERE.</b> ~~There is no way to a forgotten password from here: PDL records that
 * the road exists („link na mejl, pa unos nove lozinke") and `NewPassword` is the far
 * end of it, but the screen that asks for the message to be sent is not built, so a
 * link to it would point at nothing.~~ That was true until `ForgottenPassword` was
 * written and is the sentence this one replaces: a note claiming a screen that now
 * exists is an instruction to the next reader to take it away again.
 *
 * <p><b>The link is called what the portal has been calling it in messages already
 * posted</b>, „Zaboravljena lozinka" - `mail/sr.properties` sends a member whose link
 * ran out „sa strane za prijavu, na „Zaboravljena lozinka"", and the two sentences the
 * other screens draw for a spent link („Zatraži novu sa strane za prijavu") point at
 * this same page. That name is therefore not a caption chosen here, and
 * `forgottenPassword.test.tsx` reads it out of the properties file rather than writing
 * it down a second time.
 *
 * <p><b>Nothing here writes what it is given anywhere but into the body of one
 * request</b> - not to the console, not into an address, not into storage, and not into
 * anything it draws. `signIn.test.tsx` holds that by sweeping, the same way
 * `newPassword.test.tsx` does for the other screen that carries a password.
 */
export function SignIn() {
  const { locale, t } = useI18n()
  const navigate = useNavigate()
  const { state } = useLocation()
  const { theServerSignedMeIn, theServerLetSomebodyIn, handovers, signOut } = useSession()
  const { become } = useRole()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [asking, setAsking] = useState(false)
  /**
   * What stands between the reader and the portal, or null while nothing does.
   *
   * One state and not two, because the two would have to agree: „the server refused"
   * and „the server let me in and will not say who I am" are different sentences about
   * the same moment, and held apart they can both be on screen at once. `done` is not
   * one of them - a sign in that went through leaves this screen.
   */
  const [trouble, setTrouble] = useState<Exclude<Answer, { got: 'done' }> | 'noWho' | null>(null)
  /** Nothing typed yet: the button, the reason beside it and the refusal on submit
   *  all have to agree about it, so it is worked out once. Both fields, because the
   *  server refuses a blank one of either (`@NotBlank`) and being told so by a round
   *  trip is being told so late. */
  const nothingTyped = email === '' || password === ''

  async function send(): Promise<void> {
    setAsking(true)

    const said = await signInWith(email, password)

    if (said.got !== 'done') {
      setTrouble(said)
      setAsking(false)
      return
    }

    /* THE SERVER HAS LET SOMEBODY IN, and the portal says so now and not when it learns who (security
       review of PR 892, low). If the question below fails (`noWho`) nothing else would ever move the
       count, and the visit's own `GET /api/me`, asked about the person who was there before, would be
       believed when it landed and would draw him over this one. */
    theServerLetSomebodyIn()

    /* THE SECOND HALF, AND IT IS NOT OPTIONAL. 204 says the cookie is set and says
       nothing about who it belongs to. Everything the portal then draws - the
       navigation, the administration, what a moderator may open - hangs off the role,
       and this is the only place it comes from. */
    const handedWhenAsked = handovers()
    const who = await whoTheServerSaysIAm()

    /* THE COUNT WHEN THE QUESTION GOES OUT, as every other writer of `GET /api/me` keeps it (PENDING, PR 897,
       review and security review, low: „`SignIn` usvaja sopstveni `/api/me` bez brojača"). Read AFTER the
       move above, which is this screen's own and must not count against it. If it has moved by the time the
       answer lands, somebody signed out or signed in again while the question was out (the form can be walked
       away from and used by another person), and this answer is about a session that is no longer the one
       there is: it is not written over it. */
    if (handovers() !== handedWhenAsked) {
      setAsking(false)
      return
    }

    if (who === null) {
      /* THE PERSON WHO WAS ON THE SCREEN BEFORE IS TAKEN OFF IT (PENDING, PR 897 security review, low). The
         ground is the 204 the sign in was answered with above: the cookie is the new person's now, so a
         screen that goes on drawing the old one's role and administration draws somebody the server no
         longer knows. DERIVED, not the owner's word, and not from „kad server odgovori, odlučuje server"
         (PDL P8, with PR 888), which this branch cannot rest on: here `/api/me` has NOT answered (review of
         PR 902, note). The role goes with the account, and the sentence below says what is true: the
         session is open and the portal does not know whose. */
      signOut()
      become('visitor')
      /* Signed in on the server and unknown to the portal. Said out loud rather than
         guessed at with a role: a guess here is a guess about what somebody may do.
         Its own sentence rather than one of `ServerSaid`'s four, because all four of
         those say „ništa nije promenjeno" in one way or another and here something
         did: the session is open and the cookie is in the browser. */
      setTrouble('noWho')
      setAsking(false)
      return
    }

    /* The role and, for a moderator, the boxes the server says are his (owner, PDL 06.12.2026,
       „Moderator koji se prijavi radi na ekranu po svojim pravima"), handed over through the one
       home `useTheServersSession` hands them over through. */
    become(who.role, moderatorAtTheKeyboard(who))
    /* THE WHOLE OF WHAT THE ANSWER SAID, and not the account on its own. Two facts have
       already been left out of this call one at a time and each cost a screen: the basis
       a member's own fee is held on, without which „Moja clanarina" read „I was not told"
       until the visit was refreshed (21.09.2026), and the MEMBER NUMBER, without which a
       member who had just signed in was nobody the portal could draw - all eleven screens
       of his own answered „Ovaj deo je za takmicare", the line below sent him to the
       first of them, and that is what the owner ran into on 24.09.2026.

       Handed over whole rather than picked apart, and <b>that is worth exactly one thing
       rather than the two this comment used to claim</b>. It said „a field that arrives
       on `/api/me` tomorrow is a field this call already carries", and a review called
       that false; measured here 25.09.2026 rather than argued: a fourth REQUIRED field on
       `WhoTheServerSaysIAm`, filled in by the reader, gives `tsc -b --force` exit code 0
       and not one complaint. `theServerSignedMeIn` names three fields, so anything else
       on the object is dropped in silence - which is this very fault's shape, and the
       reason this comment must not promise the next reader that it is handled.

       What passing the whole object DOES buy is that the three cannot be put in each
       other's places by counting wrong. It does not make them safe: measured the same
       day, writing `memberNumber: who.membershipBasis` compiles clean, because
       `MembershipBasis | null` goes into `string | null` without a word. */
    theServerSignedMeIn(who)
    /* BACK TO THE SCREEN THAT ASKED FOR A SIGN IN, where one did and it is an address of this portal, and
       to his profile otherwise, as always (owner, 07.11.2026, PDL „Prijava vraća čitaoca na adresu sa
       koje je došao”; `backAfterSignIn.ts`). */
    navigate(backAfterSignIn(state, window.location.origin) ?? `/${locale}/moj-profil`)
  }

  return (
    <div className="member">
      <h1>{t('signIn.title')}</h1>

      <form
        className="member__form"
        onSubmit={(event) => {
          event.preventDefault()

          /* Nothing typed is nothing to send. Left to an attribute alone, pressing
             this sent two empty strings and spent a round trip on a refusal the screen
             could see coming. */
          if (nothingTyped || asking) {
            return
          }

          void send()
        }}
      >
        {/* The rule every field on the portal keeps since 12.08.2026, this one
            included: a star and `aria-required` (forms/AskedLabel.tsx). */}
        <div className="rankings__field">
          <AskedLabel id="sign-in-email">{t('signIn.email')}</AskedLabel>
          <input
            id="sign-in-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-required="true"
          />
        </div>

        <div className="rankings__field">
          <AskedLabel id="sign-in-password">{t('signIn.password')}</AskedLabel>
          {/* No rule beside this one, and that is deliberate. The owner kept seven
              such rules on 31.08.2026 and added an eighth on 20.09.2026, beside the
              field where a NEW password is chosen; this field takes one that already
              exists, where a rule about length is advice to somebody who has nothing
              left to change. */}
          <input
            id="sign-in-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-required="true"
          />
        </div>

        {/* Told off, not switched off, as everywhere else on the portal
            (RateEvent.tsx, PendingQueue.tsx, Pager.tsx, GoingToEvent.tsx):
            `disabled` takes the button out of the tab order and takes the
            reason with it. */}
        <button
          type="submit"
          className="button button--primary"
          aria-disabled={nothingTyped || asking}
          aria-describedby={nothingTyped ? 'sign-in-waits' : undefined}
        >
          {asking ? t('signIn.sending') : t('signIn.submit')}
        </button>

        {nothingTyped && (
          <p id="sign-in-waits" className="rate__hint" role="status">
            {t('signIn.needsBoth')}
          </p>
        )}
      </form>

      {/* OUTSIDE THE FORM, because it is a way out of it rather than another thing to
          press in it: inside, a reader tabbing from the password field would meet it
          before the button that signs him in. The words are the ones the messages
          already use for this page. */}
      <p className="member__way-out">
        <Link to={`/${locale}/zaboravljena-lozinka`}>{t('signIn.forgotten')}</Link>
      </p>

      {/* THE WAY TO JOINING, FROM THE ONE SCREEN WHERE SOMEBODY WITHOUT AN ACCOUNT MAY BE LOOKING (owner,
          21.11.2026, PDL „Zaglavlje za posetioca"; the sentence is the one the decision gives, „Nemaš nalog?
          Učlani se"). The header of a visitor on a desktop draws „Prijavi se" as a person, and this is what
          stays for a visitor who came here by it and has no account yet. A link of its own, outside the
          form for the reason the one above is. */}
      <p className="member__way-out">
        <Link to={`/${locale}/registracija`}>{t('signIn.noAccount')}</Link>
      </p>

      {trouble === 'noWho' && (
        <p className="field__error" role="alert">
          {t('signIn.noWho')}
        </p>
      )}

      {trouble !== null &&
        trouble !== 'noWho' &&
        (trouble.got === 'wrong' && trouble.status === 401 ? (
          <p className="field__error" role="alert">
            {t('signIn.refused')}
          </p>
        ) : (
          /* Everything else is the server saying something this screen has no better
             word for, and `ServerSaid` already has the four sentences. The map of named
             refusals is empty because `SignInApi` names none: it declares no reason
             constant at all, which is what `refusals.test.ts` reads the other two
             routes' by. */
          <ServerSaid answer={trouble} refusals={{}} />
        ))}
    </div>
  )
}
