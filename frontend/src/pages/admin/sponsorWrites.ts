import { clearResourceCache } from '../../data/client'
import { LOCALES } from '../../i18n/config'
import { WHEN_SENDING_A_PICTURE } from '../member/photoWrites'

/**
 * WHAT A SPONSOR IS WRITTEN AS (`SponsorWriteApi.Upsert`), for `POST /api/sponsors` and
 * `PUT /api/sponsors/{id}` alike.
 *
 * <p>The box „Glavni sponzor” travels as a boolean, ticked or not: the route reads a missing box as unticked, and a
 * box that is not sent would be a box this screen cannot untick. <b>The two switches do not travel here at all</b>
 * (owner, PDL 21.12.2026: „prekidač u redu deluje odmah, uz oblačić, i isti klik vraća”, and „novi sponzor nastaje sa
 * oba prekidača isključena”): they are pressed in the row, through their own door (`theSwitchesOf`), and the route
 * leaves them as they stand on a change and writes them off on a new sponsor. The English description travels as it
 * was typed; the route stores nothing where nothing but white space was sent, and that is the English front page
 * showing the Serbian one („ako engleska nije upisana, engleska naslovna pokazuje srpsku", PDL 24.11.2026).
 */
export type Upsert = {
  name: string
  url: string
  descriptionSr: string
  descriptionEn: string
  main: boolean
}

export function upsertFrom(values: Record<string, string | boolean>): Upsert {
  const text = (name: string): string => String(values[name] ?? '')

  return {
    name: text('name'),
    url: text('url'),
    descriptionSr: text('descriptionSr'),
    descriptionEn: text('descriptionEn'),
    main: values.main === true,
  }
}

/** Where one sponsor is changed and deleted. */
export function theSponsor(id: number): string {
  return `/api/sponsors/${String(id)}`
}

/** Where one sponsor's logo is sent and taken down, at once. */
export function theLogoOf(id: number): string {
  return `${theSponsor(id)}/logo`
}

/** Where the two switches of one sponsor are pressed, at once (`SponsorWriteApi.shown`). */
export function theSwitchesOf(id: number): string {
  return `${theSponsor(id)}/shown`
}

/** The switch a press turns: the box „Sponzor dana”, or the strip at the foot of the front page. */
export type Place = 'box' | 'strip'

/**
 * WHAT ONE PRESS OF A SWITCH SENDS: the state the switch is to stand in, and only that switch, so the other is left
 * as it stands and a request sent twice leaves it where the press put it (`SponsorWriteApi.Switches`).
 */
export function aPressOf(place: Place, on: boolean): { inRotation: boolean } | { inStrip: boolean } {
  return place === 'box' ? { inRotation: on } : { inStrip: on }
}

/** Where one sponsor is moved one place earlier or later in the manual order. */
export function theMoveOf(id: number, way: 'up' | 'down'): string {
  return `${theSponsor(id)}/${way}`
}

/**
 * THE SPONSORS HAVE CHANGED, SO EVERY ANSWER OF THEM THIS VISIT HOLDS IS OUT OF DATE: the list of the
 * administration, and the front page in both of its languages.
 *
 * <p>The front page goes too because it reads the same rows (`SponsorApi`): a sponsor entered, ticked into
 * the strip, moved, given a logo or deleted here is a front page that is now wrong, and a reader who goes
 * from this screen to the front page in the same visit would otherwise be drawn the answer from before.
 * Both languages, because the cache keeps one answer per address and the two languages are two addresses
 * (`data/client.ts`, `addressOf`).
 */
export function theSponsorsHaveChanged(): void {
  clearResourceCache('sponsors/all')

  for (const locale of LOCALES) {
    clearResourceCache('sponsors', locale)
  }
}

/**
 * WHAT `SponsorWriteApi` REFUSES, by the names it declares, and the sentence each is answered with.
 *
 * <p>The form refuses an empty name, link or Serbian description, a field over 80 characters and a link
 * that is not `http://` or `https://` before anything is sent (`forms/definitions/admin-sponzor.form.json`);
 * these are answered all the same, because the route decides and the request can still meet a rule the
 * form does not know.
 *
 * <p><b>`theDescriptionIsInCapitals` IS NOT HERE ON PURPOSE.</b> The owner overturned that rule on
 * 24.11.2026, asked which sentence the portal should say for a description in capitals: „Kako napiše neka
 * napiše. Ovo uređuje osoba koja zna šta radi." (PDL, „[OBORENO za velika slova 24.11.2026, vlasnik ...]
 * Portal ne proverava velika slova; ograničenje od 80 znakova ostaje."). So the screen offers no sentence
 * for it and the route has to stop refusing it, which `pages/account/refusals.test.ts` holds until it does.
 */
export const WHEN_WRITING_A_SPONSOR: Record<string, string> = {
  theFormIsNotComplete: 'admin.sponsorSaveRefused.theFormIsNotComplete',
  theNameIsTooLong: 'admin.sponsorSaveRefused.theNameIsTooLong',
  theLinkIsNotALink: 'admin.sponsorSaveRefused.theLinkIsNotALink',
  theDescriptionIsTooLong: 'admin.sponsorSaveRefused.theDescriptionIsTooLong',
}

/**
 * WHAT `SponsorLogoApi` REFUSES, which is what every picture of the portal is refused for and by the
 * same constants (`MePhotoApi`'s three), so it is answered in the same sentences. Not the fourth of
 * those, about the circle: a logo is not cut („Logo se ne seče u krug; čuva se ceo, providnost ostaje"),
 * so no crop is sent and none can be refused.
 */
export const WHEN_SENDING_A_LOGO: Record<string, string> = Object.fromEntries(
  Object.entries(WHEN_SENDING_A_PICTURE).filter(([reason]) => reason !== 'theCropIsNotACircle'),
)

/** What each of the two places draws: the address of the picture in the box of the day and in a tile. */
export type Drawn = { box: string; strip: string }

/**
 * WHAT THE TWO PLACES DRAW NOW, OFF THE ROUTE'S ANSWER (`SponsorLogoApi.Logo`): the cut for each place, or the
 * logo as it was sent where the cut could not be made, which is what the front page then draws too
 * (`SponsorApi`). An answer that names no logo at all leaves the picture that was sent in both, which is what
 * stood here before the cuts existed.
 */
export function drawnIn(body: unknown, sent: string): Drawn {
  const text = (name: string): string | null => {
    const value: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, name) : null

    return typeof value === 'string' ? value : null
  }
  const whole = text('logo') ?? sent

  return { box: text('boxLogo') ?? whole, strip: text('stripLogo') ?? whole }
}
