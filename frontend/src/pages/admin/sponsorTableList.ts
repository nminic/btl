import type { SponsorEntered } from '../../data/types'
import type { TwoLinesColumn } from '../../components/TwoLines'
import { SPONSORS } from './entityForms'

/** The columns of the screen „Sponzori”, in the order the plan draws them (plan v1 of 21.12.2026, „Predlog: kolone”). */
export type SponsorColumn = 'sponsor' | 'logo' | 'description' | 'frontPage' | 'order' | 'actions'

/**
 * THE SIX COLUMNS AND THE SHARE OF THE TABLE EACH TAKES. The plan: „Na 1366 px tabela dobija oko 86 px, i višak ide
 * svim kolonama ravnomerno. Ništa se ne seli”, which is what a width in per cent does. The numbers are measured on the
 * longest words of both languages at 1280 px (`geometry/sponsors.geometry.ts`), not reasoned.
 */
export function sponsorColumns(): (Omit<TwoLinesColumn, 'head'> & { key: SponsorColumn })[] {
  return [
    { key: 'sponsor', width: 22 },
    { key: 'logo', width: 20 },
    { key: 'description', width: 16 },
    { key: 'frontPage', width: 19 },
    { key: 'order', width: 14 },
    { key: 'actions', width: 9 },
  ]
}

/**
 * THE CEILING ON A DESCRIPTION, read off the form whose rule it is (`admin-sponzor.form.json`, „Opis sponzora sme da
 * ima do 200 znakova”, owner 20.12.2026), so the row that counts against it and the form that refuses past it are one
 * number.
 */
export const DESCRIPTION_AT_MOST: number = SPONSORS.form.fields.find((one) => one.name === 'descriptionSr')?.maxLength ?? 200

/**
 * HOW MANY LETTERS A TEXT HAS, as a reader counts them and as the route counts them (`SponsorWriteApi.length`, one per
 * code point): „č” is one, as „c” is. Nothing is none.
 */
export function lettersIn(text: string | null): number {
  return text === null ? 0 : Array.from(text.trim()).length
}

/**
 * THE DOMAIN OF THE SPONSOR'S PAGE, „samo radi prepoznavanja” (the plan; on the front page it is never written out,
 * owner 18.11.2026): the host of the link without a leading „www.”, or the link as it was entered where it is not one
 * a browser can read.
 */
export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** A sponsor switched on for a place it cannot be drawn in, because it has no logo. */
export type Unseen = { sponsor: SponsorEntered; box: boolean; strip: boolean }

/**
 * WHAT A VISITOR SEES ON THE FRONT PAGE NOW, counted the way the front page is drawn and not the way the switches stand
 * (the plan, „Rečenica iznad tabele”: „Broje se samo sponzori koji su uključeni i imaju logo, jer samo takvi izlaze na
 * naslovnu”). The front page is answered by `SponsorApi`, which joins the logo, so a sponsor with no logo is in neither
 * the box nor the strip whatever its switches say; the ones that are switched on without one are named, so the
 * sentence never counts somebody the reader thinks he has put there.
 *
 * @param box    how many take their turn in the box „Sponzor dana”
 * @param strip  how many stand in the strip
 * @param main   the main sponsor, or none
 * @param unseen the sponsors switched on with no logo, in the order of the list
 */
export type FrontPageNow = { box: number; strip: number; main: SponsorEntered | null; unseen: Unseen[] }

export function onTheFrontPage(sponsors: readonly SponsorEntered[]): FrontPageNow {
  const drawn = sponsors.filter((one) => one.logo !== null)

  return {
    box: drawn.filter((one) => one.inRotation).length,
    strip: drawn.filter((one) => one.inStrip).length,
    /* THE MAIN ONE IS NAMED ONLY WHERE A VISITOR SEES IT (owner, 21.12.2026: „Rečenica iznad tabele imenuje glavnog
       sponzora samo kad ga posetilac vidi (uključen i sa logom), isto kao što broji ostale.”): the same `drawn`
       the counts above are taken from, switched on in the box or in the strip. */
    main: drawn.find((one) => one.main && (one.inRotation || one.inStrip)) ?? null,
    unseen: sponsors
      .filter((one) => needsALogo(one))
      .map((one) => ({ sponsor: one, box: one.inRotation, strip: one.inStrip })),
  }
}

/**
 * WHETHER THE ROW ASKS FOR SOMETHING: a sponsor switched on with no logo (the plan, „Sponzor uključen bez loga”:
 * „Narandžasta crta uz red, radnja Dodaj logo”). A sponsor switched off with no logo asks nothing; it is one being
 * prepared, and its „Dodaj logo” is grey.
 */
export function needsALogo(sponsor: SponsorEntered): boolean {
  return sponsor.logo === null && (sponsor.inRotation || sponsor.inStrip)
}
