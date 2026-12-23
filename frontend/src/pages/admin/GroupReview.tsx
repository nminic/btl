import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { AddressesAsLinks } from '../../components/AddressesAsLinks'
import { Prompt } from '../../components/Prompt'
import { Stars } from '../../components/Stars'
import { clearResourceCache } from '../../data/client'
import { outsideHost, outsideLink } from '../../data/outsideLink'
import { raceKind } from '../../data/raceKind'
import { RATING_MARKS, type Result } from '../../data/types'
import { formatDistance, formatNumber, formatNumericDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { useSession } from '../../session/useSession'
import type { Answer } from '../account/askTheServer'
import { overall, rated } from '../event/overall'
import { cardPictureOf, mayApprove, pictureKey, type Outcome as PictureOutcome, type Outcomes } from './cardPicture'
import { EVENT_TASKS, figureOf, seasonSentenceOf } from './eventWork'
import {
  ALREADY_DECIDED,
  approvalOf,
  approvedOf,
  countedWords,
  layOut,
  prepared,
  readyIn,
  saysItIsStale,
  sendAll,
  standing,
  whatBecameOf,
  type GroupTask,
  type Mark,
  type NonEmpty,
  type Outcome,
  type Reviewed,
  type Scope,
  type Sent,
} from './groupReviewRules'
import { SECOND_PRESS_WITHIN } from './lettersHand'
import { dropTheStaleList, dropWhatADecisionMoves, KEY } from './runDecision'
import { ProofPicture } from './RunPanels'
import { photoPath, type Answered } from './verificationWrites'
import { WhatTheServerSaid } from './WhatTheServerSaid'
import '../../styles/outsideLink.css'
import './GroupReview.css'

/*
 * THE WINDOW OF THE GROUP REVIEW (the plan `grupni-pregled-plan-v1.html`, accepted whole on 21.12.2026; the rules it
 * carries are quoted in `groupReviewRules.ts`). One window, whose body changes: the groups of whole items, kind by kind; the
 * confirmation; the sending; and what became of each item. `GroupReviewWindow` is the window of every screen, handed what is
 * the screen's own (`ScreenOfAReview`); `GroupReview` below it is „Događaji”, `GroupReviewOfTeams.tsx` is „Timovi” and
 * `GroupReviewOfCompetitors.tsx` is „Takmičari”.
 *
 * <p><b>On a telephone the list of the groups is one line</b> (owner, 22.12.2026: „Spisak grupa na telefonu je jedan red”, npr.
 * „Grupa 3 od 31: Logoi”, in every group review), so the buttons stand where they stand with one group; on a computer the whole
 * list stays.
 *
 * <p><b>Nothing here publishes but „Odobri sve pregledane (N)”</b> (the plan, §4: „jedino dugme u celom toku koje
 * objavljuje”). „Preskoči”, „Vrati”, „Nazad”, a scroll, a change of the window's size and the move from group to group
 * write nothing anywhere; „Pregledane (N), dalje” changes only what this window holds. What is made ready lives in this
 * window and nowhere else (the plan, §6: „pripremljen izbor se gubi”).
 */

/** The step the window stands on. */
type Step = { at: 'groups' } | { at: 'confirm' } | { at: 'outcome' }

/** What a screen draws the facts of its item with: whether its picture has failed, and where the picture reports. */
export type OfItsPicture = {
  broken: boolean
  onPicture: (id: string, photoId: number, outcome: PictureOutcome) => void
}

/** WHAT IS A SCREEN'S OWN IN THE WINDOW: its words, the order of its kinds, how an item is drawn, sent and forgotten. */
export type ScreenOfAReview<T extends Reviewed> = {
  /** The title of the screen, after „Grupni pregled:”. */
  title: string
  /** „Zatvori”, the screen's own word of it. */
  close: string
  /** Every kind of the screen's work list, in the order of its filter. */
  kinds: readonly string[]
  /** A kind as the filter of the screen calls it. */
  kindName: (kind: string) => string
  /** What an item is about, in its name: the race, the event, the team. */
  subjectOf: (task: Reviewed) => string
  /** Who an item is of, where the head counts the people beside the items („5 stavki, 4 takmičara”), since one of them may have
      more than one; left out where it counts the items alone. */
  whose?: (task: Reviewed) => string
  /** Why an item whose picture failed, or had not arrived, was not made ready, and what is said of one that was ready and failed
      before it was sent, where the screen calls it by another word than „slika” („fotografija” on „Takmičari”). */
  pictureWhy?: { failed: string; late: string; unsent: string }
  /** What is true of every item of a kind, said once over the group and not in each item. */
  noteOf?: (kind: string) => string | null
  /** Who sent an item and when. */
  sentBy: (task: T) => string
  /** The facts of an item, whole. */
  facts: (task: T, picture: OfItsPicture) => ReactNode
  /** The approval an item sends, which is the one its own window sends. */
  approval: (task: T) => Answered
  /** The caches a sending moves, dropped once, after its last answer. */
  forget: (sent: Sent<T>) => void
}

/**
 * THE HALF SECOND OF A NEW GROUP (owner, 22.12.2026, PDL „grupni pregled, Događaji”, (e): „Pravilo pola sekunde važi i za
 * „Pregledane (N), dalje”: drugi pritisak u prvih pola sekunde posle pojave nove grupe se ne računa.”, (g): „Pola sekunde
 * na „Pregledane (N), dalje” važi za svaki drugi pritisak, tastaturom, mišem ili prstom”, and (i): „Pola sekunde na
 * „Pregledane (N), dalje” kreće samo od grupe koju je doneo pritisak korisnika; kad se grupe preslože same (član povuče
 * komentar, stavka nestane), pritisak se računa odmah.”).
 *
 * <p>So the half second is started by the press that brings a group (`bring`), and by nothing else: the press that opens
 * the window, „Pregledane (N), dalje” or „Dalje”, and „Nazad” from a group and from the confirmation. A new measuring that
 * lays the groups out again, and „Preskoči” or „Vrati”, neither start it nor start it again. It is counted as in
 * `useTheLettersOfAQueue` (PR 957), from the second frame after the group was put on the page, never from the press, and
 * the group is shut until then. A double click is refused by the sheet itself.
 */
function useTheHalfSecondOfAGroup() {
  /* How many presses have brought a group since the one that opened the window. */
  const [brought, setBrought] = useState(0)
  const gate = useRef({ shut: true, shownAt: 0, first: 0, second: 0 })

  useEffect(() => {
    const own = gate.current

    own.shut = true
    own.first = requestAnimationFrame(() => {
      own.second = requestAnimationFrame(() => {
        own.shut = false
        own.shownAt = performance.now()
      })
    })

    return () => {
      cancelAnimationFrame(own.first)
      cancelAnimationFrame(own.second)
    }
  }, [brought])

  return {
    /** Whether this press of „Pregledane (N), dalje” comes inside the half second, and is not counted. */
    quick(): boolean {
      const own = gate.current

      return own.shut || performance.now() - own.shownAt < SECOND_PRESS_WITHIN
    },
    /** A press of the user brings a group on the screen. */
    bring(): void {
      setBrought((was) => was + 1)
    },
  }
}

/** Whether the picture at this address loads now, asked of a picture of its own, since the step that asks draws none. */
function pictureLoads(address: string): Promise<boolean> {
  return new Promise((done) => {
    const picture = new Image()

    picture.onload = () => done(true)
    picture.onerror = () => done(false)
    picture.src = address
  })
}

export function GroupReviewWindow<T extends Reviewed>({
  scope,
  arrived,
  screen,
  onClose,
}: {
  /** What this review holds, frozen at its opening; it is opened only where one item at least may go into a group. What may
      not go in comes with the words that say why. */
  scope: { fit: NonEmpty<T>; barred: readonly { task: Reviewed; why: string }[] }
  /** How many tasks of the same kinds and search came into the work list while the window stood. */
  arrived: number
  screen: ScreenOfAReview<T>
  onClose: () => void
}) {
  const { t } = useI18n()
  const { settle } = useSession()
  const { fit, barred } = scope
  const [marks, setMarks] = useState<ReadonlyMap<string, Mark>>(new Map())
  const [step, setStep] = useState<Step>({ at: 'groups' })
  /* The first item of the group on the screen, which a new measuring keeps on the screen (the plan, „Promena veličine
     prozora: grupe se slažu iznova, ali pripremljene i preskočene ostaju vezane za stavku”). */
  const [anchor, setAnchor] = useState<string | null>(null)
  const [heights, setHeights] = useState<ReadonlyMap<string, number | undefined>>(new Map())
  const [room, setRoom] = useState(0)
  /* What became of every picture of a proof, by the picture, as its own element said (`cardPicture.ts`); a ref beside it
     for the sending, which asks it at each turn. */
  const [proofs, setProofs] = useState<Outcomes>(new Map())
  const proofsNow = useRef<Outcomes>(proofs)
  const [asking, setAsking] = useState(false)
  const [sendingAt, setSendingAt] = useState<number | null>(null)
  const [sendingOf, setSendingOf] = useState(0)
  const outstanding = useRef(false)
  const [outcomes, setOutcomes] = useState<ReadonlyMap<string, Outcome>>(new Map())
  const [broke, setBroke] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  /* Every item as it is drawn, by its key, which is what is measured. */
  const itemsDrawn = useRef(new Map<string, HTMLLIElement | null>())

  /** The words an item is named by, to a screen reader and in the lists of the confirmation and the outcome. */
  const nameOf = (task: Reviewed): string =>
    t('groupReview.itemName', { kind: t(`groupReview.kindOne.${task.kind}`), who: task.item.who, subject: screen.subjectOf(task) })

  const reportTheProof = useCallback((id: string, photoId: number, outcome: PictureOutcome) => {
    /* The ref first and at once, since the sending asks it in the same turn it reports to it. */
    proofsNow.current = new Map(proofsNow.current).set(pictureKey(id, photoId), outcome)
    setProofs(proofsNow.current)
  }, [])

  /* THE GROUPS, kind by kind, by the measured height of each item and the room the window gives (the plan, §2). An item
     not measured yet counts as nothing, so the first drawing holds a kind in one group and the measuring that follows
     splits it. */
  const groups = layOut(fit, (id) => heights.get(id) ?? 0, room)
  const { at, group, before, after } = standing(groups, anchor)
  /** The items that may be made ready now: their picture, where they have one, has arrived (`mayApprove`). */
  const seenNow = new Set(fit.filter((task) => mayApprove(cardPictureOf(task.item, proofs))).map((task) => task.item.id))
  const seen = (id: string): boolean => seenNow.has(id)
  const theHalfSecond = useTheHalfSecondOfAGroup()
  const ready = fit.filter((task) => marks.get(task.item.id) === 'prepared')
  const skipped = fit.filter((task) => marks.get(task.item.id) === 'skipped')
  const unprepared = fit.filter((task) => !['prepared', 'skipped'].includes(marks.get(task.item.id) ?? ''))

  /* THE MEASURING (the plan, §2: „izmereno posle učitavanja slova, prevoda i slika”): the room the window gives a group,
     and the height of every item at the window's width, read off the page after each drawing and again whenever a size
     changes (a picture arriving, the fonts, the window). Written only where it moved, so a drawing it causes ends it. */
  const measure = useCallback(() => {
    const box = scroller.current

    if (box === null) {
      return
    }

    const nextRoom = box.clientHeight
    const measured = new Map([...itemsDrawn.current].map(([id, one]) => [id, one?.getBoundingClientRect().height]))

    setRoom((was) => (was === nextRoom ? was : nextRoom))
    setHeights((was) =>
      was.size === measured.size && [...measured].every(([id, height]) => was.get(id) === height) ? was : measured,
    )
  }, [])

  useLayoutEffect(() => {
    measure()
  })

  useEffect(() => {
    if (step.at !== 'groups') {
      return
    }

    const watching = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)

    for (const one of [scroller.current, ...itemsDrawn.current.values()].filter((box) => box !== null)) {
      watching?.observe(one)
    }

    window.addEventListener('resize', measure)
    void document.fonts?.ready.then(measure)

    return () => {
      watching?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [measure, step.at])

  /* A NEW GROUP STANDS AT ITS OWN TOP, AND ITS TOP IS ON THE SCREEN (PR 963, the review's V1: „skrol prethodne stavke ostaje
     na sledećoj grupi”). The box of the groups is the same element for every group, so the scroll of a long item read to its
     end stayed where it was under the next group, whose name, number and race then stood above the box; and the window's own
     scroll stays where the press left it. Both are put at the start of the group when it changes, the window's only where the
     words naming the member of its first item are not on the screen, so a group that stands in view is not moved. */
  const groupStart = group.ids[0]

  useLayoutEffect(() => {
    const box = scroller.current

    if (step.at !== 'groups' || box === null) {
      return
    }

    box.scrollTop = 0

    const head = box.querySelector('.group-review__item:not(.group-review__item--away) .group-review__who')?.getBoundingClientRect()

    if (head !== undefined && (head.top < 0 || head.bottom > window.innerHeight)) {
      box.scrollIntoView?.({ block: 'start' })
    }
  }, [step.at, groupStart])

  /* THE FOCUS STAYS IN THE WINDOW (review of PR 963, S1; WCAG 2.2 AA, 2.4.3). The button that was pressed leaves with
     its step („Pregledane” over the last group, „Odobri sve pregledane”, „Nazad” onto the first group, „Pokušaj ponovo”
     with nothing left, Escape or a choice that takes the window to the question of closing and back), the focus fell on the
     body, and there Escape and Tab reach nothing of the sheet. It goes where the sheet puts it when it opens, on the title:
     this window is the one sheet open while its steps move. Asked after every drawing of the window and not after a list of
     the things that redraw it, which the question of closing was missing from (review of PR 979, S2). */
  useLayoutEffect(() => {
    if (document.activeElement === document.body) {
      for (const title of document.querySelectorAll<HTMLElement>('[role="dialog"] [data-prompt-first]')) {
        title.focus({ preventScroll: true })
      }
    }
  })

  /** „Pregledane (N), dalje”: the group made ready, and the next group, or the confirmation after the last. */
  function onward() {
    if (theHalfSecond.quick()) {
      return
    }

    theHalfSecond.bring()
    setMarks(prepared(group.ids, marks, seen))

    if (after === null) {
      setStep({ at: 'confirm' })
    } else {
      setAnchor(after.ids[0])
    }
  }

  /** „Nazad” from a group: the one before it. */
  function stepBack(id: string) {
    theHalfSecond.bring()
    setAnchor(id)
  }

  function toggle(id: string) {
    const next = new Map(marks)

    if (next.get(id) === 'skipped') {
      next.set(id, 'restored')
    } else {
      next.set(id, 'skipped')
    }

    setMarks(next)
  }

  /**
   * „ODOBRI SVE PREGLEDANE (N)”, or „POKUŠAJ PONOVO (N)” over what was not sent: one by one, through the route each
   * window sends by (`sendAll`), guarded against a second press while it runs. An approval is written into the session
   * as the answer says it was taken, so every count of the portal moves at once (`settle`); the caches it moves are
   * dropped once, after the last answer, by the screen the review was opened from (`forget`).
   */
  async function send(items: readonly T[]) {
    if (outstanding.current) {
      return
    }

    outstanding.current = true
    setSendingOf(items.length)
    setSendingAt(0)

    try {
      /* „Pokušaj ponovo” asks a picture that failed once more (owner, 22.12.2026, (b): „ponovni pokušaj je preskače dok
         slika i dalje ne radi”). No step after the groups draws it, so what was reported stood for ever and the retry
         could never succeed (review of PR 967, N2). The first sending asks nothing: there such an item is not sent. */
      for (const task of items) {
        const { id, photoId } = task.item

        if (
          outcomes.has(id) &&
          photoId !== null &&
          cardPictureOf(task.item, proofsNow.current) === 'failed' &&
          (await pictureLoads(photoPath(id, photoId)))
        ) {
          reportTheProof(id, photoId, 'loaded')
        }
      }

      const sent = await sendAll(items, {
        approval: screen.approval,
        failed: (task) => cardPictureOf(task.item, proofsNow.current) === 'failed',
        onProgress: setSendingAt,
        onAnswer: (task, outcome) => {
          if (outcome.got === 'approved') {
            settle(task.item.id, { status: 'approved', note: '', basis: '', memberNumber: '' })
          }
        },
      })

      screen.forget(whatBecameOf(items, sent.outcomes))
      setOutcomes((were) => new Map([...were, ...sent.outcomes]))
      setBroke(sent.broke)
      setStep({ at: 'outcome' })
    } finally {
      outstanding.current = false
      setSendingAt(null)
    }
  }

  /** „Zatvori”, Esc: at once where nothing made ready would be lost, and asked first where it would (the plan, §6). */
  function close() {
    if (step.at !== 'outcome' && ready.length > 0) {
      setAsking(true)

      return
    }

    onClose()
  }

  /** S opens the picture of the item the focus stands in (question 7); no other letter does anything here. */
  function onKey(pressed: KeyboardEvent<HTMLDivElement>) {
    const picture = document.activeElement
      ?.closest('[data-group-item]')
      ?.querySelector<HTMLElement>(`[data-key="${KEY.picture.toLowerCase()}"]`)
    const plain = !pressed.repeat && !pressed.altKey && !pressed.ctrlKey && !pressed.metaKey

    if (plain && pressed.key.toLowerCase() === KEY.picture.toLowerCase() && picture != null) {
      pressed.preventDefault()
      picture.click()
    }
  }

  const title = t('groupReview.title', { screen: screen.title })

  if (asking) {
    return (
      <Prompt
        title={t('groupReview.closeAsk')}
        choices={[{ label: t('groupReview.closeAnyway'), onChoose: onClose }]}
        decline={t('groupReview.keepGoing')}
        onDecline={() => setAsking(false)}
      >
        <p>{t('groupReview.closeAskSaid', { count: ready.length })}</p>
      </Prompt>
    )
  }

  /* The kinds of the review in the order of the work list's own choices, whichever of them the barred alone bring. */
  const held = [...fit, ...barred.map((one) => one.task)]
  const present = new Set(held.map((task) => task.kind))
  const kindsInScope = screen.kinds.filter((kind) => present.has(kind))
  const kindsSaid = kindsInScope.map(screen.kindName).join(', ')
  const pictureWhy = screen.pictureWhy ?? {
    failed: t('groupReview.barredWhy.pictureFailed'),
    late: t('groupReview.barredWhy.pictureLate'),
    unsent: t('verification.pictureUnavailable'),
  }
  /** The lines of „Ne može u grupu”: what was barred at the opening, and what could not be made ready since. */
  const cannot: { key: string; line: string }[] = [
    ...barred.map(({ task, why }) => ({
      key: task.item.id,
      line: t('groupReview.barredLine', { name: nameOf(task), why }),
    })),
    ...(step.at === 'groups'
      ? []
      : unprepared.map((task) => ({
          key: task.item.id,
          line: t('groupReview.barredLine', {
            name: nameOf(task),
            /* An item brought back and passed by, with no press over it since, waited for no picture (963, round 4, N3). */
            why:
              cardPictureOf(task.item, proofs) === 'failed'
                ? pictureWhy.failed
                : marks.get(task.item.id) === 'restored'
                  ? t('groupReview.barredWhy.returned')
                  : pictureWhy.late,
          }),
        }))),
  ]

  const head = (
    <div className="group-review__head">
      <p className="group-review__scope">
        {screen.whose === undefined
          ? t('groupReview.scope', { count: held.length, kinds: kindsSaid })
          : t('groupReview.scopeOfPeople', {
              items: t('groupReview.items', { count: held.length }),
              people: t('groupReview.people', { count: new Set(held.map(screen.whose)).size }),
              kinds: kindsSaid,
            })}
      </p>
      {/* Not a paragraph: a list stands in it (review of PR 967, N6). */}
      <div className="group-review__counts">
        {cannot.length > 0 && (
          <details className="group-review__cannot">
            <summary>{t('groupReview.cannot', { count: cannot.length })}</summary>
            <ul>
              {cannot.map((one) => (
                <li key={one.key}>{one.line}</li>
              ))}
            </ul>
          </details>
        )}
        <span>{t('groupReview.ready', { count: ready.length })}</span>
      </div>
      {/* THE ONE LINE OF A TELEPHONE in place of the list (the sheet decides which of the two stands). Among the groups it is
          not read aloud, since the status below says the group already; on the other steps nothing else says where one is. */}
      <p className="group-review__where" aria-hidden={step.at === 'groups' ? true : undefined}>
        {step.at === 'groups'
          ? t('groupReview.where', { at: at + 1, of: groups.length, kind: screen.kindName(group.kind) })
          : t(step.at === 'confirm' ? 'groupReview.confirm' : 'groupReview.outcome')}
      </p>
      <ol className="group-review__steps" aria-label={t('groupReview.steps')}>
        {groups.map((one, place) => (
          <li key={`${one.kind}-${String(one.nth)}`} aria-current={step.at === 'groups' && place === at ? 'step' : undefined}>
            {one.of > 1
              ? t('groupReview.stepOf', { kind: screen.kindName(one.kind), at: one.nth, of: one.of })
              : screen.kindName(one.kind)}
          </li>
        ))}
        <li aria-current={step.at === 'confirm' ? 'step' : undefined}>{t('groupReview.confirm')}</li>
        {step.at === 'outcome' && <li aria-current="step">{t('groupReview.outcome')}</li>}
      </ol>
    </div>
  )

  let body: ReactNode

  if (step.at === 'groups') {
    const count = readyIn(group.ids, marks, seen)
    const note = screen.noteOf?.(group.kind) ?? null
    const allSkipped = group.ids.every((id) => marks.get(id) === 'skipped')

    body = (
      <>
        <p className="visually-hidden" role="status">
          {t('groupReview.groupSaid', {
            at: at + 1,
            of: groups.length,
            kind: screen.kindName(group.kind),
            count: group.ids.length,
          })}
        </p>
        {note !== null && <p className="group-review__note">{note}</p>}
        <div className="group-review__group" ref={scroller}>
          <ul className="group-review__stack">
            {fit.map((task) => {
              const here = group.ids.includes(task.item.id)

              return (
                <li
                  key={task.item.id}
                  ref={(drawn) => {
                    itemsDrawn.current.set(task.item.id, drawn)

                    return () => {
                      itemsDrawn.current.delete(task.item.id)
                    }
                  }}
                  data-group-item={task.item.id}
                  className={here ? 'group-review__item' : 'group-review__item group-review__item--away'}
                  aria-hidden={here ? undefined : true}
                  inert={!here}
                >
                  <GroupItem
                    name={nameOf(task)}
                    who={`${screen.sentBy(task)} · ${t(`groupReview.kindOne.${task.kind}`)}`}
                    mark={marks.get(task.item.id)}
                    onToggle={() => toggle(task.item.id)}
                  >
                    {screen.facts(task, { broken: cardPictureOf(task.item, proofs) === 'failed', onPicture: reportTheProof })}
                  </GroupItem>
                </li>
              )
            })}
          </ul>
        </div>
        <div className="group-review__answers">
          {before !== null && (
            <button type="button" className="button button--secondary" onClick={() => stepBack(before.ids[0])}>
              {t('groupReview.back')}
            </button>
          )}
          <p className="group-review__hint">{t('groupReview.onlyStep')}</p>
          <button type="button" className="button button--primary" onClick={onward}>
            {allSkipped ? t('groupReview.onward') : t('groupReview.next', { count })}
          </button>
        </div>
      </>
    )
  } else if (step.at === 'confirm') {
    const sending = sendingAt !== null

    body = (
      <>
        <p className="group-review__lead">{t('groupReview.reviewed', { count: fit.length })}</p>
        <p className="group-review__counts">
          <span>{t('groupReview.ready', { count: ready.length })}</span>
          <span>{t('groupReview.skipped', { count: skipped.length })}</span>
          <span>{t('groupReview.cannot', { count: cannot.length })}</span>
        </p>
        <dl className="event-work__facts group-review__lists">
          {kindsInScope.map((kind) => {
            const mine = ready.filter((task) => task.kind === kind)

            return mine.length === 0 ? null : (
              <ListOf key={kind} label={t('groupReview.listOf', { kind: screen.kindName(kind), count: mine.length })}>
                {mine.map(nameOf).join('; ')}
              </ListOf>
            )
          })}
          {skipped.length > 0 && (
            <ListOf label={t('groupReview.skipped', { count: skipped.length })}>
              {`${skipped.map(nameOf).join('; ')}. ${t('groupReview.staysNote')}`}
            </ListOf>
          )}
          {cannot.length > 0 && (
            <ListOf label={t('groupReview.cannot', { count: cannot.length })}>
              {cannot.map((one) => one.line).join(' ')}
            </ListOf>
          )}
        </dl>
        {arrived > 0 && <p className="group-review__arrived">{t('groupReview.arrived', { count: arrived })}</p>}
        <div className="group-review__answers">
          <button
            type="button"
            className="button button--secondary"
            aria-disabled={sending ? true : undefined}
            onClick={() => {
              if (!outstanding.current) {
                theHalfSecond.bring()
                setStep({ at: 'groups' })
              }
            }}
          >
            {t('groupReview.back')}
          </button>
          <p className="group-review__hint">{t('groupReview.onlyPublishing')}</p>
          <button
            type="button"
            className="button button--primary"
            aria-disabled={sending || ready.length === 0 ? true : undefined}
            onClick={() => {
              if (ready.length > 0) {
                void send(ready)
              }
            }}
          >
            {t('groupReview.approveAll', { count: ready.length })}
          </button>
        </div>
      </>
    )
  } else {
    /* Every item sent, or not sent, with what became of it; a skipped item was never among them. */
    const sent = whatBecameOf(fit, outcomes)
    const notSent = sent.filter((one) => one.outcome.got === 'notSent').map((one) => one.task)
    const kinds = (['approved', 'decided', 'changed', 'gone', 'refused', 'notSent'] as const).flatMap((got) => {
      const count = sent.filter((one) => one.outcome.got === got).length

      return count === 0 ? [] : [{ got, count }]
    })
    const sending = sendingAt !== null

    body = (
      <>
        <p className="group-review__lead">{t(broke === null ? 'groupReview.done' : 'groupReview.stopped')}</p>
        {broke !== null && <WhatTheServerSaid answer={broke} />}
        <p className="group-review__counts">
          {kinds.map((one) => (
            <span key={one.got}>{t('groupReview.gotCount', { label: t(`groupReview.got.${one.got}`), count: one.count })}</span>
          ))}
        </p>
        <ul className="group-review__outcomes">
          {sent.map(({ task, outcome }) => (
            <li key={task.item.id}>
              <span className="group-review__outcome-name">{nameOf(task)}</span>
              <span className={`group-review__got group-review__got--${outcome.got}`}>{t(`groupReview.got.${outcome.got}`)}</span>
              <OutcomeWords outcome={outcome} unsent={pictureWhy.unsent} />
            </li>
          ))}
        </ul>
        <p className="group-review__hint">{t('groupReview.staysNote')}</p>
        {notSent.length > 0 && (
          <div className="group-review__answers">
            <button
              type="button"
              className="button button--primary"
              aria-disabled={sending ? true : undefined}
              onClick={() => {
                void send(notSent)
              }}
            >
              {t('groupReview.retry', { count: notSent.length })}
            </button>
          </div>
        )}
      </>
    )
  }

  return (
    <Prompt
      title={title}
      choices={[]}
      decline={screen.close}
      onDecline={close}
      working={sendingAt === null ? undefined : t('groupReview.sending', { at: Math.max(sendingAt, 1), count: sendingOf })}
    >
      <div className="group-review" onKeyDown={onKey}>
        {head}
        {body}
      </div>
    </Prompt>
  )
}

/** One line of the lists of the confirmation: a label and the names under it. */
function ListOf({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  )
}

/** The words beside an outcome: the server's own sentence, or the portal's for an item that is gone or was not sent. */
function OutcomeWords({ outcome, unsent }: { outcome: Outcome; unsent: string }) {
  const { t } = useI18n()

  if (outcome.got === 'refused') {
    return <WhatTheServerSaid answer={outcome.answer} />
  }

  const words =
    outcome.got === 'decided'
      ? ALREADY_DECIDED
      : outcome.got === 'changed'
        ? outcome.said
        : outcome.got === 'gone'
          ? t('groupReview.goneSaid')
          : outcome.got === 'notSent' && outcome.picture
            ? unsent
            : null

  return words === null ? null : <span className="group-review__said">{words}</span>
}

/** ONE ITEM OF A GROUP, whole: who sent it and what it is, its facts, and „Preskoči” or „Vrati”, and nothing that decides it. */
function GroupItem({
  name,
  who,
  mark,
  onToggle,
  children,
}: {
  name: string
  who: string
  mark: Mark | undefined
  onToggle: () => void
  children: ReactNode
}) {
  const { t } = useI18n()
  const skipped = mark === 'skipped'

  return (
    <div role="group" aria-label={name} className={skipped ? 'group-review__card group-review__card--skipped' : 'group-review__card'}>
      <div className="group-review__card-head">
        <p className="group-review__who">{who}</p>
        {(mark === 'skipped' || mark === 'prepared') && (
          <span className="group-review__mark">{t(skipped ? 'groupReview.skippedNote' : 'groupReview.preparedNote')}</span>
        )}
        <button
          type="button"
          className="button button--secondary group-review__skip"
          aria-label={t(skipped ? 'groupReview.unskipNamed' : 'groupReview.skipNamed', { name })}
          onClick={onToggle}
        >
          {t(skipped ? 'groupReview.unskip' : 'groupReview.skip')}
        </button>
      </div>
      {children}
    </div>
  )
}

/**
 * THE GROUP REVIEW OF „DOGAĐAJI” (the plan, „Šta ulazi”: a report or a correction shows „član, broj, dan slanja, trka i
 * datum, dužina, uspon i spust, vreme (na vremenskoj trci pređeno), dokaz, ceo komentar člana”, a correction „„Uračunato” i
 * „Traži” jedno uz drugo, uz dokaz”, a comment „autor, događaj, ceo tekst”).
 */
export function GroupReview({
  scope,
  arrived,
  results,
  frozen,
  onClose,
}: {
  scope: { fit: NonEmpty<GroupTask>; barred: Scope['barred'] }
  arrived: number
  /** Every approved result, which a correction is read against; never nothing here, since a correction without it is barred. */
  results: readonly Result[] | null
  /** The seasons the freeze has written down, or nothing while not known. */
  frozen: readonly number[] | null
  onClose: () => void
}) {
  const { locale, t } = useI18n()

  return (
    <GroupReviewWindow
      scope={{ fit: scope.fit, barred: scope.barred.map(({ task, why }) => ({ task, why: t(`groupReview.barredWhy.${why}`) })) }}
      arrived={arrived}
      onClose={onClose}
      screen={{
        title: t('eventTable.title'),
        close: t('eventTable.close'),
        kinds: EVENT_TASKS,
        kindName: (kind) => t(`eventTable.work.kind.${kind}`),
        subjectOf: (task) => task.item.subject,
        sentBy: ({ item }) => t('eventTable.work.sentBy', { who: item.who, number: item.memberNumber, day: formatNumericDate(item.date) }),
        facts: (task, { broken, onPicture }) =>
          task.kind === 'comment' ? (
            <CommentFacts task={task} locale={locale} />
          ) : (
            <RunFacts task={task} results={results} frozen={frozen} broken={broken} onProof={onPicture} locale={locale} />
          ),
        approval: approvalOf,
        forget: forgetOnTheEvents,
      }}
    />
  )
}

/** What the sending moves on „Događaji”: what a single approval drops, the comments where one was published, and the work
    list with the calendar where an answer says it is stale. */
function forgetOnTheEvents(sent: Sent<GroupTask>): void {
  const approved = approvedOf(sent)

  if (approved.length > 0) {
    dropWhatADecisionMoves({ approved: true, reason: '' })
  }

  if (approved.some((task) => task.kind === 'comment')) {
    clearResourceCache('comments')
  }

  if (saysItIsStale(sent)) {
    dropTheStaleList()
  }
}

function RunFacts({
  task,
  results,
  frozen,
  broken,
  onProof,
  locale,
}: {
  task: Extract<GroupTask, { kind: 'report' | 'correction' | 'newRace' }>
  results: readonly Result[] | null
  frozen: readonly number[] | null
  broken: boolean
  onProof: (id: string, photoId: number, outcome: PictureOutcome) => void
  locale: string
}) {
  const { t } = useI18n()
  const one = task.item
  const figures = task.counted
  const timed = raceKind(one.raceKind) === 'time'
  const link = outsideLink(one.link)
  const season = seasonSentenceOf(task.day, frozen)

  return (
    <>
      <dl className="event-work__facts">
        <dt>{t('eventTable.work.race')}</dt>
        <dd>{`${one.subject}, ${formatNumericDate(task.day)}`}</dd>
        {!timed && (
          <>
            <dt>{t('eventTable.work.length')}</dt>
            <dd>{formatDistance(figures.distanceKm, locale, 2, 0)}</dd>
            <dt>{t('eventTable.work.climb')}</dt>
            <dd>{`+${formatNumber(figures.ascentM, locale)} −${formatNumber(figures.descentM, locale)} m`}</dd>
          </>
        )}
        {task.kind === 'correction' ? (
          <>
            <dt>{t('eventTable.work.counted')}</dt>
            <dd>{countedWords(one, results, locale, t('eventTable.work.notRead'))}</dd>
            <dt>{t('eventTable.work.asked')}</dt>
            <dd>{figureOf(one.raceKind, figures, locale)}</dd>
          </>
        ) : (
          <>
            <dt>{t(timed ? 'eventTable.work.distanceRun' : 'eventTable.work.time')}</dt>
            <dd>{figureOf(one.raceKind, figures, locale)}</dd>
          </>
        )}
        {(one.link !== '' || one.photoId !== null) && (
          <>
            <dt>{t('eventTable.work.proof')}</dt>
            <dd>
              {link !== undefined && (
                <a href={link} rel="noreferrer noopener" target="_blank">
                  {outsideHost(one.link)}
                </a>
              )}
              {link === undefined && one.link !== '' && <span className="outside-host">{t('review.unusableLink')}</span>}
              <ProofPicture one={one} broken={broken} onOutcome={onProof} />
            </dd>
          </>
        )}
        {one.body !== '' && (
          <>
            <dt>{t('eventTable.work.said')}</dt>
            <dd className="review__said">
              <AddressesAsLinks text={one.body} />
            </dd>
          </>
        )}
      </dl>
      {season !== null && (
        <p className="event-work__season">
          {season.said === 'before' ? t('eventTable.season.before') : t('eventTable.season.frozen', { season: season.season })}
        </p>
      )}
    </>
  )
}

function CommentFacts({ task, locale }: { task: Extract<GroupTask, { kind: 'comment' }>; locale: string }) {
  const { t } = useI18n()
  const one = task.item

  return (
    <>
      <dl className="event-work__facts">
        <dt>{t('eventTable.work.event')}</dt>
        <dd>{task.event.name}</dd>
      </dl>
      <dl className="pending__marks">
        {RATING_MARKS.map((mark) => (
          <div key={mark}>
            <dt>{t(`event.rating.${mark}`)}</dt>
            <dd>
              <Stars label={t(`event.rating.${mark}`)} value={one.rating[mark]} />
            </dd>
          </div>
        ))}
        <div>
          <dt>{t('event.rating.overall')}</dt>
          <dd className="pending__overall">
            {rated(one.rating) ? formatNumber(overall(one.rating), locale, 1) : t('event.rating.unrated')}
          </dd>
        </div>
      </dl>
      {one.body !== '' && <p className="pending__body">{one.body}</p>}
    </>
  )
}
