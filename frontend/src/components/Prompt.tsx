import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { SYMBOL } from '../app/actionSymbol'
import { ActionButton } from './ActionButton'
import './Prompt.css'

/**
 * A QUESTION THE PORTAL WILL NOT ACT WITHOUT AN ANSWER TO.
 *
 * <p><b>THE FIRST `aria-modal` IN THIS PORTAL, and that is worth saying because a file two
 * directories away said in as many words that there was none.</b> `forms/FieldHint.tsx`
 * justified not stopping Escape by observing „there is no dialog, no `showModal`, nothing with
 * `aria-modal`" - true when it was written and rewritten in the same commit as this file, for
 * the reason `CLAUDE.md` gives: a sentence asserting an overturned state is an instruction to
 * the next reader to restore it.
 *
 * <p><b>WHY A DIALOG AND NOT A ROW THAT UNFOLDS</b>, which is the shape this portal uses
 * everywhere else. The owner's specification of the activation (PDL section 19) asks three times for a
 * „prompt" and each one is a question the moderator must answer before anything happens - and
 * one of the three hands out a member number that cannot be taken back, because the sequence
 * only counts up. A control that can be scrolled past is the wrong shape for that: the point
 * is that nothing else on the page can be pressed until this is answered.
 *
 * <p><b>ESCAPE IS „NO", AND „NO" CHANGES NOTHING, FOR AS LONG AS NO REQUEST IS OUT.</b> The
 * owner, PDL section 19, rule 1 over the whole of it: „Odluka NE ni ovde niti u ostatku opisa
 * funkcionalnosti ne brise red iz tabele za aktivaciju, samo odlaze odluku dok se stvari ne
 * rese van portala." So until a way of saying yes has been pressed, closing this by any road
 * writes nothing, touches no balance and leaves the row where it was - which is also what lets
 * Escape close it at all. WCAG 2.2 asks for that (2.1.2, no keyboard trap) and it costs nothing
 * here.
 *
 * <p><b>ONCE A REQUEST IS OUT IT IS NOT SAFE BY CONSTRUCTION, AND THAT IS WHAT `working` IS
 * FOR.</b> A way of saying yes starts a request, and from then on putting the sheet away stops
 * nothing: the request is already on its way and the row is activated whatever was done to the
 * sheet. A „Ne" that closed it then was a sheet saying „I took it back" over a member number that
 * had been drawn and cannot be given back. The owner chose on 02.10.2026, between three outcomes
 * he was priced, that „Ne", „Odustani" and Escape are onemoguceni while the request travels, with
 * the state said in words, and that the sheet closes itself when the answer arrives (PDL, „Odluke
 * iz ciscenja nalaza", first item; the registry's items 259, 352 and 354). The journal records it
 * in my words and not in his, so it is not quoted here.
 *
 * <p><b>A PRESS OUTSIDE DOES NOT CLOSE IT, and that is the one place this differs from the
 * menus.</b> `app/Dropdown.tsx` closes on a press anywhere outside, which is right for a panel
 * that shows things. This asks a question, and a stray press landing on the page behind it
 * would be read by the moderator as „I have dealt with that row" when he has not. He has three
 * ways out that all say so out loud: either answer, or the button that declines.
 *
 * <p><b>A REPEAT OF A PRESS IS NOT AN ANSWER (22.10.2026).</b> Measured in Chrome on the moderation of
 * the members at 360px: the sheet opens under the thumb that opened it, at the top of the window, and
 * a double press on an action in the right-hand column of a row put its second click on „Ne", so the
 * question opened and shut in one gesture; an action standing further left would have put it on the
 * first way of saying yes. At 768 and 1280 the same second click fell on the backdrop. Where it lands
 * is geometry, and geometry changes with every row, so it is not what is asked: the second click of a
 * double press carries `detail` 2 and is refused on every button of the sheet. (The deletion of a
 * member had its own refusal of it in `admin/EntityEditor.tsx`, `againstDoublePress`, from PR 632 until
 * 22.10.2026, when that deletion became a sheet of this component and the prop had no screen left.)
 * The keyboard (`detail` 0) answers as it always did, and so does a single press or touch (`detail` 1), but
 * for the one below.
 *
 * <p><b>NOR IS A SECOND PRESS FROM WHERE THE SHEET WAS OPENED, MADE AT ONCE (30.11.2026).</b> Measured in
 * Chrome on the members' screen at 360px with the text at 200% (PR 861): two SEPARATE presses on the same
 * spot, each a click of `detail` 1 and so no double press, put the second on „Odustani", because the buttons
 * of the sheet stood over the cross that opened it; where a way of saying yes stood there, a member would
 * have been deleted. The owner, 30.11.2026 (PDL, „Ekrani Moderatori i Članovi (PR 860 i 861)", item 4):
 * „drugi pritisak koji stigne odmah posle otvaranja, sa mesta dugmeta koje je prozor otvorilo, ne sme da
 * aktivira dugme prozora, i to važi za sve prozore portala". So a press of a pointer on any button of the
 * sheet answers nothing when it lands, within {@link SECOND_PRESS_WITHIN} of the sheet opening, inside the
 * box of what the last press of a pointer before the opening landed on, grown by a finger's slop
 * ({@link A_FINGERS_SLOP}). Either condition alone lets it through: a press made later, or made at once
 * somewhere else, is somebody answering. Mouse, finger and pen are one here, because the box is read off
 * `pointerdown`, which all three make. And a held Enter repeats a press of the key without a hand doing
 * anything again, so a repeat of Enter on a button of the sheet answers nothing either: the first press
 * of a key does, and the space bar answers on its release, once, however long it is held.
 *
 * <p><b>WHY THE BOX OF WHAT WAS PRESSED AND NOT OF WHAT HAS THE FOCUS.</b> Safari, on a telephone and on
 * a desktop, gives a button no focus when it is pressed, so the element that had the focus when the sheet
 * opened is not the one the finger was on: read from the focus, the sheet would know no place on an
 * iPhone, which is the telephone this was measured for. The box is read when the press lands and kept,
 * so a row that is drawn again behind the sheet takes nothing of it away.
 *
 * <p><b>A FIELD IS PART OF THE SHEET (22.10.2026)</b>, for the questions that ask for a number as well
 * as a yes: Tab walks every field and every button and cannot leave, which is the ring
 * `markdownEditor/LinkDialog.tsx` keeps for its two fields. And each sheet is named by its own heading
 * through an id of its own (`useId`), so two sheets standing at once are two names and not one.
 *
 * <p><b>THE SHEET IS DESCRIBED BY ITS BODY (25.10.2026)</b>, so a screen reader says what is deleted and what goes with
 * it, and not only the question. Measured in the review of PR 645: before the sheet, the button that confirmed a
 * deletion carried the name of the record and, through `aria-describedby`, the sentence under the question
 * („Ovim brišeš i 0 rezultata."); in the sheet the focus lands on the heading and skips the body, so a reader heard
 * only „Obriši događaj?" and „Obriši". The owner decided that the reader hears both again, in the shared sheet and
 * therefore in every sheet (PDL, „Odgovori od 25.10.2026 (noć): prozor brisanja"): the member's row and the payments
 * included. The body is read as one description, whatever it holds.
 */
/**
 * What a press inside the sheet may give the focus to: anything that takes it of its own accord, and an editor of text
 * (`[contenteditable]`, the editor of a description), which takes it and the caret where it is pressed. Left out, a press
 * on the description of an event in the window „Podaci događaja” put the caret nowhere and the words typed after it went
 * nowhere either (measured 21.12.2026, phase 4 of „Događaji”, where that window became the only form of an event).
 */
const TAKES_THE_FOCUS = 'button, input, select, textarea, a[href], [tabindex], [contenteditable="true"]'

/**
 * HOW LONG AFTER THE SHEET OPENS A PRESS FROM WHERE IT WAS OPENED IS STILL THE HAND THAT OPENED IT, in
 * milliseconds: half a second, which is the interval Windows gives a double click unless its reader
 * changes it, and what the other systems give it as well. Two separate presses that a hand makes as one
 * gesture fall inside it; a reader who has read the question and means to answer it does not, because the
 * question alone is more than half a second of reading. Measured from the sheet opening and not from the
 * first press, because a sheet can open later than the press that asked for it (after a server's answer)
 * and the press that then lands on it is just as much a second press.
 */
const SECOND_PRESS_WITHIN = 500

/**
 * THE SLOP OF A FINGER, in pixels, by which the box of what was pressed is grown on every side: two presses
 * „on the same place" are not on the same pixel. The portal's own measure of it (PR 632, the
 * distance it kept between „Storniraj" and „Obriši").
 */
const A_FINGERS_SLOP = 16

/**
 * What a press was meant for: the control it landed on, or the element itself where it landed on none. The shape of
 * `ActionButton`'s `PRESSABLE`, and for the same reason: a `tabindex="-1"` takes the focus from a script and not from
 * a hand, and the `main` of the shell carries one, so a press on the words of any page would otherwise be the box of the
 * whole page, and every press above it a second press from where the sheet was opened.
 */
const PRESSED = 'a[href], button, input, select, textarea, summary, label, [role="button"], [tabindex]:not([tabindex="-1"])'

/**
 * THE BOX OF WHAT THE LAST PRESS OF A POINTER LANDED ON, read when it lands, or nothing.
 *
 * <p>Kept for the whole page and not by a sheet, because the press that opens a sheet lands before there
 * is a sheet to listen for it. Nothing where the press named no element, or landed on one that draws no
 * box: a press in a browser always lands on something drawn, so that is a page with no layout (jsdom, in
 * which every case that does not draw a box therefore meets the sheet as it was before this).
 */
let lastPressed: DOMRect | null = null

document.addEventListener(
  'pointerdown',
  (pressed) => {
    const on = pressed.target instanceof Element ? (pressed.target.closest(PRESSED) ?? pressed.target) : null
    const box = on?.getBoundingClientRect()

    lastPressed = box !== undefined && box.width > 0 && box.height > 0 ? box : null
  },
  /* In the capture phase, so no handler of the page that stops the press can keep it from being seen;
     passive, because it only reads. */
  { capture: true, passive: true },
)

export function Prompt({
  title,
  children,
  choices,
  decline,
  onDecline,
  working,
  inTheCorner = false,
  titleHidden = false,
}: {
  /** The question, which becomes the dialog's accessible name. */
  title: string
  /** What the moderator needs to know to answer: the amounts in play, in his own currency. */
  children: ReactNode
  /**
   * The ways of saying yes, in the order the owner listed them.
   *
   * <p>A list rather than one, because two of his three prompts offer two grounds („Odobri
   * oslobodjenje od clanarine" / „Odobri iz balansa") and the third offers one („Da"). One
   * component for both, so the focus, the escape and the labelling are written once - which is
   * the whole reason this is not three blocks on a screen.
   *
   * <p><b>`id` for the one whose label CHANGES while the sheet stands</b> (24.12.2026): a button is told from another by its
   * label, so one that turned into „Proveri” under the hand was a new button, and the focus went with the old one to the
   * body, where neither Enter nor Escape reaches the sheet. With an `id` it stays the same button.
   */
  choices: { id?: string; label: string; onChoose: () => void }[]
  /** What declining is called: „Ne" where the question is a yes-or-no, „Odustani" where it is a
   *  choice between grounds. */
  decline: string
  onDecline: () => void
  /**
   * The sentence that says a request is out, or nothing when none is.
   *
   * <p><b>The sentence and not a flag</b>, because this file draws no words of its own: every
   * string on the sheet is its caller's, and the caller already holds the portal's one sentence
   * for a request that is out (`results.sending`, and four others of the same words).
   *
   * <p><b>While it is set the sheet answers nothing</b>: neither way of saying yes, not the one
   * that declines, and not Escape - which is still STOPPED, so a press the sheet took does not
   * go on to shut a menu behind it. Every button says so with `aria-disabled` and none is taken
   * out of the tab order, because the one that was just pressed has the focus and a native
   * `disabled` would drop it to the top of the document. The caller closes the sheet itself when
   * the answer arrives, so there is no way out of this state but the answer.
   */
  working?: string
  /**
   * A WINDOW THAT SHOWS SOMETHING AND ASKS NOTHING: the way out is the cross in its corner instead of the row of answers, which
   * is not drawn at all, so `choices` is empty there. It is the first stop of the ring rather than the last, and Escape is what it
   * is everywhere (26.12.2026, the approved draft of the running passport).
   */
  inTheCorner?: boolean
  /**
   * THE QUESTION IS NOT DRAWN and stays the name of the dialog for a screen reader (27.12.2026, the running passport,
   * whose title with the frame of the focus round it read as a box for the name of the picture). The sheet then takes no
   * focus to its heading: the caller puts it on a control of its own.
   */
  titleHidden?: boolean
}) {
  const busy = working !== undefined
  const sheet = useRef<HTMLDivElement>(null)
  /* ONE ID PER SHEET, never written out by hand: a second sheet drawn over the first (a question about
     the amount a field above it was given) would otherwise point its name at the first one's heading,
     because an id that stands twice is found where it stands first. */
  const titleId = useId()
  /* AND ONE FOR THE BODY, which the dialog is DESCRIBED by (below). */
  const bodyId = useId()

  /* WHEN THE SHEET OPENED AND FROM WHERE: the moment it was put on the page, and the box of what the last
     press of a pointer landed on. Read in a layout effect, which runs as the sheet is put on the page and
     before it is painted. A plain effect reads the same in React 19, which runs the effects of a press before
     it takes the next one, and no case here tells the two apart; the layout effect does not lean on that. */
  const openedAt = useRef(0)
  const openedFrom = useRef<DOMRect | null>(null)

  useLayoutEffect(() => {
    openedAt.current = performance.now()
    openedFrom.current = lastPressed
  }, [])

  /** Whether a press of a pointer is the hand that opened the sheet pressing again (see the note on this component). */
  function fromWhereItWasOpened(pressed: MouseEvent<HTMLElement>): boolean {
    const box = openedFrom.current

    return (
      box !== null &&
      performance.now() - openedAt.current < SECOND_PRESS_WITHIN &&
      pressed.clientX >= box.left - A_FINGERS_SLOP &&
      pressed.clientX <= box.right + A_FINGERS_SLOP &&
      pressed.clientY >= box.top - A_FINGERS_SLOP &&
      pressed.clientY <= box.bottom + A_FINGERS_SLOP
    )
  }

  /**
   * WHETHER A PRESS ON A BUTTON OF THE SHEET IS ONE IT ANSWERS: never while a request is out, never the
   * second click of a double press, and never a press of a pointer from where the sheet was opened, made at
   * once (see the note on this component). The keyboard (`detail` 0) is asked none of the pointer's
   * questions: its click carries no point of its own.
   */
  const answers = (pressed: MouseEvent<HTMLButtonElement>): boolean =>
    !busy && (pressed.detail === 0 || (pressed.detail === 1 && !fromWhereItWasOpened(pressed)))

  /** The way out, wherever on the sheet it is drawn. */
  const leave = (pressed: MouseEvent<HTMLButtonElement>) => {
    if (answers(pressed)) {
      onDecline()
    }
  }

  /* WHERE THE FOCUS WAS, so it can be put back. WCAG 2.2 AA, 2.4.3: a dialog that closes
     leaving the focus on the body puts a keyboard reader back at the top of a table of six
     rows, having to count down to the one he was working on. Read at mount rather than at
     close, because by then the element may be gone. */
  const opener = useRef<Element | null>(null)
  /* READ AS THE SHEET IS FIRST DRAWN, before anything in it can take the focus: a field of a form in the sheet that asks
     for the cursor (`autoFocus`) takes it while the sheet is put on the page, before the effect below runs. */
  const [openedOn] = useState(() => document.activeElement)

  useEffect(() => {
    opener.current = openedOn

    /* THE FIRST THING IN IT TAKES THE FOCUS, and that is the dialog's own heading rather than
       a button. Landing on „Da" means a reader who presses space before reading has agreed to
       something; landing on the heading means the screen reader says the question first, and
       the buttons are one Tab away. The heading is made focusable for this and for nothing
       else, which is why it carries `tabIndex={-1}` and not a role. */
    const first = sheet.current?.querySelector<HTMLElement>('[data-prompt-first]')

    /* UNLESS A FIELD IN IT HAS ALREADY TAKEN IT, which a form does only where the work has one place to begin and the owner
       named it: the date of a copy of an event (owner, 03.08.2026; `EntityEditor`, `openAt`). The heading still names the
       sheet to a screen reader, which reads the dialog's name as the focus enters it. */
    if (sheet.current?.contains(document.activeElement) !== true) {
      first?.focus()
    }

    return () => {
      /* PUT BACK ONLY IF IT IS STILL THERE AND CAN TAKE IT. A row that has left the list takes
         its button with it, and `focus` on a detached element silently moves the focus to the
         body - so the question „is it still in the document" is asked rather than assumed. */
      const back = opener.current

      if (back instanceof HTMLElement && back.isConnected) {
        back.focus()
      }
    }
  }, [openedOn])

  /**
   * ESCAPE, AND TAB THAT CANNOT LEAVE.
   *
   * <p><b>ON THE SHEET AND NOT ON THE DOCUMENT, so the press is STOPPED rather than merely
   * answered.</b> Three of the portal's own listeners sit on the document in the BUBBLE phase -
   * `app/Dropdown.tsx` (which is the account and the messages menus), `app/LanguageMenu.tsx`
   * and `forms/DatePicker.tsx` - and every one of them treats Escape as „close me". The
   * language menu is in `app/Shell.tsx`, so it is on the same page as this dialog always.
   * Without the stopping, one Escape answering this question would also shut a menu the reader
   * had left open behind it, and he would have to find it again to see why.
   *
   * <p><b>WHAT THE STOPPING MEASURABLY CANNOT REACH, written as a boundary rather than left to
   * be found.</b> `forms/FieldHint.tsx` listens with
   * `document.addEventListener('keydown', onKeyDown, true)` - the CAPTURE phase on the document
   * - which by construction runs before any listener inside this element, so nothing here can
   * stop it. That is not a hole in this file: `FieldHint` is rendered by `forms/FormRenderer`
   * and by `pages/account/NewPassword` only, and neither stands on any screen that opens this,
   * so there is no hint on the page for an Escape to put away. Should a screen ever draw both,
   * the hint closes along with the dialog, and the fix belongs in the hint's phase rather than
   * here.
   */
  function onKeyDown(pressed: React.KeyboardEvent<HTMLDivElement>) {
    /* A HELD ENTER IS ONE PRESS, NOT ONE PER REPEAT: a button presses itself on every repeat of Enter, so
       the repeat is refused on the buttons and nowhere else (a field keeps its own keys). The sheet opens with
       the focus on its heading, so an Enter held on the button that opened it repeats on the heading and
       answers nothing already; this is for a hand still holding it when the focus reaches a button. */
    if (pressed.repeat && pressed.key === 'Enter' && pressed.target instanceof HTMLButtonElement) {
      pressed.preventDefault()

      return
    }

    if (pressed.key === 'Escape') {
      /* STOPPED WHETHER OR NOT IT ANSWERS. With a request out it answers nothing, but it is
         still a press this sheet took: letting it through would shut a menu the reader left
         open behind the sheet while doing nothing to the question, which is the one outcome
         worse than either. */
      pressed.stopPropagation()

      if (!busy) {
        onDecline()
      }

      return
    }

    if (pressed.key !== 'Tab') {
      return
    }

    /* THE FOCUS CANNOT LEAVE, which is what „modal" means for somebody who is not using a
       mouse. Without it, Tab walks out into the table behind and the reader is answering a
       question while standing somewhere the question is not. Read at the moment of the press
       rather than kept, because what is focusable in here changes with the prompt.

       THE FIELDS AND THE BUTTONS, AND THE HEADING IS DELIBERATELY NOT AMONG THEM. The fields since
       22.10.2026, and every kind of field since 23.12.2026 (the window of a table begins with a `textarea`,
       and Shift+Tab off it walked out of the sheet): a sheet that asks for an amount has one, and a ring of buttons only let Tab off
       the last button skip it and Shift+Tab never reach it (`LinkDialog.tsx` walks `input, button`
       for the same reason). Measured rather than reasoned: the heading carries `tabIndex={-1}`, so
       it can be focused by this component but is NOT in the browser's tab order. Written as „the first thing in the sheet", the backward
       wrap compared the focus against the heading and therefore never fired from the first
       BUTTON - so Shift+Tab off it walked out of the sheet and landed on the „Aktiviraj" that
       opened it, which is exactly the fault this guard exists to prevent. The forward wrap
       happened to work, which is what made it look right. */
    /* ASKED OF `currentTarget` AND NOT OF THE REF, which removes a branch rather than tidying
       one: the handler is ON this element, so `currentTarget` is the sheet and cannot be null,
       while `sheet.current?.` makes a question with an answer no input can produce. The 100 per
       cent threshold is what found that, and it is the one tool that sees a branch nothing
       reaches (`CLAUDE.md`, 25.09.2026). */
    const sheetNow = pressed.currentTarget
    const ring = Array.from(sheetNow.querySelectorAll<HTMLElement>('input, select, textarea, button'))

    const back = pressed.shiftKey
    /* Where the ring ends in the direction of travel, and where it starts again. Written as one
       pair rather than as two branches of an `if`, so backwards and forwards are the same code
       read twice and cannot drift apart. */
    const edge = back ? ring[0] : ring[ring.length - 1]
    const wrapTo = back ? ring[ring.length - 1] : ring[0]

    /* Backwards off the HEADING as well as off the first stop of the ring: the sheet opens with the focus
       there, so Shift+Tab as the very first press is an ordinary thing to do and there is
       nothing before it inside the sheet. */
    const atEdge =
      document.activeElement === edge || (back && document.activeElement === sheetNow.firstElementChild)

    if (atEdge && wrapTo !== undefined) {
      pressed.preventDefault()
      wrapTo.focus()
    }
  }

  return (
    /* The backdrop is a plain element and takes no press: see the note on this component for
       why a press outside does not answer the question. It is here to cover the page, which is
       what tells a sighted reader that the rest of it is not listening.

       AND A PRESS ON IT, OR ON THE WORDS OF THE SHEET, DOES NOT TAKE THE FOCUS OUT OF THE SHEET
       (22.10.2026). Measured in Chrome on the moderation of the members: the second click of a double
       press on a row's action lands on the backdrop or on the sheet's text, and a press on an element
       that cannot take the focus hands it to the body. From there Escape and Tab reach nothing of the
       sheet, whose handler is on the sheet, so the question could be answered only with the pointer.
       So the default of a press is prevented unless it starts on something that takes the focus itself
       (a button, a field, the heading), which is the one default that moves the focus where it should. */
    <div
      className="prompt"
      onMouseDown={(pressed) => {
        /* THE PATH BELOW THE BACKDROP AND NOTHING ABOVE IT: the page around the sheet holds elements that
           take the focus as well (`main` carries a `tabindex` for the link that skips to it), and a press
           counted as theirs handed the focus to them, measured in Chrome. */
        const path = pressed.nativeEvent.composedPath()
        const inside = path.slice(0, path.indexOf(pressed.currentTarget))

        if (!inside.some((one) => one instanceof Element && one.matches(TAKES_THE_FOCUS))) {
          pressed.preventDefault()
        }
      }}
    >
      <div
        className="prompt__sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        ref={sheet}
        onKeyDown={onKeyDown}
      >
        {/* Focusable so the question is read out before anything can be pressed, and not a
            button: it does nothing and must not look as though it does. */}
        {titleHidden ? (
          <h2 className="visually-hidden" id={titleId}>
            {title}
          </h2>
        ) : (
          <h2 className="prompt__title" id={titleId} tabIndex={-1} data-prompt-first>
            {title}
          </h2>
        )}

        {inTheCorner && (
          <ActionButton
            symbol={SYMBOL.cross}
            word={decline}
            className="button button--secondary prompt__corner"
            aria-disabled={busy ? true : undefined}
            onClick={leave}
          />
        )}

        {/* AND THE CONTROLS OF THE BODY TOO (21.12.2026): the owner's rule of 30.11.2026 is about every button of the
            sheet („ne sme da aktivira dugme prozora, i to važi za sve prozore portala”), and a sheet that holds its
            own decisions in its body (the window of a report of „Događaji”, which approves) had them answering the
            hand that opened it, measured in Chrome (`geometry/promptSecondPress.geometry.ts`). So a press of a
            pointer from where the sheet was opened, made at once, and the second click of a double press, are
            swallowed before they reach any control of the body; the keyboard (`detail` 0) passes, as on the sheet's
            own buttons. */}
        <div
          className="prompt__body"
          id={bodyId}
          onClickCapture={(pressed) => {
            /* Only a press on something that acts: a field or a box keeps every click a hand gives it. */
            const acts = pressed.nativeEvent
              .composedPath()
              .some((one) => one instanceof Element && one.matches('button, a[href]'))

            if (acts && (pressed.detail > 1 || (pressed.detail === 1 && fromWhereItWasOpened(pressed)))) {
              pressed.preventDefault()
              pressed.stopPropagation()
            }
          }}
        >
          {children}
        </div>

        {/* TOLD OFF AND NOT SWITCHED OFF, on every button and for the reason `working` gives: the
            one that was pressed has the focus. `aria-disabled` stops nothing by itself, so each
            press is refused in its own handler as well - which is how this portal writes a
            control that cannot act (`PendingQueue.tsx`, `Membership.tsx`). */}
        {!inTheCorner && (
          <div className="prompt__answers">
            {choices.map((one) => (
              <button
                key={one.id ?? one.label}
                type="button"
                className="button"
                aria-disabled={busy ? true : undefined}
                onClick={(pressed) => {
                  if (!answers(pressed)) {
                    return
                  }

                  one.onChoose()
                }}
              >
                {one.label}
              </button>
            ))}

            {/* LAST, and that is not only visual order. It is the last thing in the tab ring, so
                the ways of saying yes come first for a keyboard reader in the order the owner
                listed them, and the way out is where a reader expects it. */}
            <button
              type="button"
              className="button button--secondary"
              aria-disabled={busy ? true : undefined}
              onClick={leave}
            >
              {decline}
            </button>
          </div>
        )}

        {/* A REGION THAT IS ALWAYS ON THE SHEET, EMPTY UNTIL A REQUEST IS OUT, and under the buttons
            rather than over them so that its words arriving move nothing: the thumb that has just
            pressed a way of saying yes is still over a button, and a second press is refused where
            it lands. One added to the page together with its text is one a screen reader often
            misses (WCAG 2.2 AA, 4.1.3), which is the reason `admin/RosterWindows.tsx` keeps its own
            region the same way (`Said`). */}
        <p className="prompt__working" role="status">
          {working}
        </p>
      </div>
    </div>
  )
}
