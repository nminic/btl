import { clearResourceCache } from '../../data/client'
import type { ResourceName } from '../../data/client'
import type { PriceWritten } from '../../data/types'
import { LOCALES } from '../../i18n/config'

/**
 * WHAT THE SCREEN „CENOVNIK” SENDS, AND WHAT EVERY REFUSAL OF IT IS CALLED. Its own module and not a constant beside the
 * screen, as `pageWrites.ts` is beside its own.
 */

/** Where a row is changed (`PricingWriteApi`). */
export const thePriceOf = (key: string): string => `/api/pricing/${encodeURIComponent(key)}`

/** Where its changes are read (`PriceEffectApi`). */
export const theChangesOf = (key: string): string => `${thePriceOf(key)}/changes`

/**
 * WHAT `PUT /api/pricing/{key}` TAKES, which is `PricingWriteApi.TheForm` and nothing besides.
 *
 * <p><b>Two amounts and never one with a rate on it</b> (owner, 25.09.2026, PDL P12d: „Evri i dinari se kucaju slobodno i
 * nezavisno."), and the name of the row, which the route writes on every save. The dinars are nothing where the row has
 * none, which is the processing fee alone.
 *
 * <p><b>`seen` is the row the window was showing when he pressed</b>, and it goes with every save: a row somebody else has
 * changed in the meantime is then refused by the route and not written over unseen.
 */
export type TheForm = Omit<PriceWritten, 'key'> & { seen: Omit<PriceWritten, 'key'> }

/** The list everybody reads, by its name among the resources. */
const THE_LIST: ResourceName = 'pricing'

/** THE PRICES HAVE CHANGED: the list everybody reads in both its languages, the one of the administration, and the balance
 *  each member of the screen „Takmičari” is owed against the row he pays by. */
export function thePriceListHasChanged(): void {
  clearResourceCache(THE_LIST)

  for (const locale of LOCALES) {
    clearResourceCache(THE_LIST, locale)
  }

  clearResourceCache('pricing/standing')
  clearResourceCache('roster')
}

/**
 * EVERY REFUSAL OF A PRICE BEING WRITTEN, each to a sentence in the dictionary. Held to `PricingWriteApi.java` in both
 * directions by `account/refusals.test.ts`.
 *
 * <p>Three of them the window stops before anything is sent, by the limits of `admin-cena.form.json`
 * (`theNameIsLongerThanTheFormAllows`, `theAmountIsNotWhole`, `theAmountIsMoreThanARowMayCost`), and they are answered all
 * the same: the form is the floor and the route decides (PDL P12c).
 */
export const WHEN_WRITING_A_PRICE: Record<string, string> = {
  theFormIsNotComplete: 'admin.priceRefused.theFormIsNotComplete',
  /* As many characters in the name as the form's own box holds, and the box is the floor:
     `forms/validate.ts` refuses a `maxLength` box before anything is sent, so this is
     nearly unreachable from the screen for the same reason `theAmountIsMoreThanARowMayCost`
     below is - and answered for the same reason too, because the request can still lose a
     race against what the screen believes the box holds. */
  theNameIsLongerThanTheFormAllows: 'admin.priceRefused.theNameIsLongerThanTheFormAllows',
  /* A price with a fraction in it. PDL, ODLUKA 02.10.2026, „Iznosi se unose kao celi brojevi"
     (recorded as the owner's own words: „Iznosi se unose bez tačaka i zareza!"), for what is typed
     confirmed on 10.10.2026. The incident behind it: „3.500" in the price list was quietly
     becoming 3,5 dinars. The form takes no separator in either amount box (`integer` in
     `admin-cena.form.json`), so this is the route's own answer to a request that went round it. */
  theAmountIsNotWhole: 'admin.priceRefused.theAmountIsNotWhole',
  /* A negative amount, or one past what `numeric(10,2)` can hold. Its own sentence and not the
     ceiling's, because the two send an administrator to two different places: this says „that
     number cannot be kept" and that says „that is more than a membership may cost". (It said
     „take a para off it" too until 10.10.2026, when a fraction became its own refusal above:
     PostgreSQL does not refuse 41,125 at all, it ROUNDS it, and the route now refuses every
     fraction before the column is asked.) */
  theAmountIsNotKeptExactly: 'admin.priceRefused.theAmountIsNotKeptExactly',
  theAmountIsMoreThanARowMayCost: 'admin.priceRefused.theAmountIsMoreThanARowMayCost',
  theFeeHasNoDinarPrice: 'admin.priceRefused.theFeeHasNoDinarPrice',
  /* V40's `price_row_free_in_both_or_priced_in_both`, PDL 20b, owner 27.09.2026: a row is free in
     both currencies or priced in both. REACHABLE FROM THIS SCREEN, and the form is no floor under
     it: nought is a perfectly good number in a `min="0"` box, so the two amount boxes cannot ask
     this question between them and the route is the only thing that can. Before V40 the screen
     saved such a row and said nothing, and the 500 arrived later, on somebody else's activation. */
  theRowIsFreeInOneCurrencyOnly: 'admin.priceRefused.theRowIsFreeInOneCurrencyOnly',
  /* PDL P16, owner 16.08.2026: the amount of a season is set until its sale opens. The window of a locked row has nothing
     to press, so this arrives where the sale opened while the window stood open. */
  theReferralIsSettledForTheComingSeason: 'admin.priceRefused.theReferralIsSettled',
  /* The row is no longer the one the window was showing (`seen`). The window says it itself, with the price that stands. */
  thePriceListHasMoved: 'priceWindow.moved',
}

/** What a bare 404 of the route says: the row is gone, or the right is (ADL A8 tells the two apart to nobody). */
export const WHEN_THE_PRICE_IS_GONE: Record<number, string> = { 404: 'priceWindow.away' }
