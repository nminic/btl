/**
 * THE SYMBOLS A BUTTON THAT ACTS ON ONE THING CARRIES INSTEAD OF A WORD (owner,
 * 20.10.2026: „nego da budu simboli nalik krstiću, olovci, dva dokumenta i sl.").
 * Which symbol stands for which word the owner chose the same day from the ones
 * offered to him, and the list below is that choice (PDL, „Mapa simbola").
 *
 * A closed set, and every screen names a member of it through this object rather
 * than by a string of its own, so the set is one thing the compiler holds and not
 * eleven spellings scattered through the screens. They are drawn in `app/icons.tsx`
 * (`ActionSymbolIcon`); the names live here, in a module of their own, so that the
 * file of drawings exports drawings only and the editor can refresh it in place. Which word of the dictionary
 * carries which of them is held over the whole portal by
 * `components/actionSymbols.test.ts`.
 *
 * - `pencil`: Izmeni, Izmena, Otvori, Ispravi, and the way from the sheet of a
 *   competition to its form in the administration.
 * - `cross`: Obriši, Brisanje, Izbaci, clearing the photograph in a form,
 *   deleting a comment, refusing an invitation or a request to join a team.
 * - `copy`: two documents, for Kopiranje and for the button that copies a value.
 * - `check`: Odobri, Aktiviraj, Prihvati, Primi u tim.
 * - `back`: Odbij in a queue of things to check, which sends it back to the member
 *   with a reason, and Povuci poziv.
 * - `plus`: Nova trka, on the table of events.
 * - `down` and `up`: Prikaži and Sakrij a card.
 * - `again`: Ispravi i pošalji ponovo.
 * - `envelope`: a letter to a competitor, on his row and on his page (owner, 25.10.2026, PDL „Nova
 *   pozivnica od administracije i rečenica o trkama: odgovori od 25.10.2026": „simbol koverte").
 * - `personPlus`: Pozovi u tim, at the end of the row of the name on a profile (owner, 21.11.2026, PDL
 *   „Zaglavlje profila": „Pozovi u tim” postaje ikonica na kraju reda sa imenom"), the person with the
 *   plus it was drawn as from that day.
 * - `twoPeople`: Pozovi u trkački par, beside it (owner, 22.11.2026, PDL „„Pozovi u trkački par” na
 *   profilu postaje dugme sa simbolom, kao „Pozovi u tim”"): two people side by side, the same size,
 *   since a pair is two members standing as equals. The drawing was not named by the owner; it was
 *   chosen to be told apart from the person with the plus beside it, at a glance.
 * - The shield with a check that „Odobri oslobođenje" carried from 20.10.2026 is gone
 *   with the button: since 22.10.2026 the exemption is granted by ticking the season
 *   in the member's row (PDL, „Red na ekranu članova ima pet kolona"). The arrow of „Storniraj" and
 *   the banknote of „Upiši uplatu" went with the row of the old screen „Članovi" (phase 5d of
 *   „Takmičari", 21.12.2026).
 */
export const SYMBOL = {
  pencil: 'pencil',
  cross: 'cross',
  copy: 'copy',
  check: 'check',
  back: 'back',
  down: 'down',
  up: 'up',
  again: 'again',
  envelope: 'envelope',
  personPlus: 'personPlus',
  twoPeople: 'twoPeople',
  /* „Nova trka” in the column Akcije of the screen „Događaji” (the plan of 20.12.2026: „⎘ Kopiraj događaj · ＋ Nova
     trka · × Obriši događaj”). */
  plus: 'plus',
  /* „Pogledaj na naslovnoj” in the column Akcije of the screen „Sponzori” (the plan of 21.12.2026: „ikonice: Pogledaj na
     naslovnoj, Obriši sponzora”, drawn there as „◫”): a frame with a band along its foot, the front page with its strip. */
  frontPage: 'frontPage',
  /* „Verzije” in the column Akcije of the screen „Statične strane”, for what the text was before, and „Istorija izmena” in the
     same column of the screen „Cenovnik”, for what the price was before (the plans of 23.12.2026): the face of a clock. */
  versions: 'versions',
  /* „Beleške” in the column Akcije of the screen „Takmičari” (27.12.2026): a sheet with two lines written on it. The drawing
     is a choice of this increment, not of the owner. */
  note: 'note',
} as const

export type ActionSymbol = (typeof SYMBOL)[keyof typeof SYMBOL]
