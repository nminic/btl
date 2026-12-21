/* Line icons for the header, for the buttons of the editor of a text and for the
 * buttons that act on one thing, drawn rather than loaded: no request, no licence,
 * and they take the colour of whatever they sit in. Each is hidden from a screen
 * reader, because the button it stands in carries the name
 * (`components/markdownEditor/MarkdownEditor.tsx`, `components/ActionButton.tsx`). */

import type { ActionSymbol } from './actionSymbol'
import type { AdminSymbol } from './adminSymbol'
import type { NavSymbol } from './navSymbol'

type IconProps = { className?: string }

function Stroke({
  className,
  symbol,
  children,
}: IconProps & { symbol?: ActionSymbol | NavSymbol | AdminSymbol; children: React.ReactNode }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      /* Which symbol this is, for whoever has to tell one from another without
         looking at the drawing: a test, or somebody reading the page in the
         browser's inspector. Nothing reads it to a visitor, and the icons above
         the action symbols leave it out. */
      data-symbol={symbol}
    >
      {children}
    </svg>
  )
}

/** What each symbol is drawn with, on the grid of 24 every icon here uses. */
const DRAWN: Record<ActionSymbol, React.ReactNode> = {
  /* A pencil lying from the lower left to the upper right, and the line it draws. */
  pencil: (
    <>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
    </>
  ),
  cross: <path d="M18 6L6 18M6 6l12 12" />,
  /* The two sheets the copy button has drawn since 26.09.2026
     (`components/CopyField.tsx`), on its grid of 20 brought over to this one of 24:
     every coordinate times 1.2, so the shape is the one members already know. */
  copy: (
    <>
      <rect x="9" y="9" width="10.8" height="10.8" rx="1.8" />
      <path d="M5.4 15H4.2A1.2 1.2 0 0 1 3 13.8V4.2A1.2 1.2 0 0 1 4.2 3h9.6A1.2 1.2 0 0 1 15 4.2v1.2" />
    </>
  ),
  check: <path d="M20 6L9 17l-5-5" />,
  /* An arrow pointing back the way a thing came. */
  back: <path d="M19 12H5M12 19l-7-7 7-7" />,
  /* An arrow that turns back on itself: what was done is taken back. */
  undo: (
    <>
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </>
  ),
  /* A banknote: the sheet, the coin in its middle and a point at each end. */
  banknote: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6.5 12h.01M17.5 12h.01" />
    </>
  ),
  down: <path d="M6 9l6 6 6-6" />,
  up: <path d="M18 15l-6-6-6 6" />,
  /* A circle that is not closed, with the head of an arrow where it opens: sent
     round once more. */
  again: (
    <>
      <path d="M21 12a9 9 0 1 1-2.6-6.4" />
      <path d="M21 3v6h-6" />
    </>
  ),
  /* The envelope the header's messages carry (`MailIcon` below), drawn the same, so a letter looks
     like one letter wherever the portal shows it. */
  envelope: (
    <>
      <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
      <path d="M3 7l9 6 9-6" />
    </>
  ),
  /* A person with a plus: „Pozovi u tim" (owner, 21.11.2026, PDL „Zaglavlje profila"), the drawing it had as
     an icon of its own from that day, moved into the set on 22.11.2026 with the shape of the administration. */
  personPlus: (
    <>
      <circle cx="9" cy="8" r="4" />
      <path d="M1.5 20.5a7.5 7.5 0 0 1 15 0" />
      <path d="M19 8v6M16 11h6" />
    </>
  ),
  /* Two people side by side, the same size, their shoulders a pixel apart: „Pozovi u trkački par" (owner,
     22.11.2026). Not the two people of the header (`people` in `NAV_DRAWN` below), where one stands behind the other. */
  twoPeople: (
    <>
      <circle cx="6.5" cy="8.5" r="3" />
      <circle cx="17.5" cy="8.5" r="3" />
      <path d="M1.5 20a5 5 0 0 1 10 0" />
      <path d="M12.5 20a5 5 0 0 1 10 0" />
    </>
  ),
  /* A cross standing up: „Nova trka” in the column Akcije of the screen „Događaji” (the plan of 20.12.2026, „＋ Nova
     trka”), the plus the calendar draws on a day as a word. */
  plus: <path d="M12 5v14M5 12h14" />,
  /* A page, and the strip along its foot: the front page as the sponsors stand on it („◫” in the plan of the screen
     „Sponzori”, 21.12.2026). */
  frontPage: (
    <>
      <rect x="3.5" y="4" width="17" height="16" rx="2" />
      <path d="M3.5 15h17M12 4v11" />
    </>
  ),
}

/** One of the action symbols, drawn. */
export function ActionSymbolIcon({ of, className }: IconProps & { of: ActionSymbol }) {
  return (
    <Stroke className={className} symbol={of}>
      {DRAWN[of]}
    </Stroke>
  )
}

/** What each symbol of the header is drawn with (`app/navSymbol.ts`), on the same grid of 24. */
const NAV_DRAWN: Record<NavSymbol, React.ReactNode> = {
  /* Two people: the one in front whole, the one behind showing only the edge of his head and of his
     shoulder past the first. */
  people: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20.5a6.5 6.5 0 0 1 13 0" />
      <path d="M15.5 4.7a3.5 3.5 0 0 1 0 6.6" />
      <path d="M18 14.2a6.5 6.5 0 0 1 3.5 6.3" />
    </>
  ),
  /* Three rows, and in front of each its place: a one, a two and a three. */
  ranking: (
    <>
      <path d="M11 6h10M11 12h10M11 18h10" />
      <path d="M4 4.5l1.5-1v5" />
      <path d="M3.5 10.6a1.5 1.5 0 0 1 2.9.6c0 1-2.9 2.3-2.9 3.3h3" />
      <path d="M3.5 17h3l-1.6 1.8a1.6 1.6 0 1 1-1.4 2.4" />
    </>
  ),
  /* A podium: the middle step highest, the left one lower and the right one lowest. */
  steps: (
    <>
      <path d="M3 20.5V13h6V8h6v7h6v5.5z" />
      <path d="M9 13v7.5M15 15v5.5" />
    </>
  ),
  /* A cup with two handles, on its stem and its foot. */
  trophy: (
    <>
      <path d="M7 3.5h10v5.5a5 5 0 0 1-10 0z" />
      <path d="M7 5.5H4.5a3 3 0 0 0 3 4.5M17 5.5h2.5a3 3 0 0 1-3 4.5" />
      <path d="M12 14v3.5M8 20.5h8M9.5 17.5h5" />
    </>
  ),
  /* A sheet of a calendar: the page, the line under its head and the two rings it hangs from. */
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  /* Three sliders standing up, each knob at its own height. */
  sliders: (
    <>
      <path d="M6 3.5v4.5M6 12v8.5M12 3.5v9M12 16.5v4M18 3.5v1.5M18 9v11.5" />
      <circle cx="6" cy="10" r="2" />
      <circle cx="12" cy="14.5" r="2" />
      <circle cx="18" cy="7" r="2" />
    </>
  ),
  /* An arrow from the left going in through the door at the right. */
  signIn: (
    <>
      <path d="M14 3.5h4.5a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H14" />
      <path d="M3.5 12h10M10 8l4 4-4 4" />
    </>
  ),
  /* A person, and the plus of somebody joining beside him. */
  join: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20.5a6.5 6.5 0 0 1 13 0" />
      <path d="M19 8v6M16 11h6" />
    </>
  ),
}

/** One of the symbols of the header, drawn. It carries no name: the link or the button it stands in
 *  carries the word (owner, 16.11.2026, answer 5: „reč ostaje ime za čitač ekrana”). */
export function NavSymbolIcon({ of, className }: IconProps & { of: NavSymbol }) {
  return (
    <Stroke className={className} symbol={of}>
      {NAV_DRAWN[of]}
    </Stroke>
  )
}

/** A person, head and shoulders: what „Prijavi se" is drawn as in the header of a visitor on a desktop
 *  (owner, 21.11.2026, PDL „Zaglavlje za posetioca"). It carries no name; the link it stands in keeps the word
 *  for the reader (`app/Shell.tsx`). */
export function PersonIcon({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
    </Stroke>
  )
}

export function MailIcon({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
      <path d="M3 7l9 6 9-6" />
    </Stroke>
  )
}

/** A list: three points, each with its line. */
export function ListIcon({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="M4 6h.01M4 12h.01M4 18h.01" />
    </Stroke>
  )
}

/** A link: two links of a chain. */
export function LinkIcon({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
      <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
    </Stroke>
  )
}

/** A card with lines on it: the card „Podaci" of a member, where it has no room to be a word (owner, 21.11.2026). */
export function DataIcon({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M7 9h10M7 13h10M7 17h6" />
    </Stroke>
  )
}

/** What each symbol of the strip beside administration is drawn with (`app/adminSymbol.ts`), as approved in
 *  `predlozi/admin/nacrti/ikonice.html` (owner, 28.11.2026), on the same grid of 24. */
const ADMIN_DRAWN: Record<AdminSymbol, React.ReactNode> = {
  people: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19.5a5.5 5.5 0 0 1 11 0" />
      <circle cx="16.5" cy="9" r="2.5" />
      <path d="M15.5 14.2a4.5 4.5 0 0 1 5.5 4.3" />
    </>
  ),
  memberCard: (
    <>
      <rect x="2.5" y="5" width="19" height="14" rx="2" />
      <circle cx="8.5" cy="10.5" r="2.5" />
      <path d="M5 16.5a3.5 3.5 0 0 1 7 0" />
      <path d="M14.5 10h4M14.5 14h4" />
    </>
  ),
  eventFlag: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
      <path d="M10 18.5v-6h5.5l-1.5 1.5 1.5 1.5h-5.5" />
    </>
  ),
  vest: <path d="M9 3.5c.4 1.8 1.5 2.8 3 2.8s2.6-1 3-2.8l3.5 1.5v3l1.5 1.5v11h-16v-11l1.5-1.5v-3z" />,
  /* The vest in front, smaller and to the left, and the shoulder and the side of a second one showing past it: many
     teams, as `people` is many members. */
  vests: (
    <>
      <path d="M6.5 6c.3 1.4 1.2 2.2 2.4 2.2s2.1-.8 2.4-2.2l2.8 1.2v2.4l1.2 1.2v8.7h-12.8v-8.7l1.2-1.2v-2.4z" />
      <path d="M14.5 4c.4.9 1 1.3 1.6 1.3 1.1 0 1.9-.6 2.2-1.8l2.8 1.2v2.4l1.2 1.2v8.7h-4" />
    </>
  ),
  medal: (
    <>
      <path d="M7 3l3.2 7M17 3l-3.2 7" />
      <circle cx="12" cy="15" r="5.5" />
      <path d="M12 12.8v4.4" />
    </>
  ),
  diamond: (
    <>
      <path d="M6 4.5h12l3 5-9 10-9-10z" />
      <path d="M3 9.5h18M10 4.5l2 15 2-15" />
    </>
  ),
  page: (
    <>
      <path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z" />
      <path d="M14 3.5v5h5M8.5 13h7M8.5 16.5h5" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l8.5-8.5M16.5 6.5l2.5 2.5M14 9l2 2" />
    </>
  ),
  priceTag: (
    <>
      <path d="M3.5 12.5v-8a1 1 0 0 1 1-1h8l8 8-9 9z" />
      <circle cx="8" cy="8" r="1.5" />
    </>
  ),
  stopwatch: (
    <>
      <circle cx="12" cy="13.5" r="7" />
      <path d="M12 13.5V10M10 2.5h4M18.5 6l1.5-1.5" />
    </>
  ),
  wallet: (
    <>
      <path d="M16.5 7.5V4.5a1 1 0 0 0-1.3-1L5 6.5" />
      <rect x="3.5" y="7.5" width="17" height="13" rx="2" />
      <path d="M16.5 14h.01" />
    </>
  ),
  vestSpark: (
    <>
      <path d="M8 4.5c.4 1.7 1.4 2.6 2.8 2.6s2.4-.9 2.8-2.6l3.2 1.4v2.8l1.4 1.4v10.4h-14.8v-10.4l1.4-1.4v-2.8z" />
      <path d="M20 1.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" />
    </>
  ),
  picture: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="9" cy="10" r="1.8" />
      <path d="M20.5 16l-5-5-8.5 8.5" />
    </>
  ),
  speech: <path d="M20.5 15a2 2 0 0 1-2 2H8l-4.5 3.5V6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2z" />,
  clipboard: (
    <>
      <rect x="5" y="4.5" width="14" height="16" rx="2" />
      <path d="M9 3h6v3H9zM8.5 11h7M8.5 15h4" />
    </>
  ),
  /* The sheet of `eventFlag`, with two rows written under its head where the flag stood. */
  calendarRows: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4M7.5 13.5h9M7.5 17h6" />
    </>
  ),
}

/** One of the symbols of the strip beside administration, drawn. */
export function AdminSymbolIcon({ of, className }: IconProps & { of: AdminSymbol }) {
  return (
    <Stroke className={className} symbol={of}>
      {ADMIN_DRAWN[of]}
    </Stroke>
  )
}

/** A ring with a mark of exclamation in it: the numbers beside the queues are short, where the strip has
 *  no room for the sentence that says so (`pages/admin/SectionNav.tsx`). */
export function AlarmIcon({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.5h.01" />
    </Stroke>
  )
}

/** A magnifier: the search box over a table of administration, inside the box beside the words it searches by
 *  (the approved draft `predlozi/admin/nacrti/05-dogadjaji.html`, owner 28.11.2026). The box keeps its label for
 *  a reader (`pages/admin/AdminEvents.tsx`). */
export function SearchIcon({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </Stroke>
  )
}
