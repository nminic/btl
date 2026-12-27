/**
 * THE SYMBOLS OF THE STRIP BESIDE ADMINISTRATION (owner, 28.11.2026, PDL P21, O10: „traka ikonica levo na
 * desktopu (od 820 px): ne širi se; samo ikonice i oblačić sa imenom”), one for every screen it leads to.
 *
 * A closed set, the shape `navSymbol.ts` has for the header and `actionSymbol.ts` for the buttons that act
 * on one thing, drawn in `app/icons.tsx` (`AdminSymbolIcon`). Every entity (`ListedEntity.symbol`) names
 * one of these, which the compiler asks of each, so a screen added to that list cannot arrive in the
 * strip without a drawing. The drawings are the approved ones of
 * `predlozi/admin/nacrti/ikonice.html`; none of them repeats an action symbol or a symbol of the header,
 * because both stand on the same screens and mean something else there.
 */
export const ADMIN_SYMBOL = {
  /** Takmičari: two people, everybody in one list. */
  people: 'people',
  /** Događaji: a sheet of a calendar with rows written on it, every event with its races and results in one list. */
  calendarRows: 'calendarRows',
  /** Timovi: two vests, one behind the other, every team and what waits for it in one list. */
  vests: 'vests',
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
  /** Posete: three bars of a chart on their line. */
  bars: 'bars',
} as const

export type AdminSymbol = (typeof ADMIN_SYMBOL)[keyof typeof ADMIN_SYMBOL]
