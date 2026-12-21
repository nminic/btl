import { useEffect, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { heldControl } from '../../forms/held'
import type { Suggestion } from '../../forms/types'
import { useI18n } from '../../i18n/useI18n'
import { keptInView, membersOffered, roomFor } from './memberList'
import './MemberChoice.css'

/**
 * THE BOX OF A MEMBER ON A ROW OF RESULTS: A LIST TO CHOOSE FROM THAT TAKES TYPING, OPENED OVER THE BOXES BELOW.
 *
 * <p>Owner, 23.11.2026 (PDL, „Tri brze izmene administracije"): „Želim da za unos rezultata kao Admin sa
 * Kalendara polje za člana bude dropdown koji prima kucanje slova, a ne edit koji povuče imena i pomeri donje
 * bokseve", and the decision recorded on it: „polje za člana postaje padajući izbor u koji se kuca. Spisak
 * predloga se otvara preko sadržaja ispod, ne gura ga nadole." It was a `forms/Suggesting.tsx` box, whose list
 * stands in the flow on purpose and pushes the figures under it down while it is open.
 *
 * <p><b>Written to the combobox pattern (WAI-ARIA 1.2), and the portal's own one is the precedent</b>
 * (`forms/PlaceField.tsx`, with the guards it carries): the box says what it is and whether it is open, the list
 * is a listbox, and the highlighted row is named by `aria-activedescendant` rather than focused, so a screen
 * reader reads the row while the keys still reach the box. Down opens it and walks it, Up walks it back, both
 * wrap; Enter on a highlighted row chooses it rather than saving the form; Escape closes it and goes no further;
 * leaving the box closes it. A row is chosen on pointer down with the press kept off the box, so the cursor stays
 * where the reader left it and nothing has moved under the release.
 *
 * <p><b>Over the boxes and not in the flow, at every width</b>, which is where it parts from `PlaceField`, whose
 * list goes into the flow on a telephone so as not to cover the country beside the town. Here what it covers is
 * the next figures of the same row, and the owner's decision is that it covers them. What `Suggesting.css` gave
 * as the reason for the flow (a box under the list whose focus ring could not be seen, WCAG 2.2 SC 2.4.11) does
 * not arise: the list is open only while the cursor is in this box, and the press that takes the cursor to the
 * next box closes it.
 *
 * <p><b>A dropdown to look at and to open, and not a box that waits for two letters</b> (owner, 23.11.2026, after
 * PR 800 gave it that rule: „Ovde nema dropdown-a, gde si ti zapravo uradio izmenu????”; recorded under the
 * decision, as the coordinator's derivation: „polje izgleda kao padajući izbor (strelica desno, kao kod izbora
 * sezone), klik ili strelica dole otvaraju spisak SVIH članova koji se mogu izabrati, spisak se skroluje unutar
 * sebe, a kucanje slova sužava spisak.”). It wears the arrow every select of the portal wears (`.dropdown`,
 * `index.css`), and since the arrow is drawn on the box a press on it is a press on the box. A press opens the
 * list and a second one shuts it, as at a select; Down opens it as well; and what it offers is
 * `memberList.ts`: every member while the box is empty or names one, and from the first letter typed every
 * member whose label holds it, with no upper bound. The list is no taller than the room the window has under the
 * box (`roomFor`), and scrolls inside itself, keeping the row walked to in sight. A name
 * typed and not chosen is nobody (`whatIsWrongWith`), as before.
 *
 * <p><b>The list is drawn in the body, at the place of the box in the document, and put again where the box is
 * whenever it may have moved</b> (owner, 23.11.2026, on the panel „Članovi" of a team: „Em se ne vidi lista clanova
 * u dropdown, em se pojavljuje scroll bar"). A list inside the box is cut by the nearest ancestor that clips, and the
 * panel of a team stands in a row of a table that scrolls (`.table-scroll`, `overflow-x: auto`, which makes the
 * vertical overflow clip as well): measured in Chrome, the list of a table with one team was cut to the height of
 * the row and the table grew a scroll bar. Working the room out against the container instead would have left the
 * list a few rows high at the last row of a table; a list in the body is cut by no container, at any row, and the
 * room it is given is the window's, as before. It is `absolute` in the document and not `fixed` on purpose: where
 * the box is near the foot of the page, the list the window has not the room for makes the page longer, as it
 * did inside the box, and the page can be scrolled to the rest of it. The portal's own precedent for a thing that
 * must not be cut by what it stands in is the tip of an action (`components/ActionButton.tsx`, the body and the two
 * listeners of `scroll` in the capture phase and of `resize`).
 */
/** Where the box stands in the window, and the room the list has under it. */
function seatOf(box: HTMLInputElement) {
  const found = box.getBoundingClientRect()
  /* THE LIST IS NEVER WIDER THAN THE WINDOW AND NEVER PUT OUTSIDE IT, whatever the box is: the box of a telephone is
     read inside a table that is wider than the screen (review of PR 813, high). */
  const width = Math.min(found.width, window.innerWidth)
  const left = Math.max(0, Math.min(found.left, window.innerWidth - width))

  return {
    room: roomFor(found.bottom, window.innerHeight),
    bottom: found.bottom + window.scrollY,
    left: left + window.scrollX,
    width,
  }
}

/** The new seat, or the old one itself where nothing moved, so that the state is not set and nothing is drawn. */
function same(was: ReturnType<typeof seatOf>, now: ReturnType<typeof seatOf>) {
  return was.room === now.room && was.bottom === now.bottom && was.left === now.left && was.width === now.width
    ? was
    : now
}

export function MemberChoice({
  id,
  name,
  value,
  suggestions,
  invalid,
  describedBy,
  fitted = false,
  placeholder,
  required = true,
  listLabel,
  onType,
  onChoose,
}: {
  id: string
  name: string
  value: string
  suggestions: readonly Suggestion[]
  invalid: boolean
  describedBy: string | undefined
  /** Where the box stands beside a button and not in a row of boxes of its own: it is as wide as the longest
   *  name it offers (`MemberChoice.css`), where it would otherwise take the whole width it is given. */
  fitted?: boolean
  /** What the empty box says it takes, where the column over it is the only name it shows: the rows of results
   *  (owner, 04.12.2026, PDL „Ekran „Unos rezultata za događaj” po nacrtu 08”: „polje izbora člana u redu dobija
   *  opis „Ime ili članski broj” kao u nacrtu, samo na redovima rezultata”). Nothing anywhere else. */
  placeholder?: string
  /** Whether a choice is asked for: true for a member of a row of results, false where the box only adds to a list
   *  (the box of the races of a league, `admin/LeagueRaceModeration.tsx`), so a reader is not told it is required. */
  required?: boolean
  /** What the list is called, where it is not a list of members (the box of the races of a league). */
  listLabel?: string
  onType: (next: string) => void
  onChoose: (one: Suggestion) => void
}) {
  const { t } = useI18n()
  /* The box the list stands under while it is open, and nothing while it is shut: opened by a press, by typing or
     by Down, and the one fact that says which of the two it is. */
  const [anchor, setAnchor] = useState<HTMLInputElement | null>(null)
  const open = anchor !== null
  /* Which row is highlighted, or -1 for none: what Enter would choose. */
  const [at, setAt] = useState(-1)
  /* Where the box is in the window and how tall the list may be, in pixels, worked out each time it opens and
     whenever the box may have moved (`seatOf`). */
  const [seat, setSeat] = useState({ room: 0, bottom: 0, left: 0, width: 0 })
  const offered = open ? membersOffered(value, suggestions) : []
  /* Whether a list is actually drawn: what `aria-expanded` says, since a box opened on letters nobody's name holds
     draws no list, and saying it is expanded then would send a reader to look for one. */
  const drawn = offered.length > 0
  const listId = `${id}-list`
  const highlighted = offered[at]

  function opening(box: HTMLInputElement) {
    setSeat(seatOf(box))
    setAnchor(box)
  }

  /* Where the box stands again: the page, the table the panel is in and anything between them scroll, and the
     window changes size. A scroll of the list itself finds the box where it was, and nothing is drawn again. */
  useEffect(() => {
    if (anchor === null) {
      return undefined
    }

    const again = () => setSeat((was) => same(was, seatOf(anchor)))

    window.addEventListener('scroll', again, true)
    window.addEventListener('resize', again)

    return () => {
      window.removeEventListener('scroll', again, true)
      window.removeEventListener('resize', again)
    }
  }, [anchor])

  function choose(one: Suggestion) {
    onChoose(one)
    setAnchor(null)
    setAt(-1)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      /* And stops here, so one press does not also close whatever the form stands inside (`PlaceField`). */
      event.stopPropagation()
      setAnchor(null)
      setAt(-1)

      return
    }

    if (!drawn) {
      /* Down opens the list, the way to it from the keyboard at first and again after Escape or a choice. */
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        opening(event.currentTarget)
      }

      return
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const last = offered.length - 1

      event.preventDefault()
      setAt((was) => {
        if (event.key === 'ArrowDown') {
          return was >= last ? 0 : was + 1
        }

        return was <= 0 ? last : was - 1
      })

      return
    }

    if (event.key === 'Enter' && highlighted !== undefined) {
      /* Enter on a highlighted row chooses it rather than saving the form. */
      event.preventDefault()
      choose(highlighted)
    }
  }

  return (
    <div
      className={fitted ? 'member-choice member-choice--fitted' : 'member-choice'}
      style={fitted ? { '--member-choice-widest': Math.max(0, ...suggestions.map((one) => one.value.length)) } : undefined}
    >
      <input
        id={id}
        name={name}
        /* The dress of every box of a form (`forms/held.ts`). */
        className={`${heldControl(false)} dropdown`}
        type="text"
        role="combobox"
        /* The browser's own list of what was typed here before would stand over this one. */
        autoComplete="off"
        placeholder={placeholder}
        aria-expanded={drawn}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={highlighted === undefined ? undefined : `${listId}-${String(at)}`}
        aria-required={required}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        value={value}
        onChange={(event) => {
          onType(event.target.value)
          opening(event.currentTarget)
          /* The list is about to be another list, and its third row is not the row somebody stood on. */
          setAt(-1)
        }}
        onKeyDown={onKeyDown}
        /* A press opens it and a press on it open shuts it, as at a select. A click is what a pointer and a
           finger both give, and the arrow is part of the box, so a press on the arrow is this press. */
        onClick={(event) => {
          if (open) {
            setAnchor(null)
            setAt(-1)
          } else {
            opening(event.currentTarget)
          }
        }}
        onBlur={() => {
          setAnchor(null)
          setAt(-1)
        }}
      />

      {/* NO LIVE COUNT BESIDE IT, as `PlaceField` has none: a combobox says it opened by `aria-expanded`, and a
          reader walking the list hears each row as an option of a list of so many. The `Suggesting` box it
          replaced said „N trka iz kalendara odgovara" over a list of members (`form.suggested`), which was a
          sentence about another list. */}
      {drawn && createPortal(
        <ul
          className={fitted ? 'member-choice__list member-choice__list--fitted' : 'member-choice__list'}
          id={listId}
          role="listbox"
          aria-label={listLabel ?? t('form.members')}
          style={{
            '--member-choice-room': `${String(seat.room)}px`,
            '--member-choice-bottom': `${String(seat.bottom)}px`,
            '--member-choice-left': `${String(seat.left)}px`,
            '--member-choice-width': `${String(seat.width)}px`,
          }}
          /* The row walked to with the keys is kept in sight, and the list is moved no further than that. Asked
             on every drawing, which costs nothing where the row is already seen (`keptInView`). */
          ref={(list) => {
            if (list === null) {
              return
            }

            /* Nothing highlighted is row -1, which is no row. */
            const row = list.children.item(at)

            if (row instanceof HTMLElement) {
              list.scrollTop = keptInView(row.offsetTop, row.offsetHeight, list.scrollTop, list.clientHeight)
            }
          }}
        >
          {offered.map((one, index) => (
            <li
              key={one.id}
              id={`${listId}-${String(index)}`}
              className={index === at ? 'member-choice__one member-choice__one--at' : 'member-choice__one'}
              role="option"
              aria-selected={index === at}
              /* Pointer down rather than click, with the press kept off the box (`PlaceField`). */
              onMouseDown={(event) => {
                event.preventDefault()
                choose(one)
              }}
            >
              {one.said}
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  )
}
