import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useParams } from 'react-router'
import { seenPart } from '../components/seenPart'
import { Toast } from '../components/Toast'
import { useToast } from '../components/useToast'
import { useFilterParams } from '../app/useFilterParams'
import { registracija } from '../forms/definitions'
import { FormRenderer } from '../forms/FormRenderer'
import type { FormValues } from '../forms/types'
import { REFERRAL_CODE } from '../data/pricing'
import { askTheServer, type Answer } from './account/askTheServer'
import { whereThisVisitCameFrom } from '../app/countVisits'
import { aStampOldEnough, untilOldEnough, whenTheFormWasOpened } from './account/formOpened'
import { WHEN_ASKING_FOR_THE_LINK_AGAIN, WHEN_REGISTERING } from './account/refusals'
import { ServerSaid } from './account/ServerSaid'
import { useSend, useSent } from './sent'
import type { Locale } from '../i18n/config'
import { useI18n } from '../i18n/useI18n'

/**
 * One value of the form, as a string, whatever it really is.
 *
 * <p><b>Not `String(...)`, and that is a fault this would otherwise have had.</b> A
 * field the form has hidden is not in the values at all - the parent's signature for
 * anybody sixteen or over - and `String(undefined)` is the nine letters of the word,
 * which would have travelled to the server as somebody's answer. Anything that is not
 * a string is nothing here instead, which is what the route reads a blank as
 * (`isNothing`).
 */
function written(values: FormValues, name: string): string {
  const value = values[name]

  return typeof value === 'string' ? value : ''
}

/**
 * THE BODY `/api/registration` TAKES, BUILT NAME BY NAME AND NEVER BY SPREADING.
 *
 * <p><b>Why every field is written out rather than `{ ...values }`.</b> A mismatch of
 * names is the one fault on this road that says nothing: the route reads a name it
 * does not find as `null`, answers „the form is not complete", and names no field, so
 * a reader is told to fix something and nobody - him or us - can tell what. Written
 * out, the two lists can be read side by side against `RegistrationApi.Typed`.
 *
 * <p><b>And spreading would send the wrong value for the one field that has two.</b>
 * `passwordRepeat` is read out of `agreeing` and not out of `values`, which is what
 * makes a mismatch a mismatch on the server as well; spread, both boxes would travel as
 * the same string and every mistyped repeat would be a success. `referredBy` is the
 * other way round: it is not a field of the form at all, so no spread could ever
 * produce it.
 *
 * <p>~~The form also carries a `photo`, whose value is the NAME OF A FILE ON SOMEBODY'S
 * DISK, so spreading would send a stranger's file name for nothing.~~ <b>That reason
 * went on 28.09.2026 with the field itself</b> (owner: „Profilna sekcija se sa slikom i
 * svojim recima izbacuje iz registracione forme - to ce clan popunjavati naknadno kad
 * bude odobren"). The picture is now given to `POST /api/me/photo` once the account is
 * live, so there is no picture in these values to leave out.
 *
 * @param values what the form sends, already trimmed and with hidden fields gone
 * @param agreeing the fields that only agree with another one, which is the repeated
 *   password: the route asks for it by name, and what travels is what was really typed
 * @param referral the code this member arrived by, or nothing
 * @param language the language of the page the form was typed on, which is where his mail
 *   starts: the owner's answer of 10.10.2026, „registracija nosi jezik strane na kojoj je
 *   kucana kao početni izbor (cena: jedno polje u zahtevu)", chosen over a control on the form.
 *   Like `referredBy` it is not a field of the form, so no spread could produce it either
 */
function theBody(
  values: FormValues,
  agreeing: FormValues,
  referral: string | null,
  language: Locale,
): object {
  return {
    firstName: written(values, 'firstName'),
    lastName: written(values, 'lastName'),
    fatherName: written(values, 'fatherName'),
    /* AS IT IS HANDED, because the form has already put it in the shape the route reads.
       A date field HOLDS what the region reads, dd/mm/gggg, and `Typed.birthDate` is read
       by `LocalDate.parse`, which takes yyyy-mm-dd and nothing else: sent as the box holds
       it, „12/04/1985" is not a day and EVERY registration is refused with „the form is
       not complete" naming no field. That crossing was made here, through `storedDate`,
       until 02.10.2026; the owner decided that day that it has ONE place for every form
       (`btl-produkt/PDL.md`, „Odluke iz ciscenja nalaza"), which is the door `FormRenderer`
       hands its values through (`forms/records.ts`, `storedDates`). Made here as well, it
       would be made twice, and `storedDate` over yyyy-mm-dd throws. */
    birthDate: written(values, 'birthDate'),
    gender: written(values, 'gender'),
    /* A BOOLEAN AND NOT THE WORD „yes", and this was a real fault rather than a
       tidying: the form offers the strings `yes` and `no` (`registracija.form.json`)
       and `Typed.beginner` is a `Boolean`. Jackson does not translate one into
       the other - it refuses the whole request before the handler runs at all, so what
       came back was not even „the form is not complete" but a bare 400 with no reason
       in it, which this screen would have had to call „the server answered 400". */
    beginner: values.beginner === 'yes',
    email: written(values, 'email'),
    password: written(values, 'password'),
    /* What the second box really holds, not the first one sent twice. Whether they
       agree is the server's question as well as the form's, and a screen that answered
       it by copying would make every mismatch a success - which `NewPassword.tsx` calls
       a mistake in as many words. */
    passwordRepeat: written(agreeing, 'passwordRepeat'),
    address: written(values, 'address'),
    /* THE TOWN GOES BY NAME AND COUNTRY, AND `placeId` IS DELIBERATELY NOT SENT.
     *
       The server takes a town in exactly one of two shapes and refuses both together
       (`ATownFromTheCodebookOrTyped`): a town of the codebook by its GeoNames number
       alone, which brings its own country, or a name typed by hand together with a
       country code. So this is not a preference but the only shape of the two this form
       can fill: `PlaceField` writes the town's NAME and its country code, never the
       GeoNames mark that `placeId` means, and a mark has no source anywhere in the
       values.
     *
       PDL of 11.08.2026 is still kept, by the screen rather than by the body: a town
       the codebook recognises has its country switched off beside it, so nobody can
       put Belgrade in France.
     *
       **What the server does with the name it is sent is keep it, and nothing more.** It
       stores the text as typed, with the country, and never looks the name up in the
       codebook: the one lookup it makes by a town is the one by GeoNames number, and no
       number arrives from this form (`RegistrationApi` hands `placeId`, `city` and
       `country` to `ATownFromTheCodebookOrTyped.of`, and what it writes is what that
       answers). A name and a country are therefore not resolved to a row of the codebook,
       however many towns carry that pair, and no count of such pairs is written here: it
       is the codebook's to change. (This comment used to say that a registration resolves
       to the row the country query returns first. The server does not do that.) */
    city: written(values, 'city'),
    country: written(values, 'country'),
    idNumber: written(values, 'idNumber'),
    phone: written(values, 'phone'),
    /* The box for the league's community on Viber (owner, PDL P36, 20.11.2026), a tick and never a word:
       the server keeps the moment it was ticked and sends nothing to Viber (P22, „Vodi se ručno"). */
    viberCommunity: values.viberCommunity === true,
    shirtSize: written(values, 'shirtSize'),
    /* ~~`bio`, which this form asked for at the moment of joining.~~ It went on
       28.09.2026 with the picture beside it, and `RegistrationApi.Typed` no longer
       declares it. Sending it anyway would be a key nothing reads, which is the one
       shape this body is written out name by name to make impossible. Where the words
       go now is `PUT /api/me`, from `member/ProfileBio.tsx`, and that road puts them in
       front of a moderator before anybody else reads them. */
    healthStatement: values.healthStatement === true,
    parentConsent: written(values, 'parentConsent'),
    parentRelation: written(values, 'parentRelation'),
    /* `null` and never the empty string, which is the third state the record's own type
       does not have: an address that said `?preporuka=` with nothing after it used to
       send `referredBy: ''` and have somebody told a credit was recorded that nobody
       could ever be paid. */
    referredBy: referral,
    mailLanguage: language,
  }
}

/** The moment the form was opened, as it is being asked for, and whether it has already arrived. */
type Moment = {
  stamp: Promise<string>
  here: boolean
  /** Set by the first press that found it on its way: over once it has been here long enough to be sent. */
  old?: Promise<void>
}

function asked(stamp: Promise<string>): Moment {
  const moment: Moment = { stamp, here: false }

  void stamp.then(() => {
    moment.here = true
  })

  return moment
}

/** A press that sent nothing although the reader did not ask it to stop, in the words the portal has for that. */
const CALLED_OFF = { got: 'refused', reason: 'registrationNotSent', status: 400 } as const

/** The controls the form marks wrong. A group of buttons is marked and so is each of its buttons; the group alone
 *  carries the name. */
function markedWrong(): Element[] {
  return [...document.querySelectorAll('form [aria-invalid="true"]:not([type="radio"])')]
}

/** „NAME: WHAT IS WRONG" for each of them, in the words that stand on the screen. */
function linesOf(wrong: Element[]): string[] {
  return wrong.map((control) => {
    const name =
      document.getElementById(String(control.getAttribute('aria-labelledby'))) ??
      document.querySelector(`label[for="${control.id}"]`)
    const error = String(control.getAttribute('aria-describedby'))
      .split(' ')
      .map((id) => document.getElementById(id))
      .find((one) => one?.classList.contains('field__error'))

    return `${name?.textContent}: ${error?.textContent}`
  })
}

/**
 * WHICH FIELDS ARE MARKED WRONG, for a reader working by ear whose cursor was left where he was typing. Nothing
 * where the cursor stands on one of them: he has heard that one by standing there.
 */
function whatIsWrong(): string[] {
  const wrong = markedWrong()

  return wrong.some((control) => control.contains(document.activeElement)) ? [] : linesOf(wrong)
}

/** What stands on the form at one instant, as it would be posted. */
type Posting = { body: object; formCheck: string; email: string }

/** One press and everything it still has to do. */
type Flight = {
  /** The reader has gone to another address since the press: another screen, or another language. */
  left: boolean
  /** A request is out, which nothing on this side can take back. */
  posting: boolean
  /** Given up while it was waiting, so it may touch nothing any more: another press may have followed. */
  dropped: boolean
}

/* The form itself is the JSON definition; this screen only decides what happens with the
 * values. ~~Until the backend exists, it carries two of them on the confirmation's own
 * entry in the history, long enough to say where the letter of confirmation went.~~
 *
 * **The backend exists as of 21.09.2026 and this screen sends to it.** What the entry in
 * the history carries is unchanged and still two facts; what changed is that they are now
 * written after a server has answered 204, rather than the moment a press landed.
 *
 * **PDL, owner: „Registracija se radi iskljucivo na sajtu. Niko ne moze tehnicki da se
 * registruje mimo sistema."** This is the one door, and until today it opened onto nothing:
 * the confirmation said „Poslali smo poruku na …" while no message had been asked for and
 * no account written. */
export function Registration() {
  const { locale, t } = useI18n()
  /* **Held by the address, not by the screen.** Drawn in place, the entry under this
     confirmation was the form itself, and one press forward brought it back filled in:
     the password, the electronic address, the street and the number of an identity
     document, on whatever machine the member happened to be using. Every other screen
     that confirms a sending was put right on 06.09.2026 and this one was left, because it
     was not on the owner's list; he then asked for it („Popravi isto kao ostalih pet").

     Two facts travel, and only two: where the letter went, and whether somebody brought
     this member. What was typed does not, which is the whole point. */
  const said = useSent()
  const where = Reflect.get(Object(said), 'email')
  const sent =
    typeof where === 'string'
      ? { email: where, referred: Reflect.get(Object(said), 'referred') === true }
      : null
  const confirm = useSend()
  /* Whether the SERVER has answered a request for the letter again. Not whether the button was
     pressed: until 02.10.2026 this was set on the press and nothing was sent at all (PENDING
     stavka 26), so the sentence below it told a member the confirmation had gone out again over a
     request nobody had made. */
  const [resent, setResent] = useState(false)
  /* A request for the letter again is out, and what the server said where it said anything that
     is not „done". The two answer one question each: the first draws „being asked" and tells the
     button off, the second is a sentence the reader is owed. */
  const [resending, setResending] = useState(false)
  const [resendRefusal, setResendRefusal] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  /* A ref and not the state beside it, for the reason `outstanding` below gives: two presses that
     arrive before a redraw both read `resending` as false, and each of them asks the mail relay
     for a letter. */
  const asking = useRef(false)
  /* Where the keyboard goes when the button is replaced by the sentence it was pressed for. A
     control that is taken out of the document under the focus drops the reader to the top of the
     page, and the sentence is exactly where he was looking. */
  const resentSentence = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (resent) {
      resentSentence.current?.focus()
    }
  }, [resent])
  /* What the server answered, where it has answered anything that is not „done". A
     registration that succeeded leaves this screen altogether, so the only answer this
     ever holds is one the reader is owed a sentence about. */
  const [refusal, setRefusal] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  const [sending, setSending] = useState(false)
  /* THE SENTENCE OF A SENDING CALLED OFF, once it is drawn under the button, and what a reader by ear hears with
     it. A reader can be anywhere on the form when it appears, unlike every other answer, which follows his press. */
  const [calledOff, setCalledOff] = useState<HTMLDivElement | null>(null)
  const [wrong, setWrong] = useState<string[]>([])
  const [bubble, say] = useToast()
  /* The bubble is put in the page the first time it has something to say and then stays: it keeps room at the foot
     of the page (`Toast.css`), and room taken away again would move the page under a reader at the bottom. */
  const [bubbled, setBubbled] = useState(false)
  /* WHAT A SECOND PRESS COSTS HERE, WHICH IS NOT WHAT IT COSTS ELSEWHERE:
     `/api/registration` WRITES A ROW AND POSTS A LETTER, so a second request is answered
     409 BECAUSE OF THE FIRST, and this very person is told his own address belongs to
     somebody else.

     A ref and not the state beside it, and the comment is careful about what that buys,
     because an earlier draft of it was not. `sending` would hold every press the cases
     below make, since React redraws between two awaited clicks. The ref is narrower and
     correct rather than measurably better: it is read and written in the same tick, so it
     also refuses two presses that arrive before a redraw. **That narrower half has no
     case of its own** - a case would have to reach inside React's scheduling to make two
     presses land in one tick - and it is written down here rather than claimed. What IS
     measured is the ordinary double press, and that the guard lets go again once the
     server has answered. */
  const outstanding = useRef(false)
  /* THE TWO THINGS THE SERVER TELLS A MACHINE BY (owner, 27.12.2026, „Uradi korak 1"): when this
     form was opened, asked for as it is drawn, and a field nobody sees. */
  const opened = useRef<Moment>({ stamp: Promise.resolve(''), here: true })
  const [unseen, setUnseen] = useState('')

  useEffect(() => {
    opened.current = asked(whenTheFormWasOpened())
  }, [])

  /* The field nobody sees is also the handle on the form it stands in (`theFormAsItStands`). */
  const unseenBox = useRef<HTMLInputElement>(null)
  /* Set only while the form is being read, and holds what it answered. */
  const reading = useRef<{ took: Posting | null } | null>(null)
  const flight = useRef<Flight | null>(null)
  const { pathname } = useLocation()

  /* A PRESS STILL WAITING IS CALLED OFF WHEN THE READER GOES ELSEWHERE (another screen, or this one in
     another language): nothing may be written in his name while he is not looking at the form, and no
     confirmation may fetch him back. What has already left cannot be called off; only what would
     follow it is (`Flight.left`). */
  useEffect(
    () => () => {
      const gone = flight.current

      if (gone === null) {
        return
      }

      gone.left = true

      if (!gone.posting) {
        gone.dropped = true
        flight.current = null
        outstanding.current = false
        setSending(false)
        setRefusal(CALLED_OFF)
      }
    },
    [pathname],
  )

  /* THE NAMES ARE WRITTEN BEFORE THE SENTENCE IS PAINTED (a layout effect), so that the alert is filled at once:
     written a frame later, as they were on a slower device, the whole alert is read, and then read again.

     A NAME GOES ONCE THE FORM NO LONGER SAYS IT, and nothing else in the alert changes: each stands in a paragraph
     of its own, so what a reader by ear gets is a removal, which a live region does not announce. Names are only
     ever taken away here, never added or reworded. */
  useLayoutEffect(() => {
    if (calledOff === null) {
      return undefined
    }

    setWrong(whatIsWrong())

    const watch = new MutationObserver(() => {
      const still = linesOf(markedWrong())

      setWrong((said) => {
        const kept = said.filter((line) => still.includes(line))

        return kept.length === said.length ? said : kept
      })
    })

    watch.observe(document.body, { subtree: true, childList: true, attributeFilter: ['aria-invalid'] })

    return () => {
      watch.disconnect()
    }
  }, [calledOff, locale])

  /* WHERE THE SENTENCE IS OUT OF SIGHT, THE BUBBLE SAYS IT TOO (owner, 19.12.2026, the bubble „preko sadržaja",
     which moves nothing under the fingers). The sentence stays where it is: the bubble goes after four seconds. It is
     silent to a reader by ear, who has just been told by the sentence. Once for each sentence: a change of language
     translates a bubble that stands and brings back none that has gone. */
  useEffect(() => {
    if (calledOff === null) {
      say(null)

      return
    }

    const { top, bottom } = calledOff.getBoundingClientRect()

    const seen = seenPart()

    if (top < seen.top || bottom > seen.bottom) {
      setBubbled(true)
      say(
        <span aria-hidden="true">
          <ServerSaid answer={CALLED_OFF} refusals={WHEN_REGISTERING} announce={false} />
        </span>,
      )
    }
  }, [calledOff, say])

  const [params] = useFilterParams()
  /* A referral code and not whatever the address carried.
   *
   * `get` answers the empty string for `?preporuka=` with nothing after it, so a
   * link that lost its code while being copied still had somebody told „Prijava
   * je zabeležena kao preporuka" over a credit nobody could ever be paid, and
   * `referredBy: ''` went out, a third state the record's own type does not have.
   *
   * And anything at all fitted through: `?preporuka="><img src=x onerror=...>`
   * arrived in what is sent, word for word, sixty eight characters of it. React
   * draws none of it and nothing here puts it in an address, so it is not an
   * attack today; it becomes one the day a backend keeps it and an
   * administration screen writes out who brought whom. The shape is known and
   * costs one line, so it is checked at the door rather than migrated later. */
  /* AND SINCE 25.10.2026 THE CODE IS IN THE PATH, `/sr/registracija/<code>` (owner, 22.10.2026:
     „Link preporuke nosi samo šifru u adresi strane za registraciju"), while `?preporuka=` goes on
     working for the links already sent („Stari oblik ?preporuka= i dalje radi").
   *
     ONE LINK, ONE CODE: where the path carries a segment, only the path is read, and a wrong one
     is no referral even beside a right `?preporuka=` (derived 25.10.2026 from the decisions of
     22.10.2026 and 13.08.2026, PDL). The portal never builds an address with both, so both is an
     address somebody put together by hand. The shape is asked of the path exactly as of the query
     („Portal prima samo kod tačnog oblika", 13.08.2026), so a wrong or empty code opens the plain
     registration, as though there had been no link at all. */
  const { code: inThePath } = useParams()
  const carried = inThePath ?? params.get('preporuka') ?? ''
  const referral = REFERRAL_CODE.test(carried) ? carried : null

  /* THE CLOSED PAGE STOOD HERE AND IS GONE (PDL, "Zabrana registracije pre 01.10.2026 se
   * SKIDA", owner 27.09.2026): „Zapravo bih najradije da skinem tu zabranu i da mogu prijave
   * odmah da krenu, a svakako niko nece pristupiti ovome pre nego sto sajt bude live 1.10."
   * It read `registrationOpen(today)` off the browser's own clock and drew a page saying the
   * form was not open yet in its place. The launch plan itself has not moved (30.09/01.10,
   * owner 14.09.2026): what changed is that this screen stopped being the one enforcing it,
   * since the site a visitor actually reaches before 15 October is still the old portal.
   */
  if (sent !== null) {
    /* What happens next, and not what was typed.
     *
     * It used to print every field that had been submitted, under its own name
     * in the code and with no translation: `password` and `passwordRepeat`
     * among them, in plain sight, on the screen the owner shows first. It was a
     * tool for reviewing the form and it read like a debugger left switched on.
     *
     * PDL P22 says what belongs here instead: the address the letter went to,
     * that the letter is what activates the account, where to look if it does
     * not arrive, and a way to ask for another one. */
    return (
      <div className="registration-done" role="status">
        <h1>{t('registration.doneTitle')}</h1>
        <p>{t('registration.doneText', { email: sent.email })}</p>
        {/* Said only to somebody who arrived by a link, and it says both halves
            of the rule: the referral is recorded now, and it pays when this
            member's own fee is activated. Whoever brought them is not named,
            since the code is theirs and not this member's to be told. */}
        {sent.referred ? <p>{t('registration.doneReferral')}</p> : null}
        {/* Asking again says so and stays where it is. It used to empty `sent`,
            which unmounted this confirmation and handed back a blank form:
            nothing said the letter had gone out again, and everything typed was
            gone. A control has to do what it is called.

            **And it did not do it for a second time, until 02.10.2026**: the press set a flag
            and sent nothing, and the sentence under it said the confirmation had gone out. It
            asks the server now (`POST /api/email-confirmation/resend`, with the address this
            confirmation names, which is the only one this screen holds), and the sentence is
            drawn only once the server has answered.

            **What the server answers is the same for every address**
            (`EmailConfirmationApi.resend`: 204 whether the address belongs to nobody, to
            somebody already confirmed or to somebody waiting on exactly this message, so the
            route is no oracle for which addresses are members; the fourth request for one address
            within the hour is 429, and that too is the same for every address). A 204 therefore says „received"
            and not „sent", and the sentence says what that is worth: IF this address is still
            waiting, a message is being sent (and since 21.10.2026 it does not say „sent" even then,
            PDL P8, PENDING 28430). It is `forgottenPassword.done`'s shape for the same
            reason. Its words were a proposal of the author of this change until 21.10.2026, when
            the owner chose the pattern of all three sentences about a message (PDL P8).

            Asked once: the sentence replaces the button, which is what keeps one member from
            asking a mail relay for a letter per press. A refusal does not replace it, because
            the letter has not gone and the one way to get it is to ask. */}
        {resent ? (
          <p
            ref={resentSentence}
            tabIndex={-1}
            className="registration-done__resent"
            role="status"
          >
            {t('registration.resent')}
          </p>
        ) : (
          <>
            {/* Told off rather than switched off while a request is out, which is
                `member/ProfilePicture.tsx`'s own reason: `disabled` takes the control out of the
                tab order and the browser drops a keyboard reader to the top of the page. The press
                is refused in the handler. */}
            <button
              type="button"
              className="button button--secondary"
              aria-disabled={resending ? true : undefined}
              onClick={() => {
                void askAgain(sent.email)
              }}
            >
              {t('registration.resend')}
            </button>
            {resending && <p role="status">{t('registration.resending')}</p>}
            {resendRefusal !== null && (
              <ServerSaid answer={resendRefusal} refusals={WHEN_ASKING_FOR_THE_LINK_AGAIN} />
            )}
          </>
        )}
      </div>
    )
  }

  /**
   * Sends the form, and decides what the reader sees by what came back.
   *
   * <p><b>THE CONFIRMATION IS DRAWN ONLY AFTER 204, AND THAT IS THE CHANGE.</b> It used
   * to be drawn on the press. Everything under „Prijava je zabelezena" was then a claim
   * about something that had not happened - „Poslali smo poruku na …" most of all - and
   * a refusal had nowhere to appear, because the form it belonged to was already gone.
   *
   * <p><b>Refused, nothing moves.</b> The screen stays exactly where it was, with every
   * field still holding what was typed into it, and the sentence appears beneath the
   * form. `useSend` REPLACES the entry underneath before pushing the confirmation on top
   * of it, so navigating first and refusing afterwards would have left somebody standing
   * on a confirmation of nothing, with the form he has to correct no longer in his
   * history at all.
   */
  async function send(): Promise<void> {
    const mine = { left: false, posting: false, dropped: false }

    flight.current = mine
    /* Turned before the first `await`, so the next press finds it already turned. */
    outstanding.current = true
    setSending(true)
    /* AND THE LAST REFUSAL GOES WHILE THIS ONE IS OUT. Left standing, somebody who
       corrects his form and presses again reads the old sentence over a request that is
       still in flight, and cannot tell whether it is about the press he just made. */
    setRefusal(null)

    const ended = await registered(mine)

    if (mine.dropped) {
      return
    }

    flight.current = null
    outstanding.current = false
    setSending(false)

    /* Nothing was sent: the reader has gone to another address, or what stands on the form by now does
       not pass its own rules and the form has marked the field. Said all the same, because the mark can
       go with the very next letter he types and then nothing on the screen told him. */
    if (ended === null) {
      setRefusal(CALLED_OFF)

      return
    }

    const { answer, email } = ended

    if (answer.got === 'done') {
      /* The same two facts as before and no others, which is what the entry has carried
         since 06.09.2026: where the letter went, and whether somebody brought this
         member. What was typed does not travel, and the browser hands this entry back
         when a session is restored. */
      confirm(`/${locale}`, { email, referred: referral !== null })

      return
    }

    setRefusal(answer)
    /* A PERSON CAN ALWAYS SEND IT AGAIN, AND WHAT HE TYPED STAYS. The field he cannot see is emptied,
       in case something on his machine filled it in for him. */
    setUnseen('')
  }

  /**
   * WHAT IS ON THE FORM NOW, or nothing where it does not pass the form's own rules, in which case the
   * form marks the field, and takes the cursor to it unless the reader is in a box (`cursorStays`).
   *
   * <p>Asked of the form itself, by handing it the event a press hands it, so that there is one home
   * for what may be sent. A press can be seconds older than the request it leads to, and what goes is
   * what the reader sees when it goes.
   */
  function theFormAsItStands(): Posting | null {
    const read: { took: Posting | null } = { took: null }

    reading.current = read
    unseenBox.current?.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    reading.current = null

    return read.took
  }

  /**
   * Sends one registration with the moment the form was opened, seeing to that moment itself: ONE PRESS
   * IS ENOUGH and costs at most one refused attempt of the hour's five.
   *
   * <p>A moment that arrives only after the press is held until it is old enough. Where it never arrived,
   * a new one is asked for and waited on before anything is sent, so nothing is spent. Where the server
   * could not take the one it was sent (restarted with another key, a form open for more than a day, a
   * clock set back), the same is done and the form is sent once more, and once only. Meanwhile the screen
   * says it is sending, and further presses are refused as they are while a request is out. Where no
   * moment can be had at all, nothing is sent: the server would only refuse it and count it, and the
   * reader is told what he is told when the server cannot be reached.
   *
   * @return what the server said and where the letter goes, or `null` where nothing was sent
   */
  async function registered(mine: Flight): Promise<{ answer: Answer; email: string } | null> {
    const unreachable = { answer: { got: 'nothing' } as const, email: '' }

    const posted = async (formOpened: string) => {
      const now = mine.left ? null : theFormAsItStands()

      if (now === null) {
        return null
      }

      mine.posting = true
      const answer = await askTheServer('/api/registration', {
        ...now.body,
        formOpened,
        formCheck: now.formCheck,
        ...whereThisVisitCameFrom(),
      })
      mine.posting = false

      return { answer, email: now.email }
    }

    const again = async () => {
      if (mine.left) {
        return null
      }

      opened.current = asked(aStampOldEnough())
      const stamp = await opened.current.stamp

      return stamp === '' ? unreachable : posted(stamp)
    }

    const moment = opened.current

    /* Kept on the moment and not on this press: a press that was called off leaves the holding to the
       one after it, which would otherwise find the moment „already here" and send it too soon. */
    if (!moment.here) {
      moment.old ??= moment.stamp.then(untilOldEnough)
    }

    const stamp = await moment.stamp

    if (stamp === '') {
      return again()
    }

    await moment.old

    const ended = await posted(stamp)

    return ended?.answer.got === 'refused' && ended.answer.reason === 'registrationNotSentOpenAgain'
      ? again()
      : ended
  }

  /**
   * Asks for the confirmation message again, and says what came back.
   *
   * <p><b>Nothing is drawn as sent until the server has answered</b>, and a refusal leaves the
   * button where it was: the letter has not gone, and asking is the way to get it. The last
   * refusal goes while the next request is out, for the reason `send` gives about its own.
   *
   * @param email the address the confirmation names, which is the one the first letter went to
   */
  async function askAgain(email: string): Promise<void> {
    if (asking.current) {
      return
    }

    /* Turned before the first `await`, so the next press finds it already turned. */
    asking.current = true
    setResending(true)
    setResendRefusal(null)

    const answer = await askTheServer('/api/email-confirmation/resend', { email })

    asking.current = false
    setResending(false)

    if (answer.got === 'done') {
      setResent(true)

      return
    }

    setResendRefusal(answer)
  }

  /* Who brought this member, taken off the link they arrived by and kept with
     what they send. The link was being written and never read: the address said
     `?preporuka=`, nothing looked, and the one fact the whole programme rests on
     was lost at the door. A member who registers this way is credited to
     whoever brought them, but not yet: the credit falls when this member's own
     membership is first activated (owner, 12.08.2026).

     Through `useFilterParams` because that is the only door to the address bar
     (app/useFilterParams.ts). Reading is all this does; nothing here writes. */
  return (
    <>
      <FormRenderer
        form={registracija}
        /* The box for the league's community on Viber starts TICKED here and nowhere else (owner, PDL P36,
           24.11.2026, „Hoću da kvadratić bude default štikliran i telefon obavezan"). It is handed in as the
           values the form opens with and not written into the definition, because the same box on „Moji
           podaci" shows what a member saved and must open empty for one who never ticked it. */
        /* The category opens on the one for the member's age, the same way (owner, PDL 24.11.2026, „Neka to
           svakako bude default u prijavi"): `beginner: 'no'` is the age category and the choice stays the
           member's to change. */
        initial={{ viberCommunity: true, beginner: 'no' }}
        /* A reading of the form before a request leaves is not a press, so it may not take the cursor
           from under somebody who is typing (review of PR 1075). */
        cursorStays={() =>
          reading.current !== null && document.activeElement?.matches('input, select') === true
        }
        /* THE FIELD NOBODY SEES. Not drawn for the eye, out of the order of the keyboard and hidden from
           a reader working by ear; a machine that fills in every box of the form fills this one too. Its
           name says nothing a browser or a password manager fills by itself, and the last three
           attributes ask the managers to leave it alone. It stands last, so that no password box is
           below it for a browser to take it for a user name. */
        unseen={
          <div className="visually-hidden" aria-hidden="true">
            <input
              ref={unseenBox}
              type="text"
              name="formCheck"
              tabIndex={-1}
              autoComplete="off"
              data-lpignore="true"
              data-1p-ignore="true"
              data-bwignore="true"
              value={unseen}
              onChange={(event) => {
                setUnseen(event.target.value)
              }}
            />
          </div>
        }
        onSubmit={(values, agreeing) => {
          /* The reading of the form just before a request leaves (`theFormAsItStands`), and not a press. */
          if (reading.current !== null) {
            reading.current.took = {
              body: theBody(values, agreeing, referral, locale),
              formCheck: unseen,
              email: written(values, 'email'),
            }

            return
          }

          /* A second press while the first is still out would write a second account, or
             rather try to and be told the address is taken - by the address this very
             person has just been given. */
          if (outstanding.current) {
            return
          }

          void send()
        }}
      />

      {/* Said out loud rather than left to a button that looks unpressed. Somebody who
          presses and is shown nothing presses again, which is the very thing the guard
          above has to refuse, and refusing it silently is how a form comes to look
          broken. `role="status"` so it reaches a reader working by ear without taking
          the cursor off the form (WCAG 2.2, 4.1.3). */}
      {sending && (
        <p role="status">{t('registration.sending')}</p>
      )}

      {/* One alert for the sentence and the names of the wrong fields, so that they are heard together. */}
      {refusal === CALLED_OFF ? (
        <div ref={setCalledOff} role="alert">
          <ServerSaid answer={refusal} refusals={WHEN_REGISTERING} announce={false} />
          {wrong.map((line) => (
            <p key={line} className="visually-hidden">
              {line}
            </p>
          ))}
        </div>
      ) : (
        refusal !== null && <ServerSaid answer={refusal} refusals={WHEN_REGISTERING} />
      )}

      {bubbled && <Toast said={bubble} />}
    </>
  )
}
