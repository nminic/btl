import { registracija } from '../../forms/definitions'
import type { FormDef, FormValues } from '../../forms/types'

/**
 * THE ADMINISTRATION'S FORM OF A MEMBER'S DATA, AND WHAT OF IT TRAVELS.
 *
 * <p>Owner, 22.10.2026 (PDL, „Red člana, kartica Podaci i strana Podešavanja"): „Dugme Edit otvara
 * popunjenu formu sa svim podacima kao registracionu, samo bez lozinke. Tu admini i moderatori imaju
 * pravo da izmene sve podatke takmičara." So the form IS the registration's, field for field, and not a
 * copy of it: every field below is taken out of `registracija.form.json`, with its label, its length,
 * its row and its group, so the two cannot come to disagree about what a field is.
 *
 * <p><b>What of the registration is left out, and why.</b> The password and its repetition, by the
 * owner's own words („samo bez lozinke"). The statement of health and the parent's consent, because each
 * is a record that something was given at one moment and not a fact about the member: V8 keeps the
 * consent as evidence, and evidence that could be edited would no longer be evidence. And the beginners'
 * category, which has a screen and a route of its own (`MeCategoryWriteApi`) and rules about when it may
 * move; on this card it is a section of its own under the form since 24.11.2026 (`TheMembersCategory.tsx`). Those three are the assistant's reasoning, told to the coordinator as such on 22.10.2026 and
 * taken; they are the same list `MemberDataWriteApiTest` holds the route to.
 *
 * <p><b>The route that reads it is `PUT /api/members/{memberNumber}/data`</b> (PR 633), which takes
 * exactly these names (`MemberDataWriteApi.WHAT_THIS_ROUTE_TAKES`, less `placeId`, which this form never
 * sends: the town is a name and its country here, as on the registration).
 */
export const WHAT_THE_ADMINISTRATION_CORRECTS = [
  'firstName',
  'lastName',
  'fatherName',
  'gender',
  'birthDate',
  'idNumber',
  'email',
  'address',
  'phone',
  'city',
  'shirtSize',
] as const

export type Corrected = (typeof WHAT_THE_ADMINISTRATION_CORRECTS)[number]

/**
 * AND THE BOX FOR THE COMMUNITY ON VIBER, which is a tick and not a text, so it is not among the words above.
 *
 * <p>Owner, 23.11.2026 (PDL, „Tri brze izmene administracije"): „Hoću da u podacima članova vidim status
 * štikliranosti Viber community", on the card „Podaci", „ne samo za čitanje, ako hoću želim da je kao admin i
 * promenim", and „I da menja". The box is the registration's own, beside the telephone, so the telephone asks
 * for a number when it is ticked exactly as it does of the member (`requiredWhenFilled` on the registration's
 * field, and `MemberDataWriteApi` refuses the same with the same sentence).
 */
export const THE_BOX_FOR_VIBER = 'viberCommunity'

/**
 * The registration's own fields, those of them this form draws, in the registration's order.
 *
 * @param withAnAddress whether the member has an account and so an address of post. One with none (a
 *                      member older than the portal, or entered by the league before he took an
 *                      account over) has no box for it: the route refuses an address for him
 *                      (`thereIsNoAccount`), and the registration's box is one that must be filled
 * @param onViber       whether the server holds the member as joined to the community on Viber. Then the
 *                      telephone is still marked as asked, but does NOT stop the press on its own
 *                      (`leftToTheServer` on the card's copy of `requiredWhenFilled`): owner, 23.11.2026 (PDL, „Tri brze izmene administracije"),
 *                      „ekran kaže rečenicu od 20.11.2026", so the press goes to the server, which answers
 *                      an emptied telephone with the 409 of that sentence. The registration and „Moji
 *                      podaci" use the field as written and keep the rule
 */
export function theMembersForm(withAnAddress: boolean, onViber = false): FormDef {
  return {
    ...registracija,
    id: 'podaci-clana',
    /* The button saves a correction, and its word is the one the member's own panel saves with
       („Sačuvaj"), not the registration's „Pošalji prijavu". */
    submitKey: 'account.save',
    fields: registracija.fields
      .filter(
        (one) =>
          (one.name === THE_BOX_FOR_VIBER || WHAT_THE_ADMINISTRATION_CORRECTS.some((name) => name === one.name)) &&
          (withAnAddress || one.name !== 'email'),
      )
      .map((one) => {
        if (one.name !== 'phone' || !onViber || one.requiredWhenFilled === undefined) {
          return one
        }

        /* The star and `aria-required` stay (P36, 20.11.2026: „natpis telefona postaje „Telefon” sa zvezdicom"),
           and the press goes on to the server (`leftToTheServer`). */
        return { ...one, requiredWhenFilled: { ...one.requiredWhenFilled, leftToTheServer: true } }
      }),
  }
}

/**
 * WHAT THE MEMBER HIMSELF SEES OF THE REGISTRATION ON HIS OWN CARD „PODACI" AND ON THE PAGE „MOJI
 * PODACI", in the registration's order, rows and groups.
 *
 * <p>Owner, 06.11.2026 (PDL, „Profil: forma „Podaci" po obliku forme za prijavu"): „Na podacima struktura
 * forme treba da bude kao na formularu za prijavu, dakle ne sve jedno ispod drugog." So, like the
 * administration's form above, the fields are the registration's own and not a copy of them.
 *
 * <p><b>Less than the administration's, and each one left out for a reason that is already written.</b>
 * The address of post, which he changes himself „ali mora da potvrdi novu" (PDL 24.09.2026) and does on the
 * screen of the settings (`pages/member/ChangeAddress.tsx`). And the password, the statements and the category,
 * for the reasons `theMembersForm` gives.
 */
export const WHAT_HE_SEES = [
  'firstName',
  'lastName',
  'fatherName',
  'gender',
  'birthDate',
  'idNumber',
  'address',
  'phone',
  /* The box for the community on Viber, beside the telephone as on the registration (owner, PDL P36,
     20.11.2026: „Isti kvadratić stoji i na strani „Moji podaci”, pa se postojeći članovi sami prijavljuju i
     odjavljuju"). ~~Not on the administration's form above: the wish is his, and its route refuses the name.~~
     On the administration's form too since 23.11.2026 (`THE_BOX_FOR_VIBER`). */
  'viberCommunity',
  'city',
  'shirtSize',
] as const

/**
 * THE FOUR OF THEM HE SEES AND DOES NOT CHANGE (PDL 24.10.2026, owner: „clan ga vidi ali je disabled za
 * menjanje. Moze samo da trazi od admina", and, chosen between offered outcomes with the recommendation,
 * the same for the gender, the date of birth and the father's name). Handed to the form as `fixed`.
 */
export const WHAT_HE_SEES_HELD = ['fatherName', 'gender', 'birthDate', 'idNumber']

/**
 * The registration's fields he sees, those of {@link WHAT_HE_SEES}.
 *
 * @param withADocument whether he gave the number of an identity document. One who gave none sees that
 *                      box held and empty, and it is not asked of him: the star says that „Sačuvaj"
 *                      does not go without it (PDL, 12.08.2026), and he cannot fill a box he does not
 *                      change, so asked, it would refuse every save he makes. The other three are
 *                      never empty (`MyData`)
 */
export function hisOwnForm(withADocument: boolean): FormDef {
  return {
    ...registracija,
    id: 'licni-podaci',
    submitKey: 'account.save',
    fields: registracija.fields
      .filter((one) => WHAT_HE_SEES.some((name) => name === one.name))
      .map((one) => (one.name === 'idNumber' && !withADocument ? { ...one, required: false } : one)),
  }
}

/** What the server says of a member (`MemberDataApi.Data`), as the form reads and compares it. */
export type MembersData = Record<Corrected | 'country', string> & {
  memberNumber: string
  /** Null where he has no account, false while it is not confirmed. */
  emailConfirmed: boolean | null
  /** Whether he asked to join the league's community on Viber (`THE_BOX_FOR_VIBER`). */
  viberCommunity: boolean
}

/**
 * THE ANSWER OF `GET` OR `PUT /api/members/{memberNumber}/data`, or nothing where any of its fields is
 * missing or of a kind the portal does not know. A null of the server's (no telephone, no document, no
 * account) is the empty string the box that holds it holds.
 */
export function membersDataIn(body: unknown): MembersData | null {
  if (typeof body !== 'object' || body === null) {
    return null
  }

  const text = (name: string): string | null => {
    const said: unknown = Reflect.get(body, name)

    if (said === null) {
      return ''
    }

    return typeof said === 'string' ? said : null
  }
  const confirmed: unknown = Reflect.get(body, 'emailConfirmed')
  const viber: unknown = Reflect.get(body, THE_BOX_FOR_VIBER)

  if ((confirmed !== null && typeof confirmed !== 'boolean') || typeof viber !== 'boolean') {
    return null
  }

  const read: Record<Corrected | 'country' | 'memberNumber', string> = {
    memberNumber: '',
    firstName: '',
    lastName: '',
    fatherName: '',
    gender: '',
    birthDate: '',
    idNumber: '',
    email: '',
    address: '',
    phone: '',
    city: '',
    country: '',
    shirtSize: '',
  }

  for (const name of [...WHAT_THE_ADMINISTRATION_CORRECTS, 'country', 'memberNumber'] as const) {
    const value = text(name)

    if (value === null) {
      return null
    }

    read[name] = value
  }

  return { ...read, emailConfirmed: confirmed, viberCommunity: viber }
}

/**
 * WHAT OF THE FORM ACTUALLY CHANGED, WHICH IS THE ONLY THING THAT TRAVELS, the rule of the member's own
 * form (`member/myAccount.ts`, `whatChanged`) for the same route reading: a field left out is left alone
 * (ADL A54), so a save that sent the whole form would rewrite every column and send the member a
 * message naming data nobody touched. Read trimmed, so spaces alone are not a change; an emptied
 * telephone or document number travels as the empty string, which is how the route removes one. The two
 * words of the town travel together or not at all, because the route refuses half a town.
 *
 * @param standing what the server holds, as the form reads it
 * @param values   what the form hands over, in the shape the server reads (a day as yyyy-mm-dd)
 */
export function whatTheAdministrationChanged(
  standing: MembersData,
  values: FormValues,
): Record<string, string | boolean> {
  const changed: Record<string, string | boolean> = {}

  for (const name of [...WHAT_THE_ADMINISTRATION_CORRECTS, 'country'] as const) {
    const value = values[name]

    /* A field the form does not draw is one it says nothing about: the address of post of a member
       with no account (`theMembersForm`). */
    if (value !== undefined && String(value).trim() !== standing[name].trim()) {
      changed[name] = String(value).trim()
    }
  }

  if (Object.hasOwn(changed, 'city') || Object.hasOwn(changed, 'country')) {
    changed.city = String(values.city).trim()
    changed.country = String(values.country).trim()
  }

  /* THE BOX FOR VIBER travels when it moved, as a tick (`MemberDataWriteApi.Correction.viberCommunity`), the
     rule the member's own form keeps for the same box (`member/myAccount.ts`). Only a tick the form holds: a
     form that does not draw it says nothing about it. */
  const ticked = values[THE_BOX_FOR_VIBER]

  if (typeof ticked === 'boolean' && ticked !== standing.viberCommunity) {
    changed[THE_BOX_FOR_VIBER] = ticked
  }

  return changed
}

/**
 * THE REASONS `MemberDataWriteApi` NAMES, each to its sentence. Held to the Java by
 * `pages/account/refusals.test.ts`, in both directions. Four of the eight cannot be reached by this
 * screen as it is drawn (a name the route does not take, an address on a member with no account, a
 * confirmed address, whose box is held) and are answered all the same, because a request can still lose
 * a race against what the screen last read.
 */
export const WHEN_CORRECTING_A_MEMBER: Record<string, string> = {
  notTakenHere: 'memberData.notTakenHere',
  aPairHoldsTheGender: 'memberData.aPairHoldsTheGender',
  aMinorNeedsAConsent: 'memberData.aMinorNeedsAConsent',
  theAddressIsConfirmed: 'memberData.theAddressIsConfirmed',
  thereIsNoAccount: 'memberData.thereIsNoAccount',
  theAddressIsTaken: 'memberData.theAddressIsTaken',
  theAddressIsTheSuperadmins: 'memberData.theAddressIsTheSuperadmins',
  /* The telephone of a member who asked to join the community on Viber, emptied (owner, 20.11.2026, PDL
     P36): the sentence is the owner's choice, word for word. */
  theViberCommunityHoldsThePhone: 'memberData.theViberCommunityHoldsThePhone',
}

/**
 * AND THE ONES IT SHARES WITH THE MEMBER'S OWN ROUTE, which are `MeWriteApi`'s constants and the same
 * sentences the member's own form says (`member/myAccount.ts`), so a box too long is one sentence on the
 * portal. `theFormIsNotComplete` is the one said differently: on this route it also answers a value the
 * form does not offer, which the member's own route never meets.
 */
export const SHARED_WITH_THE_MEMBERS_OWN: Record<string, string> = {
  theFormIsNotComplete: 'memberData.formNotComplete',
  aFieldIsBlank: 'account.fieldIsBlank',
  aFieldIsTooLong: 'account.fieldIsTooLong',
  theTownIsNotSaidOnce: 'account.townNotSaidOnce',
  theTownIsNotKnown: 'account.townNotKnown',
  /* The box for Viber ticked with no telephone (owner, 23.11.2026, the rule derived from PDL P36: „uz istu
     rečenicu „Za Viber zajednicu upišite broj telefona.”"), the words the member's own form says
     (`member/myAccount.ts`). The form says them beside the telephone before anything is sent, so this is met
     only by a request that lost a race against what the screen last read. */
  theViberCommunityNeedsATelephone: 'registration.phoneForViber',
}

/**
 * WHAT STANDS ON A MEMBER'S PROFILE: his picture with its circle and his words, both null where there are
 * none. The shape the public list gives them (`CompetitorApi`), which `GET /api/members/{memberNumber}/data`
 * carries as well since 06.11.2026, for the card of a member the list does not carry (owner, „Vidi i samu
 * sliku").
 */
export type WhatStands = { memberNumber: string; photo: string | null; crop: unknown; bio: string | null }

/** What stands, out of the answer of that route, or nothing where any of it is of a kind the portal does not know. */
export function whatStandsIn(body: unknown): WhatStands | null {
  if (typeof body !== 'object' || body === null) {
    return null
  }

  const memberNumber: unknown = Reflect.get(body, 'memberNumber')
  const photo: unknown = Reflect.get(body, 'photo')
  const bio: unknown = Reflect.get(body, 'bio')

  if (typeof memberNumber !== 'string' || (photo !== null && typeof photo !== 'string') || (bio !== null && typeof bio !== 'string')) {
    return null
  }

  return { memberNumber, photo, crop: Reflect.get(body, 'crop'), bio }
}
