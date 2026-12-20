/**
 * THE SYMBOLS OF THE STRIP BESIDE ADMINISTRATION (owner, 28.11.2026, PDL P21, O10: „traka ikonica levo na
 * desktopu (od 820 px): ne širi se; samo ikonice i oblačić sa imenom”), one for every screen it leads to.
 *
 * A closed set, the shape `navSymbol.ts` has for the header and `actionSymbol.ts` for the buttons that act
 * on one thing, drawn in `app/icons.tsx` (`AdminSymbolIcon`). Every entity (`EntityDef.symbol`) and every
 * queue (`Queue.symbol`) names one of these, which the compiler asks of each, so a screen added to either
 * list cannot arrive in the strip without a drawing. The drawings are the approved ones of
 * `predlozi/admin/nacrti/ikonice.html`; none of them repeats an action symbol or a symbol of the header,
 * because both stand on the same screens and mean something else there.
 */
export const ADMIN_SYMBOL = {
  /** Članovi: a member's card, a head and two lines. */
  memberCard: 'memberCard',
  /** Događaji: a sheet of a calendar with a flag on it. */
  eventFlag: 'eventFlag',
  /** Timovi: a running vest. */
  vest: 'vest',
  /** Lige: a medal on its ribbon. */
  medal: 'medal',
  /** Sponzori: a cut stone. */
  diamond: 'diamond',
  /** Statične strane: a sheet with its corner folded. */
  page: 'page',
  /** Moderatori: a key, since rights are what is handed out. */
  key: 'key',
  /** Cenovnik: a price tag. */
  priceTag: 'priceTag',
  /** Rezultati: a stopwatch, since a result is a time. */
  stopwatch: 'stopwatch',
  /** Uplate i aktivacija članova: a wallet. */
  wallet: 'wallet',
  /** Novi timovi: the vest with a spark, the spark saying „new”. */
  vestSpark: 'vestSpark',
  /** Trkački profil: a framed picture. */
  picture: 'picture',
  /** Komentari: a speech bubble. */
  speech: 'speech',
  /** Unos rezultata za događaj: a clipboard, a tool and not a queue. */
  clipboard: 'clipboard',
  /* Two people: the screen „Takmičari” (owner, 19.12.2026), everybody in one list, and a drawing of its own beside
     „Članovi”'s card (`adminStrip.test.tsx`: every screen of the strip has a drawing nobody else has). */
  people: 'people',
  /* A sheet of a calendar with rows written on it: the screen „Događaji” (phase 1, 20.12.2026), every event with its
     races and results in one list, and a drawing of its own beside the old „Događaji”'s flag. */
  calendarRows: 'calendarRows',
  /* Two vests, one behind the other: the screen „Timovi” (phase 1, 20.12.2026), every team and what waits for it in one
     list, and a drawing of its own beside the old „Timovi”'s one vest. */
  vests: 'vests',
} as const

export type AdminSymbol = (typeof ADMIN_SYMBOL)[keyof typeof ADMIN_SYMBOL]
