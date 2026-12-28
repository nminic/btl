import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react'
import { tim } from '../../forms/definitions'
import { limitOf } from '../../forms/records'
import { useToday } from '../../clock/useClock'
import { Resource } from '../../components/Resource'
import { combinePair, dataOr, useCompetitors, useTeams } from '../../data/useResource'
import { Stars } from '../../components/Stars'
import { seenPart } from '../../components/seenPart'
import { Toast } from '../../components/Toast'
import { CropChooser } from '../../components/CropChooser'
import type { Crop } from '../../components/crop'
import { RATING_MARKS } from '../../data/types'
import type { EventRating } from '../../data/types'
import { formatNumber, formatShortDate } from '../../i18n/format'
import { overall, rated } from '../event/overall'
import countries from '../../data/countries.json'
import { countryName } from '../../data/countryName'
import { Prompt } from '../../components/Prompt'
import { useI18n } from '../../i18n/useI18n'
import { useSession } from '../../session/useSession'
import { askTheServer, type Answer } from '../account/askTheServer'
import { WhatTheServerSaid, type Swallowed } from './WhatTheServerSaid'
import { clearResourceCache } from '../../data/client'
import {
  aRefusal,
  aRefusalOfThePicture,
  aRefusalOfTheText,
  anApproval,
  anApprovalOfTheTeam,
  aRefusalOfTheTeam,
  anApprovalOfThePicture,
  anApprovalOfTheText,
  decisionPath,
  photoPath,
  type Answered,
} from './verificationWrites'
import {
  CHANGED_MEANWHILE,
  THE_CHANGE_OF_THE_TEAM_WAS_CHANGED,
  THE_PICTURE_WAS_CHANGED,
  THE_TEXT_WAS_CHANGED,
  ALREADY_DECIDED,
} from './groupReviewRules'
import { useTheQuiet } from './useTheQuiet'
import { usePending, waitingIn } from './pending'
import {
  cardPictureOf,
  mayApprove,
  mayRefuse,
  pictureKey,
  type Outcome,
  type Outcomes,
} from './cardPicture'
import type { PendingItem, Team } from '../../data/types'
import type { Edits } from '../../session/context'
import { MEMBERS, recordsOf, TEAMS } from './entityForms'
import {
  addressesAgainst,
  addressesIn,
  isChange,
  isTeamLogo,
  logoRefusal,
  organisers,
  proposed,
  editsKeyOf,
  refusal,
  teamFrom,
  type Proposed,
} from './teamProposal'
import { AskedLabel } from '../../forms/AskedLabel'
import { useOverlay } from './overlay'
import { canSendBack, outcomeFor, returned, type Queue } from './queues'
import { SendBack } from './SendBack'
import '../member/Member.css'
import './Verification.css'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionButton } from '../../components/ActionButton'

/* One screen for three queues: new teams, racing profiles and comments. Four
 * until PDL P10a, 22.09.2026 took the reported changes of date away, „Redova je
 * pet, ne šest"; five before that, until 24.08.2026, when the proposed leagues
 * left, because a league is made by the Administrator and nobody proposes one
 * (owner).
 *
 * One screen rather than three because the work is the same work every time. The
 * moderator reads a piece of text somebody wrote, and then decides what becomes
 * of it. What differs is the word for the text and what the decision other than
 * "yes" is, and neither of those is a screen.
 *
 * That last one is the only difference the moderator can feel, and there are three
 * of them (queues.ts, PDL P22). Two queues go their own way: a comment is
 * deleted on the spot, and a picture goes back with an instruction precise enough
 * to work from. Everything else, the biography among them since 06.08.2026, is
 * refused with a reason and handed back.
 * Which of the three a queue is comes off the queue itself, so it is one fact in
 * one place rather than the name of a queue tested here.
 *
 * Cards rather than a table, unlike the queue of results. There the work is
 * comparison down a column of thirty; here it is reading one thing at a time, and
 * a biography of three and a half thousand characters has no column it fits in.
 */

/**
 * THE KEYS OF THE LIST OF CARDS (owner, 28.11.2026, O11: „strelice, Enter, O odobri, V odbij, I ispravi, S slika ...
 * ? spisak prečica; rade samo dok je fokus u spisku"), the letters of the queue of results (`ReviewQueue.tsx`) and
 * the same in both languages. X is gone with the choice of cards (O13).
 */
const KEY = {
  approve: 'O',
  refuse: 'V',
  amend: 'I',
  picture: 'S',
  up: '↑',
  down: '↓',
  upToo: 'K',
  downToo: 'J',
  enter: 'Enter',
  list: '?',
} as const

/** The letters that press a control of the card in focus, each the control that carries it as `data-key`. */
const KEYED = new Set([KEY.approve, KEY.refuse, KEY.amend].map((one) => one.toLowerCase()))

/** Everything in a card that takes the focus of its own accord, or was given it. */
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]'

/** Where a control of a card keeps the `tabindex` it had before the list took it out of the order of Tab. */
const TAB_WAS = 'data-tab-was'

/** What a card reads where no correction is open on it: nothing, so the team is the member's. */
const NO_CORRECTION: Edits = {}

/** The five things a team is made of that a correction writes (`TeamFields`). */
const TEAM_FIELDS = ['name', 'city', 'country', 'bio', 'link'] as const

/** The width from which every card is open and the strip of icons stands beside the page (`Verification.css`,
 *  `SectionNav.css`), in em as their own queries are. */
const WIDE = '(min-width: 51.25em)'

function subscribeToTheWidth(changed: () => void): () => void {
  const query = window.matchMedia(WIDE)

  query.addEventListener('change', changed)

  return () => {
    query.removeEventListener('change', changed)
  }
}

/** Whether the cards stand at the width of a computer. */
function useWide(): boolean {
  return useSyncExternalStore(subscribeToTheWidth, () => window.matchMedia(WIDE).matches)
}

/**
 * WHETHER A CARD FOLDS ON A TELEPHONE: a biography and a team do, a card that carries a picture and the card of a
 * comment do not.
 *
 * <p>The picture (owner, P1, „Kartice verifikacije, pitanja P1 do P5": on a telephone the card of a picture does not
 * fold and the picture is always seen, as the proof beside a result is). A folded picture still loads, so a folded
 * card of one would let „Odobri" in its head approve a picture nobody looked at, against „Moderator mora da vidi
 * sliku koju odobrava" (owner, 27.09.2026).
 *
 * <p>The comment (owner, 22.12.2026, PDL „Komentari nisu redovi tabele”: „„Komentari se vide celi” važi i na
 * telefonu; komentar koji čeka odobrenje je uvek otvoren, sa celim tekstom, i ne sklapa se.”).
 */
function foldsAway(queue: Queue, one: PendingItem): boolean {
  return queue.id !== 'comments' && one.photoId === null
}

/** Whether a key was pressed in something that is typed into, where a letter is a letter and an arrow moves what
 *  the field holds (the sliders over a picture among them). */
function typedInto(at: EventTarget): boolean {
  return at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement || at instanceof HTMLSelectElement
}

/** The pieces of the line under a card's name that there are, with the dot between them (approved draft 07). */
function inOneLine(parts: string[]): string {
  return parts.filter((one) => one !== '').join(' · ')
}

/** The town and the country of a team, as the line beside its name says them (approved draft 07c). */
function placeOf(team: Proposed): string {
  return [team.city, team.country === '' ? '' : countryName(team.country)].filter((one) => one !== '').join(', ')
}

/**
 * THE TEXT A MODERATOR READS, ITS FIRST FOUR LINES AND „PRIKAŽI CEO TEKST" WHERE THERE IS MORE (owner, 28.11.2026,
 * O4: „profil i komentari pokazuju prva četiri reda teksta i „Prikaži ceo tekst”").
 *
 * <p><b>Whether there is more is measured, not guessed.</b> Four lines are four lines at the width the card has,
 * so a comment that fits at 1280 is cut at 360; the box clamped to four lines is asked whether what it holds is
 * taller than itself, and again whenever its size changes (a telephone turned, the card opened, the letters made
 * larger). Where nothing is cut nothing is offered, so a press never shows what is already there. jsdom lays nothing
 * out, so the cases give the box its two heights.
 *
 * <p><b>A card whose end has not been opened is not an unseen card</b> (owner, 28.11.2026, „Dva pitanja": „ne
 * računa se kao neviđena"), so nothing here holds its „Odobri" back.
 *
 * <p>The button carries `data-more`, so Enter on the card at the width of a computer is this press and no second
 * door (owner, P4, „Kartice verifikacije, pitanja P1 do P5").
 */
function CutText({ id, text }: { id: string; text: string }) {
  const { t } = useI18n()
  const box = useRef<HTMLParagraphElement>(null)
  const [longer, setLonger] = useState(false)
  const [whole, setWhole] = useState(false)

  useLayoutEffect(() => {
    const at = box.current

    if (whole || at === null || typeof ResizeObserver === 'undefined') {
      return
    }

    const measure = (): void => {
      setLonger(at.scrollHeight > at.clientHeight)
    }

    measure()

    const watching = new ResizeObserver(measure)

    watching.observe(at)

    return () => {
      watching.disconnect()
    }
  }, [whole, text])

  return (
    <>
      <p id={id} ref={box} className={whole ? 'pending__body' : 'pending__body pending__body--cut'}>
        {text}
      </p>
      {longer && (
        <button
          type="button"
          className="pending__more"
          data-more=""
          aria-controls={id}
          aria-expanded={whole}
          onClick={() => {
            setWhole(!whole)
          }}
        >
          {t(whole ? 'verification.foldText' : 'verification.wholeText')}
        </button>
      )}
    </>
  )
}

/** Where a moved circle is kept: the card, its picture and the circle the queue served over it. */
function circleKeyOf(one: PendingItem): string {
  return `${one.id}/${String(one.photoId)}/${String(one.crop.x)},${String(one.crop.y)},${String(one.crop.size)}`
}

/**
 * THE DECISIONS A CARD SENDS, each naming the picture the card drew where it drew one, and the
 * circle that came with it.
 *
 * <p>PDL, the owner's answer of 10.10.2026: „Obe odluke o profilnoj slici, odobravanje i
 * odbijanje, važe samo za sliku koju je moderator video". What a card drew is `photoId`, the one
 * fact `WaitingPicture` gates the picture on, so the two cannot come apart: a card that draws a
 * picture sends its key with BOTH answers, and one that draws none sends none (the route answers
 * 400 to a key beside a row that holds no picture, and to a picture's decision without one).
 * Asked here once for the two doors that decide - a card's own Odobri and the box that hands a
 * card back - so that neither of them can spell it its own way.
 *
 * <p><b>The circle is `one.crop`, exactly as the queue served it</b> (`PendingItem.crop`), because
 * the key alone does not move when the member sends the same picture with the circle moved and a
 * decision is only about what the moderator saw. It is read where `photoId` is, off the same card,
 * and for the same reason: two facts about one picture that came in one answer.
 */
function approvalOf(one: PendingItem, made: Proposed | null, moved: Crop | undefined): Answered {
  if (one.photoId !== null) {
    /* AND THE CIRCLE THE MODERATOR MOVED, where he moved it (owner, 23.11.2026, PDL „Administracija sama
       podešava krug na članovoj slici": „hoću da mogu da se poigram krugom pre nego što mu je odobrim"),
       beside the print and never in its place: `one.crop` stays what the queue served. */
    return anApprovalOfThePicture(one.photoId, one.crop, moved)
  }

  /* A TEAM AS THE CARD SHOWS IT, the moderator's corrections included (PDL P13, 03.08.2026 and
     11.08.2026; the description and the link since 23.11.2026). Until that day the corrections
     stayed in the browser and the server made the team as the member had sent it. */
  if (made !== null) {
    return anApprovalOfTheTeam(made, proposed(one))
  }

  return one.kind === 'bio' ? anApprovalOfTheText(one.body) : anApproval()
}

function refusalOf(one: PendingItem, reason: string): Answered {
  if (one.photoId !== null) {
    return aRefusalOfThePicture(reason, one.photoId, one.crop)
  }

  /* A TEAM NAMES THE WORDS IT DREW, as a picture names its print: the card of a change may have been
     written over while the moderator looked (PDL P13, [ODLUKA 23.11.2026]). A team's logo has a picture and
     left above. */
  if (one.queue === 'teams') {
    return aRefusalOfTheTeam(reason, proposed(one))
  }

  return one.kind === 'bio' ? aRefusalOfTheText(reason, one.body) : aRefusal(reason)
}

/** What the route says when the thing a card drew is no longer the thing that waits (`VerificationWriteApi`). */
function changedSentenceOf(one: PendingItem): string {
  if (one.photoId !== null) {
    return THE_PICTURE_WAS_CHANGED
  }

  return one.queue === 'teams' ? THE_CHANGE_OF_THE_TEAM_WAS_CHANGED : THE_TEXT_WAS_CHANGED
}

/**
 * WHETHER A CARD DREW SOMETHING THE DECISION ABOUT IT NAMES: a picture, or the words of a biography.
 *
 * <p>PDL P11, 18.10.2026 (derived, told to the owner): a decision about a text is about the text the
 * moderator read, as one about a picture is about the picture (`approvalOf`, `refusalOf`). A route's
 * refusal about such a card says the screen is not looking at the queue any more - the member sent
 * another picture or wrote the text over while the moderator looked, or somebody else decided the row
 * or holds it - so the list is read again after it (`readTheQueueAgain`). `kind === 'bio'` is the
 * server's own mark of a profiles row that holds no picture (`VerificationApi`), the same fact the
 * route asks of the row (`VerificationWriteApi.isAText`).
 */
function drewWhatItNames(one: PendingItem): boolean {
  return one.photoId !== null || one.kind === 'bio' || one.queue === 'teams'
}

/** Whether a queue has a second decision that hands the work back to its
 *  author. Four of the five, and both sorts on the racing profile: a text is
 *  refused with a reason and a picture with an instruction precise enough to
 *  work from. The comments are the one exception, deleted rather than returned
 *  (queues.ts). Said as "five plus the pictures" until 15.08.2026, which was
 *  true while a biography was published rather than refused. */
function handsBack(queue: Queue, item: PendingItem): boolean {
  const outcome = outcomeFor(queue, item)

  return outcome === 'sendBack' || outcome === 'instruct'
}

/**
 * The reason approving would do nothing, where there is one.
 *
 * Its own component because it is a line with a rule of its own: it stands in
 * the document whether or not there is a reason, since a live region that
 * arrives with its words is one nobody is told about (Verification.css keeps it
 * out of the row while it is empty).
 *
 * Announced rather than merely drawn, and named by the button it explains. A
 * moderator correcting a name watches the reason appear and disappear as they
 * type; one reading the screen through a reader got neither that nor an answer
 * when they pressed. `role="status"` says it as it changes, and the button
 * points at it, so the reason is read out on the way to pressing rather than
 * after nothing happens (WCAG 2.2 SC 3.3.1 and 4.1.3).
 */
function Refused({ why, id }: { why: string | null; id: string }) {
  const { t } = useI18n()

  return (
    <p className="pending__blocked" id={id} role="status">
      {why === null ? '' : t(why)}
    </p>
  )
}


/**
 * A card the route would not settle, and what it said about it.
 *
 * <p>Carried with the item's identity rather than on its own, because the sentence
 * belongs on the card it is about: the card is still among the others, so a sentence
 * drawn anywhere else would be a reason beside the wrong picture.
 */
type ServerRefusal = { id: string; answer: Exclude<Answer, { got: 'done' }>; swallowed?: Swallowed }

/** Where the last render put what is said about one card (`look`). */
type Placed = {
  refusal: ServerRefusal
  /** Whether the list no longer holds the card, so the sentence stands over the list. */
  gone: boolean
  /** Whether the sentence of the card is drawn at all: not in a card that is folded shut. */
  drawn: boolean
  /** Whether the line over the cards names this card. */
  named: boolean
  /** Whether the bubble has words for it (`bubbleOf`). */
  sayable: boolean
}

/** Whether the whole of an element is in the part of the window the reader sees, the keyboard of a telephone counted out. */
function isInSight(one: Element | null | undefined): boolean {
  if (!one) {
    return false
  }

  const drawn = one.getBoundingClientRect()
  const seen = seenPart()

  return drawn.top >= seen.top - 1 && drawn.bottom <= seen.bottom + 1
}

/** The three marks a comment carries, as they are read everywhere else: not a
 *  control, and each one says its number in words for anybody who cannot see the
 *  stars (components/Stars.tsx). */
function RatingGiven({ rating }: { rating: EventRating }) {
  const { locale, t } = useI18n()

  return (
    <dl className="pending__marks">
      {RATING_MARKS.map((mark) => (
        <div key={mark}>
          <dt>{t(`event.rating.${mark}`)}</dt>
          <dd>
            <Stars label={t(`event.rating.${mark}`)} value={rating[mark]} />
          </dd>
        </div>
      ))}
      <div>
        <dt>{t('event.rating.overall')}</dt>
        {/* The same words the event page uses for a rating nobody gave
            (EventComments.tsx). Two screens showing one record must not answer
            "Bez ocene" and "0,0" to the same question. */}
        <dd className="pending__overall">
          {rated(rating) ? formatNumber(overall(rating), locale, 1) : t('event.rating.unrated')}
        </dd>
      </div>
    </dl>
  )
}

/**
 * THE PICTURE A MODERATOR IS DECIDING ABOUT, on whichever queue row still holds one.
 *
 * <p><b>Gated on `photoId`, never on `kind`.</b> `kind === 'photo'` is worked out on
 * the server for the racing profile tab alone (`VerificationApi.Waiting.kind`'s own
 * doc: "a profiles row is a picture exactly when it still holds one and a biography
 * otherwise") and says nothing about a proposed team's logo, which the same schema
 * carries through the identical `photo_id`. `photoId` is answered for every queue
 * alike, so this is the one fact that is true of a picture whichever tab it stands in.
 *
 * <p><b>Recorded rather than built: no case here walks a team row with a logo,
 * because nothing produces one yet.</b> `pages/member/EditTeam.tsx` proposes a team
 * with `picture: ''` always and no upload of its own, so a `teams` row carrying a
 * real `photoId` is a state the schema allows and today's screens never reach. This
 * component does not special-case the queue away regardless, because the day a team
 * logo upload lands this is exactly the behaviour it should already have; a test
 * manufacturing that state now would be measuring itself and not the portal
 * (`CLAUDE.md`, "mutacija koja mora da... nije mutacija", the class of finding it
 * warns against).
 *
 * <p><b>THE CIRCLE THE MEMBER CHOSE, with the rest dimmed and still there to be made out (PDL.md,
 * „Odobravanje slike", owner, 27.09.2026: „Isecak sa zatamnjenim ostatkom ali tako da se i tu nazire
 * slika, kako sam odlucio.").</b> Drawn by `CropWindow`, the component the member arranges the circle
 * in, and by no second drawing: „isto" in the owner's sentence of 12.08.2026 is the requirement that
 * what the member arranges is what the moderator judges, and two components drawing the same three
 * numbers are two chances to draw them differently (`components/CropWindow.tsx` says the same of
 * itself). That includes the shade, which is the member's own token (`--crop-shade`, 55 per cent black,
 * held between 35 and 70 by `styles/circle.test.ts`) and not a value of this card's: the owner's
 * sentence makes the number a measurement and names the member's as where it starts from, and this
 * card departs from it nowhere.
 *
 * <p><b>The circle is `one.crop`, the one this card was served for a row that holds a picture
 * (`VerificationApi.Waiting.crop`).</b> It is the same fact the card's decisions send back as
 * `seenCrop` (`approvalOf`, `refusalOf`), read off the same card for the same reason: what he looks at
 * and what he decides about are one answer. A circle moved under the moderator's hand therefore
 * refuses his decision (409 „Slika je promenjena, pogledaj je ponovo.") and the card, read again,
 * draws the circle where it now is - the `<img>` is not keyed by it and does not need to be, the
 * pixels did not change. For a row with no picture `one.crop` is `WHOLE`, the portal's own word for
 * „no square of its own" (`./pending.ts`), and nothing is drawn at all.
 *
 * <p><b>He moves the circle before he approves, by dragging it over the picture as the member does</b>
 * (owner, 23.11.2026, PDL „Administracija sama podešava krug na članovoj slici", and 24.11.2026, chosen
 * between the outcomes offered, against the recommendation: „Na kartici slike koja čeka administrator krug
 * vuče po slici (prstom ili mišem), kao član; slika se tada ograničava po visini kao kod člana."). And with
 * the member's own control, `CropChooser`, not a composition of this card's (owner, 24.11.2026, PDL
 * „Podešavanje kruga na slici radi identično na svakom mestu portala"), so the picture takes every touch and is
 * capped to the window by the same code as his, and a tall photograph is no wall between the moderator and
 * „Odobri". That overturns, for this card, „Moderatoru se ne ograničava" (PDL 28.08.2026), which until that day
 * kept the picture uncapped and undraggable. What he moves is drawn in place of the member's circle (`moved`)
 * and travels in the approval beside the print (`approvalOf`); the print stays `one.crop`.
 *
 * <p><b>A failed load says so rather than hiding the picture or drawing a broken
 * image icon, since PDL.md "29. Slika koja ne moze da se ucita" (owner,
 * 27.09.2026).</b> `GET /api/verification/{id}/photo` answers 404 to a moderator
 * with no right over this row and to a row whose file went missing under it,
 * indistinguishably and on purpose (`PhotoApi.waitingOn`'s doc, ADL A8) - so there
 * is nothing here to tell those two apart, and nothing here tries: both draw the
 * identical sentence. A row with no `photoId` at all is a different state and
 * stays silent exactly as before - it never had a picture to fail, so there is
 * nothing to report missing.
 *
 * <p><b>THE ADDRESS CARRIES `photoId`, SO THAT THE PICTURE DRAWN AND THE PICTURE NAMED ARE ONE
 * VALUE READ ONCE (PDL, 10.10.2026: „Odobrava se samo slika koju je moderator video").</b> A
 * decision from this card names `photoId` (`approvalOf`, `refusalOf`), and the route refuses it
 * when the row holds another picture. After that refusal the list is read again and the card
 * holds a new `photoId`; the row's address (`/api/verification/{id}/photo`) is the same
 * character for character, so without the number in it the `<img>` would keep its `src`, keep its
 * element and draw the old pixels beside a decision that names the new picture - the moderator
 * would be asked to „pogledaj je ponovo" over a picture that did not change on his screen, and the
 * next press would approve what he never saw. With the number in it the `src` moves with the
 * fact it stands for, and a request for a new address is the one thing a browser cannot answer
 * from its own memory. <b>The element is keyed by the same number</b>, so a picture that is
 * replaced is a new element that draws nothing until its own pixels arrive: left to change its
 * `src` in place, the element keeps drawing the old pixels until the new ones are decoded, and a
 * press in that moment names the new picture over the old one on the screen. The circle needs none
 * of this: the pixels do not change with it, and it travels in the decision itself (`approvalOf`,
 * `refusalOf`).
 *
 * <p><b>`broken` is a prop and never state of its own, unlike before this
 * decision.</b> The two buttons beside this card have to read the identical
 * fact this component draws - the Approve is disabled while a picture cannot be
 * seen, per the same owner decision, and both wait while it has not arrived
 * (PDL, 11.10.2026: „Dok se slika učitava, oba dugmeta su neaktivna; kad se učita, oba
 * rade.") - and a second copy of "did this load" kept here could disagree with the
 * parent's copy (`CLAUDE.md`, "Dva izvora, jedna vrednost"). `PendingQueue`'s own
 * `pictureOutcomes` is the one place this fact is decided (`./cardPicture.ts` holds
 * what each of the four states allows); this component only reports what its element
 * did and draws whatever `broken` says.
 *
 * <p><b>What it reports is the outcome AND THE PICTURE IT WAS FOR</b>, off the number
 * the element itself was drawn with and not off whatever the card holds when the event
 * is handled, so an outcome cannot be written against a picture other than the one that
 * produced it (`pictureKey`).
 *
 * <p><b>The alt text is the dictionary's own call and never a string built here.</b>
 * `data/theRealAnswer.test.tsx`'s guard against this exact frame returning unfed is
 * tied to that literal call - measured to survive a frame whose `alt` is read off
 * the row instead (`one.subject`, `one.who`) rather than through `t('verification.
 * pictureAlt', ...)` - so this reads the key by name rather than composing an
 * equivalent sentence that would satisfy the guard without answering it. Shortened
 * to "Slika koju je poslao {who}" on 27.09.2026, the day this component stopped
 * drawing a crop and the framed part it used to promise stopped being true; it names
 * that framed part again from the day this card draws the crop, because it is true
 * again (the frame's own sentence, `crop.framed`, is read out beside it).
 */
function WaitingPicture({
  item,
  broken,
  onOutcome,
  moved,
  onMove,
  mayDrag,
  served,
}: {
  item: PendingItem
  /** The circle the moderator has moved over this picture, or nothing where he has not
   *  (`PendingQueue`'s `circles`). Drawn in place of the member's, and sent with the approval. */
  moved: Crop | null
  /** Where a slider sends the circle he moves. */
  onMove: (crop: Crop) => void
  /** Asked at every press on the picture: false while the card is silent (`useTheQuiet`). */
  mayDrag: () => boolean
  /** The card's picture and served circle (`circleKeyOf`): a carry begun over another one is let go. */
  served: string
  /** Whether this picture has already failed to load, read off `PendingQueue`'s own
   *  `pictureOutcomes` rather than kept here. */
  broken: boolean
  /** Reported once, the moment the element says what became of its picture, and with the
   *  number of the picture it was drawn for: `loaded` when `<img onload>` fires, `failed`
   *  when `<img onerror>` does (a 404, a redirect nowhere, a file the browser cannot
   *  decode). Not asked to say which kind of failure, the same way the sentence this draws
   *  does not either. */
  onOutcome: (outcome: Outcome, photoId: number) => void
}) {
  const { t } = useI18n()
  /* Taken out of the item once and narrowed here, because the two handlers below are
     closures and a narrowing of `item.photoId` does not reach into a closure. */
  const { photoId } = item

  if (photoId === null) {
    return null
  }

  /* THE SENTENCE THAT STANDS FOR A PICTURE WHICH CANNOT BE LOADED IS IN THE HEAD OF THE CARD, not here (owner, P5,
     „Kartice verifikacije, pitanja P1 do P5": the sentence of today, moved to the head), beside the „Odobri" it
     explains, so it is the same fact read in one place. */
  if (broken) {
    return null
  }

  const picture = photoPath(item.id, photoId)

  return (
    <div className="pending__picture">
      {/* THE PORTAL'S ONE CONTROL OF A CIRCLE, the member's own (owner, 24.11.2026, PDL „Podešavanje kruga
          na slici radi identično na svakom mestu portala": „Zelim da ovo za sliku radi identično kao za bilo
          koje prilagođavanje kruga na slici na portalu"), handed a picture that stands rather than a file to
          choose (`standing`). So he drags the circle over the picture as the member does (owner, 24.11.2026:
          „Na kartici slike koja čeka administrator krug vuče po slici (prstom ili mišem), kao član; slika se
          tada ograničava po visini kao kod člana."), the picture is capped as the member's is, and the three
          sliders and the keyboard are the member's. What becomes of the picture is reported from the very
          element that draws it, for the two buttons that wait on it. A picture replaced under the card is a
          new address (`photoPath` carries the key), and the control keys its window by the address. */}
      <CropChooser
        id={`${item.id}-circle`}
        alt={t('verification.pictureAlt', { who: item.who })}
        chosen={{ name: picture, picture, crop: moved ?? item.crop, file: NOT_A_FILE }}
        onChange={(next) => {
          onMove(next.crop)
        }}
        standing={{
          onLoaded: () => onOutcome('loaded', photoId),
          onFailed: () => onOutcome('failed', photoId),
          mayDrag,
          served,
        }}
      />
    </div>
  )
}

/** What stands in for a file where nothing is chosen: the card hands the control a picture already on the
 *  portal, and the file is never read or sent (`CropChooser`, `standing`). */
const NOT_A_FILE = new File([], 'the-picture-that-waits')

/**
 * The three things a team is made of, changeable before it is made.
 *
 * The owner asked for it in the same breath as the approval itself: whoever
 * decides "may or may not change the team's data, and if they accept it" the
 * member is told (PDL P13, 03.08.2026). A name, a town and a country arrive as
 * the member typed them and the team carries them from then on, so the moment to
 * put a lower-case name right is before the record exists rather than after.
 *
 * Written into the same overlay of edits, keyed by the item,
 * so approving reads whatever is on screen rather than what arrived.
 */
function TeamFields({ item }: { item: PendingItem }) {
  const { t } = useI18n()
  const { edits, edit } = useSession()

  const value = (field: 'name' | 'city' | 'country' | 'bio' | 'link') =>
    String(edits[editsKeyOf(item)]?.[field] ?? proposed(item)[field])

  return (
    /* All three are obligatory in the definition a proposed team is saved
       against (`admin-tim.form.json`), so all three say so the way every field on
       the portal says it (forms/AskedLabel.tsx). The ids carry the row, because
       a queue draws these three once per proposal and an id written twice names
       the wrong box. */
    <div className="pending__fields">
      <div className="rankings__field">
        <AskedLabel id={`team-name-${item.id}`}>{t('admin.field.teamName')}</AskedLabel>
        <input
          id={`team-name-${item.id}`}
          type="text"
          value={value('name')}
          aria-required="true"
          maxLength={limitOf(tim, 'name')}
          onChange={(event) => edit(editsKeyOf(item), 'name', event.target.value)}
        />
      </div>

      <div className="rankings__field">
        <AskedLabel id={`team-city-${item.id}`}>{t('admin.field.city')}</AskedLabel>
        <input
          id={`team-city-${item.id}`}
          type="text"
          value={value('city')}
          aria-required="true"
          maxLength={limitOf(tim, 'city')}
          onChange={(event) => edit(editsKeyOf(item), 'city', event.target.value)}
        />
      </div>

      <div className="rankings__field">
        <AskedLabel id={`team-country-${item.id}`}>{t('admin.field.country')}</AskedLabel>
        <select
          id={`team-country-${item.id}`}
          value={value('country')}
          aria-required="true"
          onChange={(event) => edit(editsKeyOf(item), 'country', event.target.value)}
        >
          <option value="">{t('form.choose')}</option>
          {/* The region first and named, like every other choice of country on
              the portal (FormRenderer): nine members in ten pick one of these,
              and a flat list of two hundred and fifty is a list nobody reads. */}
          <optgroup label={t('form.region')}>
            {countries.region.map((one) => (
              <option key={one.code} value={one.code}>
                {one.name}
              </option>
            ))}
          </optgroup>
          <optgroup label={t('form.restOfWorld')}>
            {countries.rest.map((one) => (
              <option key={one.code} value={one.code}>
                {one.name}
              </option>
            ))}
          </optgroup>
        </select>
      </div>

      {/* THE DESCRIPTION AND THE LINK, since 23.11.2026 (PDL P13, „[ODLUKE 23.11.2026 ...]"): what
          the proposal or the change would write, corrected here like the three above and sent with
          the approval (`approvalOf`). Neither is obligatory, as on the forms that ask for them; the
          box takes as much as the route keeps (`admin-tim.form.json`, 360). */}
      <div className="rankings__field">
        <label htmlFor={`team-bio-${item.id}`}>{t('admin.field.teamBio')}</label>
        <textarea
          id={`team-bio-${item.id}`}
          value={value('bio')}
          maxLength={limitOf(tim, 'bio')}
          onChange={(event) => edit(editsKeyOf(item), 'bio', event.target.value)}
        />
      </div>

      <div className="rankings__field">
        <label htmlFor={`team-link-${item.id}`}>{t('admin.field.teamLink')}</label>
        <input
          id={`team-link-${item.id}`}
          type="url"
          value={value('link')}
          maxLength={limitOf(tim, 'link')}
          onChange={(event) => edit(editsKeyOf(item), 'link', event.target.value)}
        />
      </div>
    </div>
  )
}

/**
 * @param onlyItem the one item shown, for the windows of moderation over the table „Timovi” (owner, 19.12.2026, the plan
 *             of phase 1: „prozori moderacije za predlog, izmenu i logo sa svim današnjim radnjama, prečicama i
 *             proverama”), each opened from its own action in the row; the same card, keys and checks as the queue.
 * @param only the member number of the one competitor whose items are shown, for the window of moderation over the
 *             table „Takmičari” (owner, 19.12.2026: the window moves to phase 2, „sa današnjim radnjama moderacije
 *             (ispravka teksta i kruga, zaključavanje, prečice)”): the same cards, the same keys and the same lock, for
 *             his items alone. There is no „Odobri sve” (owner, 19.12.2026: „„Odobri sve” na Trkačkom profilu se uklanja; profil se
 *             odobrava po čoveku, u prozoru sa celim sadržajem”).
 */
export function PendingQueue({
  queue,
  only,
  onlyItem,
  onlyAbout,
  warningOf,
  wholeText = false,
  unsent,
  lastSaid,
  decidedElsewhere = null,
  saidBefore = null,
}: {
  queue: Queue
  only?: string
  onlyItem?: string
  /**
   * The key of the one record whose items are shown (`subjectId`), for the window of the comments waiting on one event
   * over the table „Događaji” (owner, 21.12.2026, PDL „Događaji faza 2”, (a): „Komentar na čekanju u radnoj listi otvara
   * prozor sa komentarima tog događaja koji čekaju, sa današnjim „Odobri” i „Obriši””): the same cards and keys.
   */
  onlyAbout?: string
  /** A sentence of warning a card carries in its head, or nothing (R4, 3: „Autor više nema odobren rezultat na ovom
   *  događaju.”); it changes nothing the card does, both decisions stay. */
  warningOf?: (one: PendingItem) => string | null
  /** The text of every card whole, with no „Prikaži ceo tekst”: the window of the comments of an event over the table
   *  „Događaji” (owner, 19.12.2026, PDL „Ekran „Događaji” u administraciji”: „Komentari se vide celi”). The screen of the
   *  other windows pass nothing, and the text is cut. */
  wholeText?: boolean
  /**
   * Written on every render with whether a correction of a team is open on a card shown AND differs from what the member
   * sent, which is what is typed and not sent (owner, 21.12.2026, PDL „ODLUKE 21.12.2026 … Timovi faza 3 (PR 946)", (a)): the
   * window that holds this card asks „Odbaciti ispravku?" before it closes while it is true. A ref and not a state, as
   * `tabStop` and `listed` are: the window reads it at the moment of the press that closes it, and a render it would ask for
   * is one the press cannot wait for.
   */
  unsent?: { current: boolean }
  /**
   * Written on every render, as `unsent` is, with what would be said of the one item shown (`onlyItem`) if it left the list
   * now, or nothing: the window over the table „Timovi” goes on to the next item once this one is gone, and takes the
   * sentence with it.
   */
  lastSaid?: { current: string | null }
  /** What `lastSaid` says instead of the route's own sentence for an item somebody else decided, where the one item shown has
   *  a sentence that names it: the words are read after its window has left. */
  decidedElsewhere?: string | null
  /** What was said of the item this window stood on before, for the bubble of this one: the window that would have said it
   *  has left with its item. */
  saidBefore?: string | null
}) {
  const { locale, t } = useI18n()
  const { decisions, edit, edits, notify, settle } = useSession()
  const overlay = useOverlay()
  /* The message carries the day the portal is being read as, so a walk through
     a simulated October is dated in October and not in the day it was walked. */
  const today = useToday()
  const waitingId = `waiting-${queue.id}`
  /** Which card has its reason field open. One at a time, as in the results. */
  const [open, setOpen] = useState<string | null>(null)
  /**
   * The card whose reason box has just been closed, so its buttons take the
   * focus back as they return.
   *
   * The box replaces the buttons of its own card, so both directions lose the
   * focus to the document: opening it takes the button that had it off the page,
   * and closing it takes the box. The focus then sits nowhere and the next Tab
   * starts the page from the top, past everything. Opening is answered inside the
   * box itself, which takes the focus as it appears (SendBack); this is the way
   * back. A panel in the header has the same problem and the same answer
   * (src/app/Dropdown.tsx).
   *
   * <p>Closed by the moderator („Odustani") or by the answer to what the box sent, a refusal
   * as much as a success (`putTheBoxAway`): the answer takes the box away as surely as he does,
   * and the focus goes to the same place.
   */
  const [closed, setClosed] = useState<string | null>(null)
  /**
   * THE TEAMS WHOSE CORRECTION IS OPEN (approved draft 07c: the fields „tek na „Ispravi”"), each on its own card, so
   * that opening one never takes away what was typed in another.
   *
   * <p><b>A correction counts only while it is open</b> (`teamOn`). It is put away by „Odustani", by „Ispravi"
   * pressed again and by „Odbij" on the same card (`putTheCorrectionAway`), it leaves with the card on „Odobri sa
   * ispravkom", and it is never open on a screen drawn afresh. So „Odobri" in the head of a card, which is drawn
   * only while no correction is open on it, never sends a
   * correction (plan of administration, remark of 28.11.2026: „Dva dugmeta za odobravanje iste
   * kartice, od kojih jedno ne šalje ispravku, su zamka"). Derived from that remark and the draft, not said by the
   * owner in these words.
   */
  const [correcting, setCorrecting] = useState<ReadonlySet<string>>(new Set())
  /**
   * THE TEAM A CARD STANDS FOR: as the member sent it, and with what is typed into the correction only while that
   * correction is open (review of PR 869, V1). The one place the corrections are read for a card, by its heading,
   * its town and its line, by the reason it cannot be approved and by the approval itself.
   *
   * <p><b>Why the correction and not the edits alone.</b> What is typed is kept by the session (`edits`), which
   * outlives this screen, and which correction is open is this screen's (`correcting`). Read off the edits alone, a
   * correction left open while the moderator went to another screen came back on a card drawn closed: its heading
   * said the corrected name with no word that it was one, and „Odobri" sent words the card did not
   * show. Asked of both, what is not on the screen is not sent.
   */
  const teamOn = (one: PendingItem): Proposed => teamFrom(one, correcting.has(one.id) ? edits : NO_CORRECTION)
  /** The fields of a card written back to what the member sent, through the one door the fields write through. */
  const writeTheProposalBack = (one: PendingItem): void => {
    const said = proposed(one)

    for (const field of TEAM_FIELDS) {
      edit(editsKeyOf(one), field, String(said[field]))
    }
  }
  /** The correction opened on a card, from the words the member sent and never from what an earlier visit typed. */
  const openTheCorrection = (one: PendingItem): void => {
    writeTheProposalBack(one)
    setCorrecting((now) => new Set(now).add(one.id))
  }
  /** The card the focus was last in, which is the one Tab stops at. */
  const [current, setCurrent] = useState<string | null>(null)
  /** Whether the box that lists the keys is open. */
  const [keysShown, setKeysShown] = useState(false)
  /** The card to give the focus to once it is drawn: the next one, after a decision took this one away. */
  const [focusCard, setFocusCard] = useState<string | null>(null)
  /** Every card drawn, by its item, so the arrows and a decision can give one the focus. */
  const cardElements = useRef(new Map<string, HTMLLIElement>())
  /** The items of the list in the order they are drawn, as the last render drew them. */
  const listed = useRef<string[]>([])
  /** The item of the card Tab stops at, as the last render chose it. */
  const tabStop = useRef<string | null>(null)
  /** Each team's „Ispravi", so „Odustani" can give it the focus back. */
  const correctors = useRef(new Map<string, HTMLButtonElement>())
  const wide = useWide()

  const cardFor = (id: string) => (card: HTMLLIElement | null): void => {
    if (card === null) {
      cardElements.current.delete(id)
    } else {
      cardElements.current.set(id, card)
    }
  }

  const correctorFor = (id: string) => (button: HTMLButtonElement | null): void => {
    if (button === null) {
      correctors.current.delete(id)
    } else {
      correctors.current.set(id, button)
    }
  }
  /**
   * What was last said about each card that has something to be said, drawn on the card it is about, the latest at the
   * end.
   *
   * <p><b>One per card and not one for the screen</b> (MY reading, from the review of PR 1118): a press at card B can be
   * answered while the decision about card A is still out, and the answer about A must neither take B's sentence away
   * nor stand in its place. The start of a press still empties all of it (`putTheLineAway`).
   */
  const [said, setSaid] = useState<readonly ServerRefusal[]>([])
  /**
   * Which card is open, on the width where they are folded, and WHO OPENED IT. One at a time: two
   * open cards on a telephone are the scrolling this was meant to end.
   *
   * <p>The second half is what lets an answer open the card it is about without ever folding a card
   * the moderator opened himself (`sayIt`, PENDING 28270): a card the moderator opened is his, and one
   * an answer opened gives way to the next answer, whose sentence replaces the first one's.
   */
  const [unfolded, setUnfolded] = useState<{ card: string; by: 'moderator' | 'answer' } | null>(null)
  const shown = unfolded?.card ?? null
  /**
   * Whether a decision is out with the route, so a second press before the first
   * has answered cannot start another one over the same items.
   *
   * A ref rather than the state beside it, exactly the way `ProposeTeam.tsx`
   * guards its own send against a second press before the first has answered:
   * state set inside the decision is not yet visible to a second click fired
   * before the render it would cause, and two clicks fired without waiting
   * are exactly what a double press or an impatient second try both are.
   */
  const outstanding = useRef(false)
  /**
   * The same fact as a render can see, so the button that decides can say it is
   * inert while one is out - the way this screen already says a button cannot
   * act (`aria-disabled`, beside `why` below). No sentence of its own the way
   * `ProposeTeam.tsx`'s `sending` has one.
   */
  const [deciding, setDeciding] = useState(false)
  /**
   * THE CARDS WHOSE REFUSAL IS OUT WITH THE ROUTE, as a render reads it, and `handingBackNow` as a press
   * reads it: ONE FACT IN THE TWO LIFETIMES A FACT HAS HERE, written at exactly one place
   * (`markHandingBack`) to the identical value, the way `pictureOutcomes` and `pictureOutcomesRef` are.
   * The state is for the box that sent the refusal, to say so and to tell its buttons off
   * (`SendBack`, `working`); the ref is for the press, because a second press can arrive before the
   * render the state would cause.
   *
   * <p><b>The cards, and not a flag and not `outstanding`.</b> `deciding` above is true while any
   * card's approval is out, and a box open on another card has nothing of its own out: told off for
   * another card's work it is a box that says it cannot act. The press and the display ask this one
   * set; neither asks the approval.
   */
  const [handingBack, setHandingBack] = useState<ReadonlySet<string>>(new Set())
  const handingBackNow = useRef<ReadonlySet<string>>(new Set())
  const markHandingBack = (now: ReadonlySet<string>): void => {
    handingBackNow.current = now
    setHandingBack(now)
  }
  /**
   * What has become of every picture this screen has drawn, by the picture (`pictureKey`), so the
   * two buttons beside a card can read the identical fact `WaitingPicture` already draws: a picture
   * that arrived, one that could not (PDL.md, "29. Slika koja ne moze da se ucita", owner
   * 27.09.2026, and the sentence it draws) and - by not being in it yet - one still on its way (PDL,
   * 11.10.2026: „Dok se slika učitava, oba dugmeta su neaktivna; kad se učita, oba rade.").
   *
   * Lifted up rather than left as `WaitingPicture`'s own state, on purpose: a
   * fact two places would otherwise carry separately is a fact that can
   * disagree, and the button needs the same answer the picture already gave,
   * not a second guess at it worked out from different props.
   *
   * Read by the render below to decide what to draw - the sentence, the
   * `aria-disabled` on this card's two buttons - and by nothing that runs
   * outside this render's own lifetime. `pictureOutcomesRef` beside it is that
   * second thing.
   */
  const [pictureOutcomes, setPictureOutcomes] = useState<Outcomes>(new Map())
  /**
   * THE SAME MAP, ANSWERED AS OF THE MOMENT OF THE PRESS rather than as of the render the press was
   * made in.
   *
   * <p>A report can arrive in the very tick of the press, before the render it asked for, and the
   * closure of the render the press was made in then answers with what had come of each picture
   * before that report. The ref answers as of the press itself, which is the instant the moderator
   * decided. So the press of a card's own Odobri asks this ref and not the render (`approveOne`):
   * „gledanje je uslov odobravanja" names a condition on the ACT of approving (PDL.md „29.", owner
   * 27.09.2026), and „Dok se slika učitava, oba dugmeta su neaktivna" (PDL, 11.10.2026).
   *
   * <p>Kept in step with `pictureOutcomes` at the single place either of them
   * changes (`settlePicture` below) rather than derived from it on each read,
   * which would be the closure problem this exists to avoid, moved one line
   * over.
   *
   * <p><b>WHAT THIS DOES NOT CLOSE, MEASURED RATHER THAN ASSUMED.</b> A row's
   * OWN picture failing WHILE that row's OWN approval is awaiting the route cannot
   * be caught: the guard is taken before `askTheServer` is called, so by the time a
   * picture could fail "during" that one call, this row's decision has already left
   * for the server. Nothing after the `await` re-asks this ref either, and it should
   * not: PDL P28f has the server showing an approved picture "tog trenutka", so a
   * `done` answer already means the server acted on it.
   */
  const pictureOutcomesRef = useRef<Outcomes>(new Map())
  /**
   * What a picture's element reported, written to both homes of the fact at this one place: the ref
   * first, because it is what the press of a card's own Odobri reads, at the moment of the press,
   * and the state second, to ask for the render that
   * draws the sentence and each button's `aria-disabled`. The base of the new map is the REF and
   * never the state: two reports can arrive before the render the first one asked for (a burst of
   * pictures), and a map built from the state its closure holds would lose the first
   * (`buttonsWaitForThePicture.test.tsx`, „in the same tick").
   * Neither is guarded against being told twice: an element says what became of its picture once, and
   * the one that says `failed` is replaced by the sentence in the same render, so a guard would be a
   * branch nothing can take (PR 405's own coverage run named this exact shape, for the failure alone).
   * A picture CAN be told about twice, though, by two elements: the list read again draws new ones over
   * the same picture, and the later word stands.
   */
  const settlePicture = (key: string, outcome: Outcome): void => {
    const next = new Map(pictureOutcomesRef.current).set(key, outcome)

    pictureOutcomesRef.current = next
    setPictureOutcomes(next)
  }
  /**
   * THE CIRCLES THE MODERATOR HAS MOVED, by the picture AND the circle it was served with (`circleKeyOf`).
   *
   * <p>Owner, 23.11.2026, PDL „Administracija sama podešava krug na članovoj slici": „kad takmičar pošalje
   * sliku na validaciju, ja kao Admin hoću da mogu da se poigram krugom pre nego što mu je odobrim." The
   * approval sends what is here beside the print (`approvalOf`), and a card he has not touched sends
   * nothing of the kind, so the member's circle is what is published.
   *
   * <p><b>Keyed by the served circle too, and that is what a member moving hers does to his.</b> The route
   * refuses his decision then („Slika je promenjena, pogledaj je ponovo."), the list is read again, and the
   * card comes back with her new circle: under a key nothing here holds, so it draws HER circle for him to
   * look at again rather than his over it, and a circle he moved over the old one is never sent over the
   * new one. A new picture is a new key for the same reason.
   */
  const [circles, setCircles] = useState<ReadonlyMap<string, Crop>>(new Map())
  const moveTheCircle = (one: PendingItem, crop: Crop): void => {
    setCircles((now) => new Map(now).set(circleKeyOf(one), crop))
  }
  /**
   * How many times the list has been read again because the route refused a decision about a
   * picture (`readTheQueueAgain`); bumping it is what reads it again while the screen stays.
   */
  const [revision, setRevision] = useState(0)
  /* The teams as well, for one rule: a name already in the league cannot be
     taken by a proposal (PDL P13). Read through what this visit has entered, so
     two proposals of the same name in one sitting cannot both go through. */
  /* HOW MANY TIMES A TEAM THE SERVER MADE OR CHANGED HAS BEEN LEARNT OF, since 23.11.2026: what bumps
     the two readers below so that the card of the next proposal asks again who is in a team and
     which names are taken, while this screen stays mounted. Dropping the cached answer alone would
     leave a mounted reader drawing the one it holds (`data/useResource.ts`, `revision`), and a
     moderator would be offered „Odobri" on a founder who is in a team now. */
  const [teamsWritten, setTeamsWritten] = useState(0)
  const state = combinePair(usePending(revision), useTeams(teamsWritten))
  /* The members, for the one rule a team proposal cannot be decided without:
     a member is in one team at a time (PDL P13), so a proposal from somebody who
     already has one cannot be approved. Read through the overlay like everything
     else, because the team a member got a minute ago in this same visit is in
     there and nowhere else. */
  const membersState = useCompetitors(teamsWritten)
  const allMembers = recordsOf(MEMBERS, dataOr(membersState, []), overlay)
  /* A CARD WHOSE WORDS, PICTURE OR TEAM CHANGE WHERE IT STANDS (the list read again) is silent until the hand stops
     (`useTheQuiet`), so the next press of the hand that was refused does not approve what nobody has looked at. The mark is
     what a decision about the card names (`refusalOf`), which is what the route compares. */
  const stillQuiet = useTheQuiet(
    new Map((state.status === 'ready' ? state.data[0] : []).map((one) => [one.id, JSON.stringify(refusalOf(one, ''))])),
  )

  /* EVERY KEY PRESSED IN A CHANGED CARD KEEPS IT SILENT THAT MUCH LONGER, a held one too, as in the window of a run. Heard
     on the document on the way down, because the box around a window of cards stops a held letter before the card hears it
     (`useTheLettersOfAQueue`). */
  useEffect(() => {
    const hear = (pressed: globalThis.KeyboardEvent): void => {
      for (const [id, card] of cardElements.current) {
        if (pressed.composedPath().includes(card)) {
          stillQuiet(id)
        }
      }
    }

    document.addEventListener('keydown', hear, true)

    return () => {
      document.removeEventListener('keydown', hear, true)
    }
  }, [stillQuiet])

  /**
   * THE LIST READ AGAIN, after the route refused a decision about a picture.
   *
   * <p>A refusal in the route's own words about a card that drew a picture says the screen is
   * not looking at the queue any more: the member sent another while the moderator looked
   * („Slika je promenjena, pogledaj je ponovo.", PDL, 10.10.2026), or somebody else decided the
   * row, or holds it. Left as it was, the card would go on drawing the picture it drew and naming
   * its key, and the next press would be refused the same way for ever. The cached answer is
   * dropped and the revision bumped, which is what reads it again while this screen stays
   * mounted: dropped alone, the screen would go on drawing the answer it holds
   * (`data/useResource.ts`, `revision`). It is the fix of the review of T5, for the queue of
   * cards (PENDING, „Odbijanje koje dokazuje da je ekran zastareo ostavlja zastareo crtež"), and
   * `ReviewQueue.tsx` makes it for the queue of results.
   *
   * <p>Asked only of a decision about a CARD THAT DREW A PICTURE, THE WORDS OF A BIOGRAPHY OR A TEAM
   * (`drewWhatItNames`; the biography since 18.10.2026, when a new text began to overwrite the one that
   * waits and a decision began to name the words it read: „Tekst je promenjen, pogledaj ga ponovo."; the
   * team since 23.11.2026, when a second change began to be written over the one that waits and a
   * decision began to name the words it saw: „Izmena tima je promenjena, pogledaj je ponovo."), and that
   * is the extent of what was asked and not a finding that no other refusal here proves a list stale. A
   * refusal about a team that is NOT that one (a name taken, a founder in a team) is left to say what it
   * says over a card that stays where it was; it is read again all the same, which costs one request
   * and cannot draw anything but what the route holds.
   */
  const readTheQueueAgain = (): void => {
    clearResourceCache('verification')
    clearResourceCache('roster')
    setRevision((was) => was + 1)
  }

  /**
   * APPROVING ONE CARD.
   *
   * <p>Answers whether the card was settled. A team that cannot be made, and a logo of a member who
   * no longer runs the team, are left standing and answer false: both `aria-disabled` buttons and the
   * letter O still reach here, and this is the one place the rule is held (the route does not hold
   * the second, `TeamLogoApiTest`,
   * `anApprovedLogoStandsOnTheTeamTheRowNamesWithTheModeratorsCircle`, approves the logo of a member
   * who has left the team, and the rule is the derived one of 25.11.2026).
   *
   * <p><b>It also leaves the sentence the route refused with on screen, and clears
   * it when a press succeeds.</b> Written here rather than returned for the caller
   * to set, so that nobody can forget it.
   */
  const approve = async (one: PendingItem, teams: Team[]): Promise<boolean> => {
    /* NO SECOND APPROVAL MAY OPEN WHILE THIS ONE IS OUT. Set before anything below awaits anything,
       and reset in `finally`, so a route that rejects outright still lets the next press in. */
    outstanding.current = true
    setDeciding(true)
    /* THE SENTENCE OVER THE CARDS IS EMPTIED WHEN A PRESS STARTS (`putTheLineAway`). */
    putTheLineAway()

    try {
      /* A TEAM'S LOGO MAKES NO TEAM (V112): it is a picture, decided as a portrait is, and held only to the rule
         of who sent it (`logoRefusal`). */
      const made = queue.id === 'teams' && !isTeamLogo(one) ? teamOn(one) : null

      if (
        made !== null &&
        refusal(
          made,
          addressesAgainst(one, teams, addressesIn(teams)),
          one,
          organisers(allMembers, teams),
          teams,
          allMembers,
        ) !== null
      ) {
        return false
      }

      /* The state is reachable: the administration changes the organiser while the logo waits (`TeamTable`'s
         „Podaci tima”), and the button says `aria-disabled` but a press on it, and the letter O, still come here. */
      if (isTeamLogo(one) && logoRefusal(one, teams, allMembers) !== null) {
        return false
      }

      /* THE SERVER DECIDES, AND NOTHING LOCAL HAPPENS BEFORE IT ANSWERS.
       *
       * Until 26.09.2026 the approval began at the `settle` below, so a moderator who approved a
       * photograph watched the card leave the queue while `competitor.photo_id` was never written:
       * the decision lived in the browser and F5 undid it (PDL P28f). So the order is the order: ask,
       * and write locally only in the branch that ran because the answer said it did. There is no
       * card made up in this visit any more (`propose` and the `prop-` cards of the session went on
       * 23.11.2026, the last that made one being the change of a team, which is a card of the
       * server's now), so every row on this screen has a route to decide it at. */
      const answer = await askTheServer(decisionPath(one.id), approvalOf(one, made, circles.get(circleKeyOf(one))))

      if (answer.got !== 'done') {
        /* READ AGAIN where the route refused a decision about a picture or a text: the card left
           standing then draws what the row holds now (`readTheQueueAgain`). */
        if (answer.got === 'refused' && drewWhatItNames(one)) {
          readTheQueueAgain()
        }

        sayIt({ id: one.id, answer })

        return false
      }

      settle(one.id, {
        status: 'approved',
        /* Nothing to write down. This was what a published biography went out
           as, back when a moderator adjusted the text and published what they
           left; since 06.08.2026 a biography is approved as the member wrote it
           or refused with a reason (PDL P22), so an approval publishes exactly
           what the card showed and there is nothing an approval could record
           that the item does not already say. */
        note: '',
        basis: '',
        memberNumber: '',
      })

      /* THE NEXT MOUNT READS THE SERVER AND NOT THIS VISIT'S FIRST ANSWER, which is the
         shape `admin/AdminLeagues.tsx` already has and the fault its own review found on
         25.09.2026: a decision recorded on the server and fixed only in the local overlay
         is a decision a remounted screen has never heard of, so the card comes back and a
         moderator decides it a second time. `usePending` reads the `verification` resource
         (`admin/pending.ts`), so that is the one cleared. */
      clearResourceCache('verification')
      /* AND THE ROSTER, whose tasks the window of moderation of „Takmičari” decides: left in the cache, a way out other
         than „Zatvori” (a link, the button Back) found the row and the numbers as they stood before the decision. */
      clearResourceCache('roster')

      /* AND THE COMMENTS, on the queue of them, so the event page asks the server for what it
         holds now: a rating published, the member's older one gone, and the overall mark worked
         out over that. The shape `RateEvent.tsx` has when its rating is published at once. Only on
         this queue: the others publish nothing under an event, and a reader handed an answer it
         still has every reason to trust would only ask again for nothing. */
      if (queue.id === 'comments') {
        clearResourceCache('comments')
      }

      /* AN APPROVED LOGO STANDS ON THE TEAM ON THE SERVER, so the list every page of the teams reads is no
         longer true. */
      if (isTeamLogo(one)) {
        clearResourceCache('teams')
        setTeamsWritten((was) => was + 1)
      }

      /* A ROW THE SERVER DECIDED MADE OR CHANGED THE TEAM ON THE SERVER, and nothing is written
         into the session for it since 23.11.2026. The approval writes the team, the founder's
         membership and his seat, tells him, and tells the teams that had asked him
         (`VerificationWriteApi`, `FoundingATeam`); a copy of all that written here as well stood
         beside the server's own team as a second one, under a number counted down from nought,
         and that was the team the owner saw appear and go (PDL P13, „[ZATEČENO 23.11.2026 ...]").
         What makes every screen agree is reading the two resources again. */
      if (made !== null) {
        clearResourceCache('teams')
        clearResourceCache('competitors')
        setTeamsWritten((was) => was + 1)
      }

      /* Takes a sentence about this card off the screen. */
      forget(one.id)

      return true
    } finally {
      outstanding.current = false
      setDeciding(false)
    }
  }

  /**
   * THE REFUSAL IS TAKEN OFF THE SCREEN WHEN THE NEXT PRESS STARTS, so that the line over the cards is
   * said again when the same card is refused again (owner, 21.10.2026, ADL „Red iznad kartica u redu za
   * proveru najavljuje se čitaču ekrana pri svakom odbijanju, i kad je ista kartica odbijena ponovo (red
   * se prazni kad pritisak krene)"; cause the review of PR 620).
   *
   * <p>A live region announces what CHANGES in it. A card refused twice in a row left the line with
   * the very words it already had (`refusedElsewhere` names the same card), so the second refusal
   * changed nothing in the document and was never announced. Emptying `said` at the press brings the
   * line down to nothing for the time the request is out, and the answer fills it again: the region
   * changes twice, and the second change is the announcement. The sentence on the refused card goes
   * with it, and comes back with the answer, which is the one that replaces it in any case (`said`
   * holds one). Not `sayIt`: that also opens a card, and a press that has only started has not
   * refused anything yet.
   */
  const putTheLineAway = (): void => {
    setSaid([])
    setBefore(null)
  }

  /** The sentences that have stood where they are seen, on their card, so one that outlives its card is not read out again. */
  const readOnACard = useRef(new WeakSet<ServerRefusal>())

  /** The name each card was last drawn under, so a sentence that outlives its card can still say which it is about. */
  const namedAs = useRef(new Map<string, string>())
  /** The sentences the line over the cards has said in the very words they keep once their card is gone. */
  const saidOverTheCards = useRef(new WeakSet<ServerRefusal>())

  /** The sentence about each card, on the card or over the list where the card has left; the box round it, which draws nothing. */
  const sentences = useRef(new Map<string, HTMLElement>())
  const lineOverTheCards = useRef<HTMLParagraphElement>(null)
  const sentenceFor = (id: string) => (box: HTMLElement | null): void => {
    if (box === null) {
      sentences.current.delete(id)
    } else {
      sentences.current.set(id, box)
    }
  }
  const placed = useRef<readonly Placed[]>([])
  /** The refusals already asked whether they are in sight, and whether their card had left when they were. */
  const lookedAt = useRef(new WeakMap<ServerRefusal, boolean>())
  /**
   * THE REFUSALS THAT CAME WHERE NOBODY SAW THEM, said in the bubble at the foot of the window (`Toast`: the shape the owner
   * chose for the outcome of an action on „Takmičari", 20.12.2026, a refusal of the server included). MY reading, from the
   * reviews of PR 1124, and not a decision of the owner's. The line over the cards and the sentence on the card stand as they
   * did; the bubble takes no room, so nothing under a finger moves, and nothing is scrolled.
   */
  const [unseen, setUnseen] = useState<{ of: readonly ServerRefusal[]; stamp: number }>({ of: [], stamp: 0 })
  /** `saidBefore`, put into the bubble once the window stands, because a region created together with its words is often not
   *  announced (`Toast`). The next press puts it away with everything else that was said (`putTheLineAway`). */
  const [before, setBefore] = useState<string | null>(null)

  useEffect(() => {
    setBefore(saidBefore)
  }, [saidBefore])

  /**
   * WHETHER WHAT WAS SAID IS IN SIGHT, asked of the page and not of which card is open: a card that is open can be out of
   * sight. Asked of a refusal when it comes and again when its card leaves the list, because its sentence then stands
   * somewhere else with other words. One in the bubble is asked again whenever the page is drawn or scrolled, and leaves the
   * bubble once its own sentence is in sight; it does not come back by scrolling away, because it has been seen.
   */
  const look = useCallback((): void => {
    const fresh = new Set(
      placed.current.filter((one) => lookedAt.current.get(one.refusal) !== one.gone).map((one) => one.refusal),
    )
    const out = placed.current
      .filter(
        (one) =>
          one.sayable &&
          !(one.drawn && isInSight(sentences.current.get(one.refusal.id))) &&
          !(one.named && isInSight(lineOverTheCards.current)),
      )
      .map((one) => one.refusal)
    const anew = out.some((one) => fresh.has(one))

    for (const one of placed.current) {
      lookedAt.current.set(one.refusal, one.gone)
    }

    setUnseen((now) => {
      const of = out.filter((one) => fresh.has(one) || now.of.includes(one))

      return anew || of.length !== now.of.length ? { of, stamp: now.stamp + (anew ? 1 : 0) } : now
    })
  }, [])

  /* In the second frame: the browser moves the page to hold what the reader is at in its place only as the first is drawn, and
     the button that takes the focus back and a swallowed press have scrolled it by then. */
  useEffect(() => {
    if (placed.current.length > 0 || unseen.of.length > 0) {
      requestAnimationFrame(() => {
        requestAnimationFrame(look)
      })
    }
  })

  const somethingUnseen = unseen.of.length > 0

  useEffect(() => {
    if (!somethingUnseen) {
      return undefined
    }

    document.addEventListener('scroll', look, true)

    return () => {
      document.removeEventListener('scroll', look, true)
    }
  }, [look, somethingUnseen])

  /** A decision the route took: what was said about THAT card goes, and what was said about another stays. */
  const forget = (id: string): void => {
    setSaid((now) => now.filter((one) => one.id !== id))
  }

  /**
   * THE SENTENCE, AND THE CARD IT IS ABOUT OPENED SO THAT IT CAN BE READ.
   *
   * <p><b>The opening is not a nicety and it was measured against the stylesheet.</b>
   * Below 51.25em a card is a fold - `Verification.css` gives `.pending__card`
   * `display: none` and only `--open` brings it back - and the sentence is drawn
   * inside that card. The buttons are inside the fold too, so a moderator on a telephone
   * has opened the card to press anything, but the answer may arrive after he has folded it
   * or opened another.
   *
   * <p>So the card the route refused is the one thing the moderator now has to look at,
   * and it opens.
   *
   * <p><b>Unless the moderator opened a card himself, which an answer never folds</b> (PENDING 28270,
   * measured at 360). One card is open at a time on a telephone, so opening the refused one closes the
   * card he is reading: an answer for card A that arrives while he reads card B - a press on A still
   * out - took B away from under him. The card he opened is his and the
   * answer is not the one to take it. The sentence is then drawn in A, which stays folded, and it is
   * there when he opens A. That is a boundary and it is written down as one: the alternative is a
   * second open card, which is the scrolling the fold was written to end. It is MY reading and not a
   * recorded decision.
   *
   * <p><b>A card an earlier ANSWER opened is not his</b>, and gives way: the sentence it was opened
   * for is replaced by this one (`said` holds one), so leaving it open would show the old card with
   * nothing to read in it and hide the new sentence in a card that is folded.
   *
   * <p>Above that width nothing is folded and this changes nothing anybody can see.
   */
  const sayIt = (refusal: ServerRefusal): void => {
    setSaid((now) => [...now.filter((one) => one.id !== refusal.id), refusal])
    setUnfolded((now) => (now === null || now.by === 'answer' ? { card: refusal.id, by: 'answer' } : now))
  }

  /** A decision asked about a card that is still silent is not sent, and the card says why in the route's own sentence. */
  const swallowed = (one: PendingItem): boolean => {
    const silence = stillQuiet(one.id)

    if (silence === false) {
      return false
    }

    sayIt({ id: one.id, answer: { got: 'refused', reason: changedSentenceOf(one) }, swallowed: { silence } })

    return true
  }

  /**
   * THE BOX GOES WHEN ITS ANSWER COMES, WHICHEVER ANSWER IT IS (owner, 02.10.2026; PDL, „Odbijanje
   * zatvara pitanje kao i uspeh": „na svaki odgovor servera pitanje se zatvara, a razlog odbijanja
   * stoji uz dugme"), and it is THAT CARD'S box and no other's.
   *
   * <p><b>Why „that card's".</b> One box is open at a time, but a refusal can still be out when the
   * moderator opens the box on another card - the first box is replaced and its request goes on - and
   * the answer that comes back for the first must not take the second away with the words he has
   * begun to write in it. A decision the route took used to end in `setOpen(null)`, which closes
   * whichever box is open: the settled card's own box goes with the card, so what that line added was
   * the closing of somebody else's.
   *
   * <p><b>And a success still has to close its own card's box</b>, though the card goes: a box
   * left naming a settled card would stay open over a queue that has emptied
   * (`adminFlows.test.tsx`, „draws no star on a queue that has emptied").
   *
   * <p>The card is named in `closed` as well, so its buttons take the focus back as they return: on a
   * refusal that is the whole of where the focus goes, because the box that had it has left. The
   * sentence the route gave stands on the card above those buttons (`WhatTheServerSaid`).
   */
  const putTheBoxAway = (one: PendingItem): void => {
    setOpen((now) => (now === one.id ? null : now))
    setClosed(one.id)
  }

  /**
   * HANDING ONE BACK, or deleting it where that is what the queue does to an item
   * it will not take (`queues.ts`, `outcomeFor`).
   *
   * <p>The same order as the approval above and for the same reason: the route
   * records the decision, and only then does anything local happen. A refusal
   * written in the browser alone is the same fault one way round as the other -
   * the card leaves the queue, the member is told his picture was sent back, and
   * `verification.state` still says `waiting`, so the next moderator to open the
   * queue is asked the same question and the member hears twice.
   *
   * <p><b>What the route can refuse this with that an approval cannot:</b> „Uz
   * odbijanje je razlog obavezan." (`A_REFUSAL_NEEDS_A_REASON`). The box already
   * asks for one on every queue but the comments (`SendBack`, `optional`), so a
   * moderator normally never reaches the server to hear it; it is answered all the
   * same, because the box is the floor and the route decides - the same division
   * `leagueWrites.ts` names for the address of a competition.
   */
  const handBack = async (one: PendingItem, reason: string): Promise<void> => {
    /* AND HERE, for the same reason as at the start of `approve` (`putTheLineAway`). */
    putTheLineAway()

    /* AND THE DECISION IS THE SERVER'S FOR EVERY ROW, since there is no card made up in this visit any
       more (see `approve`). */
    /* The card after this one, read while it is still in the list (`nextAfter`). */
    const after = nextAfter(one)
    const answer = await askTheServer(decisionPath(one.id), refusalOf(one, reason))

    if (answer.got !== 'done') {
      sayIt({ id: one.id, answer })
      putTheBoxAway(one)

      /* A refusal of a picture that moved on says the list is stale as the approval's does
         (`readTheQueueAgain`), and it reads it again for the same reason: the box has just
         closed over the reason he typed about a picture that is not on the row any more, and
         the card must draw the one that is before he writes another. */
      if (answer.got === 'refused' && drewWhatItNames(one)) {
        readTheQueueAgain()
      }

      return
    }

    /* For the reason the approval clears it: a decision the server has recorded and
       the overlay has patched is one a remounted screen must read from the server
       (`admin/AdminLeagues.tsx`, review 25.09.2026). Skipped for a proposal along
       with the request above: nothing server-side changed for the cache to be
       wrong about. */
    clearResourceCache('verification')
    /* For the reason the approval drops it. */
    clearResourceCache('roster')

    forget(one.id)

    settle(one.id, {
      status: 'rejected',
      note: reason,
      basis: '',
      memberNumber: '',
    })

    /* A reason the member never reads is a reason to nobody, and on this queue the
       member is expected to act on it. The portal already has an inbox, so it goes
       there in the words the moderator wrote (PDL P22, P28a).
     *
       Both sorts, since 15.08.2026. It used to be the picture alone, because a
       biography was published rather than refused and had nothing to send; when the
       owner withdrew that (PDL P22, 06.08.2026) the refusal arrived without the
       message, so the empty box went on promising „Član dobija tvoj razlog" and the
       member's inbox stayed exactly as it was. A review measured it: two messages
       before, two after.
     *
       Each under its own heading. Handed the picture's, a refused biography would
       reach the member as „Profilna slika je vraćena", which is a message about a
       thing they did not send. */
    /* Bound once and narrowed, rather than asked twice and coerced. Written as
       `t(String(returned(...)))`, the guard below it could be deleted without the
       compiler saying a word: a review replaced it with `if (true)` and all 1902
       tests passed, while a refusal on any of the other four queues then wrote
       „null" to whoever `memberNumber` named, which where that is empty is the whole
       league. `String()` is not on the list ADL A14 bans, and it lies in exactly the
       way that list exists to stop. */
    const heading = returned(queue, one)

    if (heading !== null) {
      notify({
        from: t('app.name'),
        to: one.memberNumber,
        subject: t(heading),
        body: reason,
        date: today,
      })
    }

    putTheBoxAway(one)
    setFocusCard(after)
  }

  /**
   * `handBack`, WITH THE GUARD THE BOX NEEDS: one refusal per card at a time, and nothing else is
   * its business.
   *
   * <p><b>What it cost without one, measured.</b> `handBack` kept no record of itself, so a second
   * press on „Odbij uz ovaj razlog" sent a second decision for the same card - the route answered it
   * 409 and the moderator was told his first one had failed - and „Odustani" closed the box over a
   * request that went on (owner, 02.10.2026: „Ne", „Odustani" and Escape do nothing while a request
   * is out). Written round `handBack` rather than into it, so the act and the guard stay two things a
   * reader can tell apart.
   *
   * <p><b>It asks about ONE CARD.</b> A guard on the whole approval (`outstanding`) once made a box
   * opened on another card read live and send nothing (review of 02.10.2026). The press and the display
   * ask the SAME fact, and the approval's own flags (`outstanding`, `deciding`) are not touched here at
   * all, so a card's „Odobri" and a refusal on another card do not wait on each other.
   *
   * <p><b>What this does not guard, written down rather than left to be found.</b> The approval of THIS
   * card: the box opened on the card whose approval is out can send its refusal beside it. The route records the first decision it receives for a card and
   * answers the second 409 (`VerificationWriteApi.decide`) and the sentence says so, which is the
   * contract this queue had on `main`.
   */
  const handBackGuarded = async (one: PendingItem, reason: string): Promise<void> => {
    if (handingBackNow.current.has(one.id)) {
      return
    }

    markHandingBack(new Set(handingBackNow.current).add(one.id))

    try {
      await handBack(one, reason)
    } finally {
      markHandingBack(new Set([...handingBackNow.current].filter((each) => each !== one.id)))
    }
  }

  /**
   * THE CARD WHOSE DECISION JUST LEFT, AND THE FOCUS GOES TO THE NEXT ONE (plan of administration 14.4, approved
   * with the drafts on 28.11.2026), as on the queue of results (`ReviewQueue.tsx`): read before the request goes,
   * while the card is still in the list, and given only where the focus went with the card - which is the page's
   * body once the element that held it has left (the review of PR 858, V1: a reason typed for one card while the
   * answer for another was out must not be taken away from under the moderator).
   */
  /** Who sent a card, by name: a row may be about nobody in the record at all (V9), and then it says so. */
  const senderOf = (one: PendingItem): string => (one.who === '' ? t('verification.sentByAnonymous') : one.who)

  const nextAfter = (one: PendingItem): string | null => {
    const at = listed.current.indexOf(one.id)

    return listed.current[at + 1] ?? listed.current[at - 1] ?? null
  }

  useEffect(() => {
    if (focusCard !== null) {
      if (document.activeElement === document.body) {
        cardElements.current.get(focusCard)?.focus()
      }

      setFocusCard(null)
    }
  }, [focusCard])

  /* EVERY CONTROL OF EVERY CARD BUT ONE OUT OF THE ORDER OF TAB, as `ReviewQueue.tsx` does it for its rows (plan of
     administration 14.4: the list is one stop for Tab, and the arrows walk it). Unlike a row of results, a card
     holds controls that carry a `tabindex` of their own (the circle over a picture), so what each had is kept on it
     and given back rather than taken away. */
  useLayoutEffect(() => {
    for (const [id, card] of cardElements.current) {
      for (const one of card.querySelectorAll<HTMLElement>(FOCUSABLE)) {
        if (!one.hasAttribute(TAB_WAS)) {
          one.setAttribute(TAB_WAS, one.getAttribute('tabindex') ?? '')
        }

        const was = one.getAttribute(TAB_WAS)

        if (id !== tabStop.current) {
          one.setAttribute('tabindex', '-1')
        } else if (was === '') {
          one.removeAttribute('tabindex')
        } else {
          one.setAttribute('tabindex', String(was))
        }
      }
    }
  })

  /**
   * THE CORRECTION OF A TEAM PUT AWAY (approved draft 07c: „Odustani"). What was typed in it stops counting the
   * moment it is closed (`teamOn`), so the „Odobri" in the head that comes back sends the proposal as it arrived and
   * never a correction the moderator gave up (plan of administration, remark of 28.11.2026: „Dva dugmeta za
   * odobravanje iste kartice, od kojih jedno ne šalje ispravku, su zamka"); the next one opened starts from the
   * member's words (`openTheCorrection`).
   */
  const putTheCorrectionAway = (one: PendingItem): void => {
    setCorrecting((now) => new Set([...now].filter((each) => each !== one.id)))
  }

  return (
    <div className="member">
      <Resource state={state}>
        {([items, listedTeams]) => {
          const teams = recordsOf(TEAMS, listedTeams, overlay)
          /* The addresses once for the screen rather than once per card, and the
             reason for one card off them. */
          const addresses = addressesIn(teams)
          /** The team an item is about, as the list has it now. Nothing for a
           *  proposal, which is about no team yet and carries no id, and nothing for a
           *  change whose team has been deleted since it was sent. Asked of the id
           *  alone: a proposal carries none, so there is no sort to test for and no
           *  branch here that nothing can reach. */
          const teamOf = (one: PendingItem) => teams.find((each) => String(each.id) === one.subjectId)

          const refusedFor = (one: PendingItem) =>
            isTeamLogo(one)
              ? logoRefusal(one, teams, allMembers)
              : queue.id === 'teams'
              ? refusal(
                  teamOn(one),
                  addressesAgainst(one, teams, addresses),
                  one,
                  organisers(allMembers, teams),
                  teams,
                  allMembers,
                )
              : null
          const waiting = waitingIn(items, decisions, queue.id).filter(
            (one) =>
              (only === undefined || one.memberNumber === only) &&
              (onlyItem === undefined || one.id === onlyItem) &&
              (onlyAbout === undefined || one.subjectId === onlyAbout),
          )
          /* THE ONE CARD THE TAB KEY STOPS AT: the card last in focus while it is still in the list, and the first
             card otherwise (`ReviewQueue.tsx`, the same words). */
          const stop = waiting.some((one) => one.id === current) ? current : (waiting[0]?.id ?? null)

          tabStop.current = stop
          listed.current = waiting.map((one) => one.id)

          if (unsent !== undefined) {
            unsent.current = waiting.some(
              (one) => correcting.has(one.id) && TEAM_FIELDS.some((field) => teamOn(one)[field] !== proposed(one)[field]),
            )
          }

          /** What a card is called on the screen: the team's name as it will be if the card is taken,
           *  the subject for every other queue. One home for the heading of a card and for the sentence
           *  that names a card elsewhere (`overTheCards`). */
          const headingOf = (one: PendingItem) =>
            queue.id === 'teams' ? teamOn(one).name : one.subject

          /** What a sentence calls a card: its heading, and for a comment the member who wrote it (owner, 28.12.2026, PDL
           *  „Kod komentara {naziv} u rečenici”), because every comment of a window is about the one event its heading says. */
          const nameOf = (one: PendingItem) => (queue.id === 'comments' ? senderOf(one) : headingOf(one))

          /** Whether a card is folded shut, so nothing drawn in it is seen: only on a telephone, only a card that folds
           *  (`foldsAway`) and is not the open one. */
          const folded = (one: PendingItem): boolean => !wide && foldsAway(queue, one) && shown !== one.id

          /** THE CARD THE ROUTE REFUSED WHILE THE MODERATOR READS ANOTHER ONE (owner, 20.10.2026, PDL „Red za
           *  proveru: kad server odbije odgovor na kartici A dok moderator čita karticu B"; PENDING 28270):
           *  the latest card, not the open one, whose answer the route refused or the connection did not bring, at
           *  every width. A card that is not folded is still not a card that is seen: a window taller than the
           *  screen holds it out of sight. Nothing where the card has left the queue (the stray sentence below says
           *  that).
           *  A press the silence swallowed was never sent, so the card is named for it only where it is folded shut,
           *  and by other words: that the submission has changed (owner, 28.12.2026, PDL „Rečenica za prijavu koja se
           *  promenila a njena kartica se ne vidi"). „nije prihvaćen" is for an answer that was sent and not taken. */
          const namedFor = (each: ServerRefusal) =>
            waiting.find(
              (one) => one.id === each.id && (each.swallowed === undefined ? shown !== one.id : folded(one)),
            )
          const elsewhere = said.findLast((each) => namedFor(each) !== undefined)
          const elsewhereCard = elsewhere === undefined ? undefined : namedFor(elsewhere)
          let overTheCards = ''

          if (elsewhereCard !== undefined) {
            const name = nameOf(elsewhereCard)

            if (elsewhere?.swallowed === undefined) {
              overTheCards = t('verification.refusedCardNamed', { name })
            } else {
              overTheCards = t('verification.changedCardNamed', { name })
              saidOverTheCards.current.add(elsewhere)
            }
          }

          for (const one of waiting) {
            namedAs.current.set(one.id, nameOf(one))
          }

          /**
           * WHAT IS SAID OF A CARD THE LIST NO LONGER HOLDS. Where the sentence about it is that it was changed
           * (`CHANGED_MEANWHILE`: the route's own word, or ours to a swallowed press), the card is named (owner,
           * 28.12.2026, the same decision as above). Every other answer stands as it came: a card that went because
           * it had been decided did not change.
           */
          const ofNoCard = (each: ServerRefusal): ServerRefusal['answer'] => {
            /* Every sentence is about a card this screen has drawn, so there is a name. */
            const name = String(namedAs.current.get(each.id))

            return each.answer.got === 'refused' && CHANGED_MEANWHILE.includes(each.answer.reason)
              ? { got: 'refused', reason: t('verification.changedCardNamed', { name }) }
              : each.answer
          }

          const isGone = (each: ServerRefusal): boolean => !waiting.some((one) => one.id === each.id)

          /** What the bubble says of a card that has left the list, or nothing where the route had no words of its own. */
          const onceGone = (each: ServerRefusal): string | null => {
            const answer = ofNoCard(each)

            return answer.got === 'refused' ? answer.reason : null
          }

          if (lastSaid !== undefined) {
            const words = said.map(onceGone)[0] ?? null

            lastSaid.current = words === ALREADY_DECIDED ? (decidedElsewhere ?? words) : words
          }

          /**
           * WHAT THE BUBBLE SAYS OF A REFUSAL NOBODY SAW: the words of the line over the cards, and where the card has left
           * the list the words that stand over the list. Nothing for a card that left after an answer that brought no words
           * of the route's own: it was said when it came, and „Otvori karticu" would point at a card that is not there.
           */
          const bubbleOf = (each: ServerRefusal): string | null => {
            if (isGone(each)) {
              return onceGone(each)
            }

            /* The card was drawn, so there is a name (`namedAs`). */
            const name = String(namedAs.current.get(each.id))

            return t(each.swallowed === undefined ? 'verification.refusedCardNamed' : 'verification.changedCardNamed', { name })
          }

          placed.current = said.map((each) => ({
            refusal: each,
            gone: isGone(each),
            drawn: !waiting.some((one) => one.id === each.id && folded(one)),
            named: each === elsewhere,
            sayable: bubbleOf(each) !== null,
          }))

          /* Read out by the bubble only where nothing else on the screen reads the same words out. */
          const readElsewhere = unseen.of.every((each) => isGone(each) || each === elsewhere)

          /**
           * ONE PRESS OF A CARD'S OWN „ODOBRI", from the head or from the correction of a team.
           *
           * <p>Held back while an approval is already out (`outstanding`). And asked of
           * `pictureOutcomesRef`, the ref and not the render, whether the picture can be seen at the press (PDL.md
           * „29.", owner 27.09.2026, and 11.10.2026).
           * NOT asked here: `why` (a team it cannot decide), which `approve` already skips (`refusal`).
           */
          const approveOne = (one: PendingItem): void => {
            /* The silence first, so a press made while another decision is out is still a hand that has not stopped. */
            if (
              !swallowed(one) &&
              !outstanding.current &&
              mayApprove(cardPictureOf(one, pictureOutcomesRef.current))
            ) {
              const after = nextAfter(one)

              void approve(one, teams).then((done) => {
                if (done) {
                  setFocusCard(after)
                }
              })
            }
          }

          /**
           * ONE KEY PRESSED WHILE THE FOCUS IS IN A CARD OF THE LIST (owner, 28.11.2026, O11: „rade samo dok je fokus
           * u spisku"), and so heard on the card and nowhere else - and not from a field IN the card either: the
           * correction of a team and the box of a reason are typed into inside the card, and a letter typed there is
           * a letter, never a decision (WCAG 2.2 SC 2.1.4). A slider is a field too, so the arrows over the circle
           * move the circle and not the focus.
           *
           * <p>The arrows (and J and K) move to the card above and below, „?" opens the list of keys, O, V and I press
           * the card's OWN control that says the letter in its box, so a key is never a second door with rules of
           * its own. S puts the focus on the circle over the picture, whose arrows move it (owner, P3, „Kartice
           * verifikacije, pitanja P1 do P5"). Enter on the card itself (owner, P4): at the width of a computer it
           * shows or hides the whole text where the text is cut, by pressing the card's own „Prikaži ceo tekst",
           * and on a telephone it opens or folds a card that folds (`foldsAway`). Nothing for deleting a comment, which
           * cannot be undone (approved draft 07b).
           */
          const onCardKey = (pressed: KeyboardEvent<HTMLLIElement>, one: PendingItem): void => {
            if (pressed.altKey || pressed.ctrlKey || pressed.metaKey || typedInto(pressed.target)) {
              return
            }

            const key = pressed.key.toLowerCase()
            const step = key === 'arrowdown' || key === 'j' ? 1 : key === 'arrowup' || key === 'k' ? -1 : 0

            if (step !== 0) {
              pressed.preventDefault()
              cardElements.current.get(listed.current[listed.current.indexOf(one.id) + step] ?? '')?.focus()

              return
            }

            if (key === 'enter' && pressed.target === pressed.currentTarget) {
              pressed.preventDefault()

              if (wide) {
                pressed.currentTarget.querySelector<HTMLElement>('[data-more]')?.click()
              } else if (foldsAway(queue, one)) {
                setUnfolded(shown === one.id ? null : { card: one.id, by: 'moderator' })
              }

              return
            }

            if (key === '?') {
              pressed.preventDefault()
              setKeysShown(true)

              return
            }

            if (key === KEY.picture.toLowerCase()) {
              const circle = pressed.currentTarget.querySelector<HTMLElement>('.crop__choosing input')

              if (circle !== null) {
                pressed.preventDefault()
                circle.focus()
              }

              return
            }

            const control = KEYED.has(key)
              ? pressed.currentTarget.querySelector<HTMLElement>(`[data-key="${key}"]`)
              : null

            if (control !== null) {
              pressed.preventDefault()
              control.click()
            }
          }

          return (
            <>
              <div className="pending__bar">
                <h2 className="profile__section" id={waitingId}>
                  {t('review.waiting')} <span className="profile__count">{waiting.length}</span>
                </h2>

              </div>

              {/* THE REFUSAL ON A CARD THE MODERATOR IS NOT LOOKING AT, named over the cards (owner, 20.10.2026,
                  PDL „Red za proveru: kad server odbije odgovor na kartici A dok moderator čita karticu B"),
                  standing in the document with nothing in it when there is nothing to say (WCAG 2.2 SC 4.1.3). */}
              <p ref={lineOverTheCards} className="pending__elsewhere" role="status">
                {overTheCards}
              </p>

              {/* A SENTENCE ABOUT A CARD THE LIST NO LONGER HOLDS, said over the list where the card
                  stood (`readTheQueueAgain`; `ReviewQueue.tsx` has the same, `saidOfNoRow`). */}
              {said
                .filter(isGone)
                .map((each) => (
                  <div key={each.id} ref={sentenceFor(each.id)}>
                    <WhatTheServerSaid
                      answer={ofNoCard(each)}
                      quiet={readOnACard.current.has(each) || saidOverTheCards.current.has(each)}
                    />
                  </div>
                ))}

              <div className="pending__unseen" aria-hidden={somethingUnseen && readElsewhere ? true : undefined}>
                <Toast
                  said={
                    somethingUnseen
                      ? { words: unseen.of.map(bubbleOf).join(' '), stamp: unseen.stamp }
                      : before === null
                        ? null
                        : { words: before, stamp: 0 }
                  }
                />
              </div>

              {waiting.length === 0 ? (
                <p className="profile__empty">{t('verification.empty')}</p>
              ) : (
                <>
                  {/* Named after the heading above it, so the list is told apart from the navigation. */}
                  <ul className="submissions" aria-labelledby={waitingId}>
                    {waiting.map((one) => {
                      /* Worked out once for the card. */
                      const why = refusedFor(one)
                      const sentence = said.find((each) => each.id === one.id)

                      if (sentence !== undefined && !folded(one)) {
                        readOnACard.current.add(sentence)
                      }

                      const about = teamOf(one)
                      /* One of four (`./cardPicture.ts`): no picture, one on its way, one that arrived, one
                         that did not; read off the state `WaitingPicture` reports into. */
                      const picture = cardPictureOf(one, pictureOutcomes)
                      const folds = foldsAway(queue, one)
                      const opened = !folds || shown === one.id
                      const asTeam = queue.id === 'teams' && !isTeamLogo(one) ? teamOn(one) : null
                      const isCorrecting = asTeam !== null && correcting.has(one.id)
                      const boxOpen = open === one.id
                      /* Approving cannot act, and why, said in one place for both doors that approve. */
                      const approvalHeld =
                        why !== null || deciding || !mayApprove(picture)
                      const approvalSaidBy =
                        why !== null
                          ? `${one.id}-blocked`
                          : picture === 'failed'
                            ? `${one.id}-picture-unavailable`
                            : undefined

                      return (
                        <li
                          key={one.id}
                          ref={cardFor(one.id)}
                          className="submissions__item pending__item"
                          /* THE LIST IS ONE STOP FOR TAB, the arrows walk it (the shape of `ReviewQueue.tsx`). */
                          tabIndex={one.id === stop ? 0 : -1}
                          onFocus={() => {
                            setCurrent(one.id)
                          }}
                          onKeyDown={(pressed) => {
                            onCardKey(pressed, one)
                          }}
                        >
                          <div className="pending__head">
                            <div className="pending__who">
                              {/* What it will be called if it is taken, and for a team where it is: the town
                                  beside the name, quieter (approved draft 07c). Beside the heading and not in it,
                                  so the card is still named by its name alone, as every other card is. */}
                              <div className="pending__title">
                                <h3 className="pending__subject">{headingOf(one)}</h3>
                                {asTeam !== null && placeOf(asTeam) !== '' && (
                                  <span className="pending__where">· {placeOf(asTeam)}</span>
                                )}

                                {/* THE ACTIONS IN THE HEAD OF THE CARD, at every width and in the same place on every
                                    card (approved draft 07, and the plan's answer to the agent: „u zaglavlju kartice,
                                    na istom mestu na svakoj kartici"), so on a telephone they are there with the card
                                    folded (owner, 28.11.2026, O3: „radnje ostaju vidljive u redu"). Not while the box
                                    of a reason is open on the card, whose own buttons decide then. */}
                                <div className="pending__acts">
                                  {!boxOpen && !isCorrecting && (
                                    <ActionButton
                                      symbol={SYMBOL.check}
                                      word={t('review.approve')}
                                      tipped={t('review.keyed', { word: t('review.approve'), key: KEY.approve })}
                                      data-key={KEY.approve.toLowerCase()}
                                      aria-keyshortcuts={KEY.approve}
                                      className="button button--primary"
                                      /* Not switched off: it says it cannot act and points at why. */
                                      aria-disabled={approvalHeld}
                                      aria-describedby={approvalSaidBy}
                                      onClick={() => {
                                        approveOne(one)
                                      }}
                                    />
                                  )}

                                  {/* Deleting opens the box the refusals open, and asks for a note that may be left
                                      empty (owner, 06.08.2026). No key of its own, because it cannot be undone
                                      (approved draft 07b). */}
                                  {!boxOpen && outcomeFor(queue, one) === 'delete' && (
                                    <ActionButton
                                      symbol={SYMBOL.cross}
                                      word={t('verification.delete')}
                                      className="button button--secondary"
                                      /* The visible word inside the name it is read by (WCAG 2.2 SC 2.5.3). */
                                      name={t('verification.deleteNamed', { name: nameOf(one) })}
                                      autoFocus={one.id === closed}
                                      onClick={() => {
                                        setOpen(one.id)
                                      }}
                                    />
                                  )}

                                  {/* THE BUTTON THAT HANDS IT BACK, which waits for the picture as „Odobri" does (PDL,
                                      11.10.2026: „Dok se slika učitava, oba dugmeta su neaktivna; kad se učita, oba
                                      rade."), and is let through for a picture that never arrives („Slika koja se nije
                                      učitala sme da se odbije"). The focus comes back to it with the box put away. */}
                                  {!boxOpen && handsBack(queue, one) && canSendBack(queue, one) && (
                                    <ActionButton
                                      symbol={SYMBOL.back}
                                      word={t('review.sendBack')}
                                      tipped={t('review.keyed', { word: t('review.sendBack'), key: KEY.refuse })}
                                      data-key={KEY.refuse.toLowerCase()}
                                      aria-keyshortcuts={KEY.refuse}
                                      className="button button--secondary"
                                      aria-disabled={mayRefuse(picture) ? undefined : true}
                                      autoFocus={one.id === closed}
                                      onClick={() => {
                                        if (mayRefuse(picture)) {
                                          if (isCorrecting) {
                                            putTheCorrectionAway(one)
                                          }

                                          setUnfolded({ card: one.id, by: 'moderator' })
                                          setOpen(one.id)
                                        }
                                      }}
                                    />
                                  )}

                                  {/* THE CORRECTION OF A TEAM, closed until it is asked for (owner, 28.11.2026, O4:
                                      „predlog tima je zatvoren red"; approved draft 07c: the fields „tek na
                                      „Ispravi”"). Pressed again it is put away as „Odustani" puts it. A logo makes no
                                      team (V112) and has nothing to correct. */}
                                  {!boxOpen && asTeam !== null && (
                                    <ActionButton
                                      ref={correctorFor(one.id)}
                                      symbol={SYMBOL.pencil}
                                      word={t('review.amend')}
                                      tipped={t('review.keyed', { word: t('review.amend'), key: KEY.amend })}
                                      data-key={KEY.amend.toLowerCase()}
                                      aria-keyshortcuts={KEY.amend}
                                      className="button button--secondary"
                                      aria-expanded={isCorrecting}
                                      aria-controls={`${one.id}-fields`}
                                      onClick={() => {
                                        if (isCorrecting) {
                                          putTheCorrectionAway(one)
                                        } else {
                                          setUnfolded({ card: one.id, by: 'moderator' })
                                          openTheCorrection(one)
                                        }
                                      }}
                                    />
                                  )}

                                  {/* THE ARROW OF A TELEPHONE, which opens the card (owner, 06.08.2026: „Na mobilnom
                                      je stavka reda harmonika"); not drawn from 51.25em up, where every card is open.
                                      NOT ON A CARD OF A PICTURE OR OF A COMMENT, which never fold (`foldsAway`). */}
                                  {folds && (
                                    <ActionButton
                                      symbol={shown === one.id ? SYMBOL.up : SYMBOL.down}
                                      word={t(shown === one.id ? 'verification.foldCard' : 'verification.openCard')}
                                      className="pending__toggle"
                                      aria-expanded={shown === one.id}
                                      aria-controls={`${one.id}-card`}
                                      /* Named after the card it opens. */
                                      name={t(
                                        shown === one.id
                                          ? 'verification.foldCardNamed'
                                          : 'verification.openCardNamed',
                                        { name: one.subject },
                                      )}
                                      onClick={() => {
                                        setUnfolded(shown === one.id ? null : { card: one.id, by: 'moderator' })
                                      }}
                                    />
                                  )}
                                </div>
                              </div>

                              {/* THE LINE UNDER THE NAME (plan of administration 8.7, approved with the drafts on
                                  28.11.2026): the name is said once, so a racing profile says what it is, the
                                  number and the day („Tekst biografije · 000010 · 26. 7. 2026."), a comment
                                  who wrote it under the event, and a team who sent it, the day and what it says
                                  about itself, on one line that the dots cut. */}
                              <p
                                className={
                                  queue.id === 'teams' ? 'pending__meta pending__meta--one' : 'pending__meta'
                                }
                              >
                                {inOneLine(
                                  queue.id === 'profiles'
                                    ? [t(`verification.body.${one.kind}`), one.memberNumber, formatShortDate(one.date, locale)]
                                    : queue.id === 'comments'
                                      ? [senderOf(one), one.memberNumber, formatShortDate(one.date, locale)]
                                      : [
                                          `${senderOf(one)} ${one.memberNumber}`.trim(),
                                          formatShortDate(one.date, locale),
                                          /* Which of the decisions this is, where it is not a new team (owner,
                                             04.09.2026: „uz oznaku šta je šta"), by the name the team carries
                                             now; the logo by the team it is for (V112). */
                                          isTeamLogo(one)
                                            ? t('verification.teamLogo')
                                            : isChange(one)
                                              ? about === undefined
                                                ? t('verification.teamChange')
                                                : t('verification.teamChangeOf', { name: about.name })
                                              : '',
                                          asTeam === null ? '' : asTeam.bio,
                                        ],
                                )}
                              </p>

                              {/* WHY APPROVING CANNOT ACT, in the head, so it is read with the card folded as well
                                  as open: the picture that could not be loaded, in the sentence it had (owner, P5,
                                  „Kartice verifikacije, pitanja P1 do P5"), the correction that is open (approved
                                  draft 07c), the team that cannot be made (`Refused`, a live region that stands
                                  with nothing in it), and the card with nobody to hand it back to. */}
                              {(warningOf?.(one) ?? null) !== null && <p className="pending__skip">{warningOf?.(one)}</p>}
                              {picture === 'failed' && (
                                <p className="pending__skip" id={`${one.id}-picture-unavailable`}>
                                  {t('verification.pictureUnavailable')}
                                </p>
                              )}
                              {isCorrecting && <p className="pending__skip">{t('verification.correcting')}</p>}
                              {queue.id === 'teams' && <Refused why={why} id={`${one.id}-blocked`} />}
                              {handsBack(queue, one) && !canSendBack(queue, one) && (
                                <p className="pending__blocked">{t('verification.noRecipient')}</p>
                              )}
                            </div>
                          </div>

                          <div
                            id={`${one.id}-card`}
                            className={opened ? 'pending__card pending__card--open' : 'pending__card'}
                          >
                            {/* What the member thought of the event, in one line (plan 8.7). Only here. */}
                            {queue.id === 'comments' && <RatingGiven rating={one.rating} />}

                            {/* THE TEXT BEING JUDGED, its first four lines and „Prikaži ceo tekst" where there is
                                more (owner, 28.11.2026, O4). Read, not edited (PDL P22, 06.08.2026). A card of a
                                picture carries no text. */}
                            {queue.id !== 'teams' && one.body !== '' && (
                              wholeText ? (
                                <p className="pending__body">{one.body}</p>
                              ) : (
                                <CutText id={`${one.id}-text`} text={one.body} />
                              )
                            )}

                            {/* What the team says about itself, under the name on a telephone, where the line
                                above cuts it (approved draft 07c); from 51.25em it is that line's. */}
                            {asTeam !== null && asTeam.bio !== '' && !isCorrecting && (
                              <p className="pending__about">{asTeam.bio}</p>
                            )}

                            {isCorrecting && (
                              <div className="pending__correction" id={`${one.id}-fields`}>
                                <TeamFields item={one} />
                                <div className="member__links">
                                  {/* THE ONE APPROVAL WHILE THE CORRECTION IS OPEN (approved draft 07c): the head's
                                      „Odobri" is not drawn, so no door approves the card without what is written
                                      here. Held back for the reasons the head's is. */}
                                  <button
                                    type="button"
                                    className="button button--primary"
                                    aria-disabled={approvalHeld}
                                    aria-describedby={approvalSaidBy}
                                    onClick={() => {
                                      approveOne(one)
                                    }}
                                  >
                                    {t('review.amendSave')}
                                  </button>
                                  <button
                                    type="button"
                                    className="button button--secondary"
                                    onClick={() => {
                                      putTheCorrectionAway(one)
                                      correctors.current.get(one.id)?.focus()
                                    }}
                                  >
                                    {t('review.amendCancel')}
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* THE PICTURE, where this row still holds one: the circle the member chose, which the
                                moderator moves as she does (owner, 24.11.2026; P2, „Kartice verifikacije, pitanja
                                P1 do P5": the control stays as it is). `WaitingPicture`'s own doc says the rest. */}
                            <WaitingPicture
                              mayDrag={() => stillQuiet(one.id) === false}
                              item={one}
                              moved={circles.get(circleKeyOf(one)) ?? null}
                              served={circleKeyOf(one)}
                              onMove={(crop) => moveTheCircle(one, crop)}
                              broken={picture === 'failed'}
                              onOutcome={(outcome, photoId) =>
                                settlePicture(pictureKey(one.id, photoId), outcome)
                              }
                            />

                            {/* WHAT THE ROUTE SAID WHEN IT WOULD NOT TAKE THE DECISION, on the card it is about
                                (owner, 02.10.2026: the box closes with the answer, the reason stands). */}
                            {sentence !== undefined && (
                              <div ref={sentenceFor(one.id)}>
                                <WhatTheServerSaid key={sentence.swallowed?.silence} answer={sentence.answer} swallowed={sentence.swallowed} />
                              </div>
                            )}

                            {boxOpen && (
                              <SendBack
                                /* Same box, same words, on every queue that hands work back; a note nobody
                                   has to write where a comment is deleted (owner, 06.08.2026). */
                                placeholderKey={
                                  outcomeFor(queue, one) === 'delete'
                                    ? 'verification.deleteNotePlaceholder'
                                    : outcomeFor(queue, one) === 'instruct'
                                      ? 'review.instructionPlaceholder'
                                      : 'review.reasonPlaceholder'
                                }
                                optional={outcomeFor(queue, one) === 'delete'}
                                aboutKey={
                                  outcomeFor(queue, one) === 'delete'
                                    ? 'verification.deleteBox'
                                    : 'review.sendBackNamed'
                                }
                                subject={queue.id === 'comments' ? nameOf(one) : one.subject}
                                labelKey={
                                  outcomeFor(queue, one) === 'delete'
                                    ? 'verification.deleteNote'
                                    : 'review.reason'
                                }
                                confirmKey={
                                  outcomeFor(queue, one) === 'delete'
                                    ? 'verification.confirmDelete'
                                    : 'review.confirmSendBack'
                                }
                                onConfirm={(reason) => {
                                  if (!swallowed(one)) {
                                    void handBackGuarded(one, reason)
                                  }
                                }}
                                working={handingBack.has(one.id)}
                                /* AND THE THIRD DOOR TO THE REFUSAL waits for the picture as the two buttons
                                   do (PDL, 11.10.2026; derived for this one). */
                                held={!mayRefuse(picture)}
                                onCancel={() => {
                                  setOpen(null)
                                  setClosed(one.id)
                                }}
                              />
                            )}
                          </div>
                        </li>
                      )
                    })}
                  </ul>

                  {/* THE KEYS, SAID UNDER THE LIST where there is a keyboard to press them (O11, approved draft
                      07), only those this queue has: no V on the comments, whose other decision is deleting, I on
                      the teams alone, S where the cards carry pictures. */}
                  <p className="review-keys">
                    <kbd>{KEY.up}</kbd>
                    <kbd>{KEY.down}</kbd> {t('verification.keys.lineCard')}
                    {' · '}
                    <kbd>{KEY.approve}</kbd> {t('review.keys.lineApprove')}
                    {queue.id !== 'comments' && (
                      <>
                        {' · '}
                        <kbd>{KEY.refuse}</kbd> {t('review.keys.lineRefuse')}
                      </>
                    )}
                    {queue.id === 'teams' && (
                      <>
                        {' · '}
                        <kbd>{KEY.amend}</kbd> {t('review.keys.lineAmend')}
                      </>
                    )}
                    {queue.id === 'profiles' && (
                      <>
                        {' · '}
                        <kbd>{KEY.picture}</kbd> {t('verification.keys.linePicture')}
                      </>
                    )}
                    {' · '}
                    <kbd>{KEY.enter}</kbd> {t('review.keys.lineOpen')}
                    {' · '}
                    <button
                      type="button"
                      className="review-keys__all"
                      onClick={() => {
                        setKeysShown(true)
                      }}
                    >
                      <kbd>{KEY.list}</kbd> {t('review.keys.lineAll')}
                    </button>
                  </p>
                </>
              )}

              {keysShown && (
                <Prompt
                  title={t('review.keys.title')}
                  choices={[]}
                  decline={t('review.keys.close')}
                  onDecline={() => {
                    setKeysShown(false)
                  }}
                >
                  <dl className="review-keys__list">
                    <dt>
                      <kbd>{KEY.up}</kbd> <kbd>{KEY.down}</kbd> {t('review.keys.or')} <kbd>{KEY.upToo}</kbd>{' '}
                      <kbd>{KEY.downToo}</kbd>
                    </dt>
                    <dd>{t('verification.keys.cards')}</dd>
                    <dt>
                      <kbd>{KEY.enter}</kbd>
                    </dt>
                    <dd>{t('verification.keys.open')}</dd>
                    <dt>
                      <kbd>{KEY.approve}</kbd>
                    </dt>
                    <dd>{t('verification.keys.approve')}</dd>
                    {queue.id !== 'comments' && (
                      <>
                        <dt>
                          <kbd>{KEY.refuse}</kbd>
                        </dt>
                        <dd>{t('review.keys.refuse')}</dd>
                      </>
                    )}
                    {queue.id === 'teams' && (
                      <>
                        <dt>
                          <kbd>{KEY.amend}</kbd>
                        </dt>
                        <dd>{t('verification.keys.amend')}</dd>
                      </>
                    )}
                    {queue.id === 'profiles' && (
                      <>
                        <dt>
                          <kbd>{KEY.picture}</kbd>
                        </dt>
                        <dd>{t('verification.keys.picture')}</dd>
                      </>
                    )}
                    <dt>
                      <kbd>{KEY.list}</kbd>
                    </dt>
                    <dd>{t('review.keys.list')}</dd>
                  </dl>
                  <p className="review-keys__note">{t('review.keys.note')}</p>
                </Prompt>
              )}
            </>
          )
        }}
      </Resource>
    </div>
  )
}
