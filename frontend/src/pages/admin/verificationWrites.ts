import type { RaceKind } from '../../data/types'

/**
 * WHAT THE MODERATOR'S DECISION LOOKS LIKE ON THE WIRE, AND THE ADDRESS IT GOES TO.
 *
 * <p>Its own module rather than a constant beside the screen, which is the arrangement
 * `admin/leagueWrites.ts` and `pages/member/myAccount.ts` already have and the reason they
 * give: `react/only-export-components` asks for it, and a test reading a component file to
 * get at a shape is a test that mounts React to ask a question about an object.
 *
 * <p><b>A `.ts` and never a `.tsx`</b>, for the same reason `leagueWrites.ts` states: what
 * is here is data rather than words on a screen, and the sentences a refusal draws are not
 * here at all (see below).
 *
 * <p><b>WHY THERE IS NO TABLE OF REFUSAL CODES HERE, unlike `leagueWrites.ts`.</b> That
 * file maps each name `LeagueWriteApi` answers with onto a key in the dictionary, because
 * that route refuses BY NAME - `theAddressIsTaken` is a code and no reader could be shown
 * it. `VerificationWriteApi` does the opposite and it is measured, not assumed: its
 * `no(HttpStatus, String)` puts the constant straight into the body
 * (`ResponseEntity.status(status).body(new Refused(reason))`), and every one of those
 * constants is ALREADY A SERBIAN SENTENCE - „Odluka o ovom redu još nije uvedena.", „O
 * stavci je već odlučeno.", „Stavku trenutno drži drugi moderator.", „Uz odbijanje je
 * razlog obavezan.", „Forma nije popunjena.", „Tim sa tim nazivom već postoji.", „Osnivač
 * je već u nekom timu."
 *
 * <p>So there is nothing to map: the screen draws what came back. A table here would be a
 * second home for seven sentences the server already owns, and the copy is the one that
 * gets it wrong the day the server rewords one of them.
 *
 * <p><b>Which is also why `pages/account/ServerSaid.tsx` is NOT reused for this route,
 * and why that file is not touched.</b> Handed a reason its map does not know, it draws
 * `server.refused`, „Zahtev nije prihvaćen ({reason})." That sentence prints a code,
 * which suits a route that answers codes and says nothing useful here: this screen
 * recognises the reason perfectly, because the reason is the answer. Widening that component was weighed and refused - twelve files read it,
 * `admin/EntityEditor.tsx` among them, so a prop added for this one route is a change
 * every admin screen carries. The four sentences are not copied either: they live in
 * `sr.json` under `server.*` and the line that draws them reads those same keys
 * (`PendingQueue.tsx`, `WhatTheServerSaid`).
 */

import type { Crop, WaitingRun } from '../../data/types'
import { asTheColumnHolds } from '../member/photoWrites'

/**
 * WHAT `POST /api/verification/{id}/decision` TAKES, which is
 * `VerificationWriteApi.Answered` and nothing besides.
 *
 * <p><b>`approved` is the whole of the decision and the route refuses a body without it.</b>
 * `VerificationWriteApi.decide` answers 400 „Forma nije popunjena." to
 * `typed.approved() == null`, and it does so only AFTER it has decided the caller may
 * moderate the item at all - the comment there says why in as many words, and the
 * measurement behind it is 21.09.2026 over a real socket: asked the other way round, a
 * plain competitor learnt that an administrative action lives at that address, which is
 * what ADL A8 forbids.
 *
 * <p><b>`reason` travels on an approval too, as the empty string.</b> What the record does
 * with it is `DecidingOnASubmission.reasonAsItGoesIn`'s business and not this file's: the
 * route asks for a reason only when the answer is no, and only on the queues that owe the
 * member one (PDL P22, and the comments queue is the exception). Sent as the empty string
 * rather than left out, because that is what the screen is holding - `Decision.note` is
 * `''` on an approval for the same reason - and a field quietly dropped from the JSON is a
 * field whose absence somebody later has to read a meaning into.
 */
export type Answered = {
  approved: boolean
  reason: string
  /**
   * The key of the picture the card DREW, on a decision about a card that drew one and nowhere
   * else (`VerificationWriteApi.Answered.seenPhotoId`; PDL, 10.10.2026: „Obe odluke o profilnoj
   * slici, odobravanje i odbijanje, važe samo za sliku koju je moderator video").
   *
   * <p>It is `PendingItem.photoId`, the number the queue served with the card, and the card draws
   * its `<img>` from an address that carries the same number (`photoPath`), so what the moderator
   * saw and what he names are one value read once. The route compares it with what the row holds
   * when it takes the row and answers 409 „Slika je promenjena, pogledaj je ponovo." when they
   * differ, for the refusal as much as for the approval. Beside a card that drew no picture the
   * route answers 400, and a card that drew one cannot be decided without it, so it is written by
   * {@link anApprovalOfThePicture} and {@link aRefusalOfThePicture} and by nothing else.
   */
  seenPhotoId?: number
  /**
   * The circle over that picture as the queue served it, beside the key and on the same decisions
   * and no others (`VerificationWriteApi.Answered.seenCrop`). It is `PendingItem.crop`, the three
   * fractions that came with the card, sent back exactly as they arrived.
   *
   * <p>The key alone does not say what the moderator saw: a member can send the same picture with
   * the circle moved, and `MePhotoApi.send` then keeps the key and changes the circle on the row.
   * A decision is only about what the moderator saw (PDL, 10.10.2026), so the route compares both
   * and answers the same 409 for either. <b>The card draws the circle</b> (`CropWindow`, from the same
   * `PendingItem.crop`), so a card read again after such a refusal shows the circle where it now
   * is, which is what „pogledaj je ponovo" asks him to look at (`PendingQueue.tsx`).
   *
   * <p>Written with the key by {@link anApprovalOfThePicture} and {@link aRefusalOfThePicture} and
   * by nothing else: a key without its circle is a form not filled in (400), and so is a circle
   * without its key.
   */
  seenCrop?: Crop
  /**
   * THE MOMENT OF THE RUN THE ROW DREW, on a decision about a run and nowhere else
   * (`VerificationWriteApi.Answered.seenRunSentAt`). It is `WaitingRunFields.runSentAt`, sent back exactly as
   * it arrived. A member may change a run that waits, on the row it waits on, so the key of the row does not
   * say which figures were read: the moment does, and the route answers 409 „Prijava je promenjena, pogledaj
   * je ponovo." where the run has been changed since, for a refusal as much as for an approval.
   */
  seenRunSentAt?: string
  /**
   * THE CIRCLE AS THE MODERATOR LEFT IT, on an approval of a picture whose circle he moved and nowhere
   * else (`VerificationWriteApi.Answered.crop`; owner, 23.11.2026, PDL „Administracija sama podešava krug
   * na članovoj slici": „hoću da mogu da se poigram krugom pre nego što mu je odobrim"). What the
   * approval writes onto the picture in place of the member's circle. <b>Never the print</b>: `seenCrop`
   * stays what the queue served, so a member who moves hers meanwhile still refuses the decision.
   * Left out where he did not move it, and the member's circle is then what is published. Beside a
   * refusal or a card without a picture the route answers 400, so only {@link anApprovalOfThePicture}
   * writes it, and as finely as the column holds (`asTheColumnHolds`).
   */
  crop?: Crop
  /**
   * The words of the text the card DREW, on a decision about a biography and nowhere else
   * (`VerificationWriteApi.Answered.seenText`; PDL P11, 18.10.2026, derived from „isto kao za sliku"
   * and from the owner's answer of 10.10.2026 about the picture: „Odluka moderatora o tekstu važi
   * samo za tekst koji je video").
   *
   * <p>It is `PendingItem.body`, the text the queue served with the card, sent back exactly as it
   * arrived. A new text overwrites the one that waits (the row keeps its key), so the key cannot be
   * the print as it is for a picture: the words are. The route compares them with what the row holds
   * when it takes the row and answers 409 „Tekst je promenjen, pogledaj ga ponovo." when they differ,
   * for the refusal as much as for the approval. Beside a card that is not a biography the route
   * answers 400, and a biography cannot be decided without it, so it is written by
   * {@link anApprovalOfTheText} and {@link aRefusalOfTheText} and by nothing else. The empty string is
   * words and not a field left out.
   */
  seenText?: string
  /**
   * The runner's figures as the moderator sets them, on an approved run and nowhere else
   * (`VerificationWriteApi.Amended`, R1 of the results flows). LEFT OUT means „do not
   * touch": the run is counted at the figures it was sent with (ADL A8, 19.09.2026,
   * „Izostavljeno polje nikad ne sme tiho da promeni vrednost", and the route says which of
   * the two readings its omission has). Beside a refusal, or on another tab, the route
   * answers 400, so it is never sent there: only {@link anApprovalWith} writes it.
   */
  amended?: Amended
  /**
   * The event and the race an approval writes into the calendar, on a run on a race the
   * calendar does not hold (`VerificationWriteApi.NewRace`, R3 of the results flows). Only
   * {@link anApprovalOnANewRace} writes it: the route answers 400 to it beside a refusal, on
   * another tab, or on a run from the calendar.
   */
  newRace?: NewRace
  /**
   * The race of the calendar such a run is counted on instead, by its key
   * (`VerificationWriteApi.Answered.raceId`). Only {@link anApprovalOnTheRace} writes it, and
   * never beside `newRace`: a run is counted on one race.
   */
  raceId?: number
  /**
   * The team as the card shows it, on an approval on the queue of teams and nowhere else
   * (`VerificationWriteApi.TeamAsCorrected`, 23.11.2026). Only {@link anApprovalOfTheTeam} writes it.
   * Left out, the route makes the team as the member sent it.
   */
  team?: { name: string; city: string; country: string; bio: string; link: string }
  /**
   * The words of the team the moderator had in front of him, as the card was served, on a decision about
   * a proposal or a change of a team and nowhere else (`VerificationWriteApi.Answered.seenTeam`,
   * 23.11.2026). A second change of a team is written over the card that waits (PDL P13, [ODLUKA
   * 23.11.2026], „nova zamenjuje staru"), so the route compares these with what the card holds when it
   * takes the card and answers 409 „Izmena tima je promenjena, pogledaj je ponovo." when they differ,
   * for the refusal as much as for the approval. NOT the correction: that is {@link team}, and the
   * two differ exactly when the moderator typed over a box. Written by {@link anApprovalOfTheTeam} and
   * {@link aRefusalOfTheTeam} and by nothing else.
   */
  seenTeam?: { name: string; city: string; country: string; bio: string; link: string }
}

/**
 * THE EVENT AND THE RACE A MODERATOR SETTLES FOR A RUN THE CALENDAR DOES NOT HOLD, under the
 * names `VerificationWriteApi.NewRace` reads.
 *
 * <p><b>All three are asked for, and the route refuses a blank one</b> as a form not filled in:
 * none of them falls back on what the member typed, so the panel that sends this seeds its
 * boxes with the member's words and sends what stands in them. The kind is the moderator's
 * decision and the member's was a hint (PDL P9, 30.08.2026, in the record's wording: „član
 * nagoveštava vrstu, administrator odlučuje").
 */
export type NewRace = { raceName: string; raceKind: RaceKind } & (
  | { eventId: number }
  /* A new event, with the place it stands in (PDL P9, 19.10.2026: „nov događaj traži naziv, datum i
     mesto”); the day is the run's. */
  | { eventName: string; city: string; country: string }
)

/**
 * THE FOUR FIGURES OF A RUN AS THE MODERATOR SETS THEM, under the names
 * `VerificationWriteApi.Amended` reads.
 *
 * <p><b>Each may be left out, and a figure the race fixes always is.</b> The route reads
 * only what the race leaves to the runner (`WhatARaceCarries.figuresOf`), and this screen
 * asks for exactly that and no more (`admin/amendFields.ts`), so what travels is what the
 * moderator was shown. A figure the race leaves to the runner and the amendment leaves out
 * is refused by the route as a form not filled in, which the panel never sends.
 *
 * <p>The time is the SUM of the three boxes it is asked in, added up where every form on
 * this portal adds them (`forms/clock.ts`), because the route keeps seconds.
 */
export type Amended = {
  distanceKm?: number
  ascentM?: number
  descentM?: number
  seconds?: number
}

/**
 * The one address a decision is written at.
 *
 * <p>Built here rather than spelt out at each of the three doors on the screen that send
 * one (approving a card, handing one back, and the sweep), so the three cannot come apart.
 *
 * <p>The identity is the queue item's own, as the portal holds it: a string, because that
 * is what `session/context.ts` keys a `Decision` by and what `PendingItem.id` is. The
 * server's is a `bigserial`; nothing here converts between the two, since an address is
 * text by the time it is one.
 */
export function decisionPath(id: string): string {
  return `/api/verification/${id}/decision`
}

/**
 * The one address a waiting picture is asked for, to the moderator who may decide
 * the row it is standing in.
 *
 * <p>Read rather than written, and kept beside `decisionPath` for the identical
 * reason: a queue card and its picture are two things this screen reads about ONE row,
 * and an address built twice - once here, once where the `<img>` is drawn - is two
 * places that could spell the row's identity differently.
 *
 * <p><b>The row is named by the item's own `id`, and the picture by `photoId` after a
 * question mark.</b> `PhotoApi.waitingOn` takes `verification.id` and looks the picture up
 * FROM it (`join photo p on p.id = v.photo_id where v.id = :id`), and it does not read
 * the query at all: whatever the row holds is what it answers, and a row with no picture
 * is answered 404 by the same route a moderator with no right over it is, which this file
 * has no business telling apart - see `admin/PendingQueue.tsx`'s `WaitingPicture`.
 *
 * <p><b>The number after the question mark is what makes „a new picture is a new
 * address", on the one side of the wire where it was missing.</b> `MePhotoApi` says it of
 * the member's own address (the digest is in it, so a replaced picture is another address
 * and nothing cached can be mistaken for it); the moderator's is addressed by a row that a
 * member's second send leaves as it was, so a card that has been read again with a new
 * `photoId` would have kept drawing the old pixels - the same `src`, the same element, no
 * new request - while the decision it sends names the new picture. That is the one
 * arrangement in which the moderator approves what he has not seen, and the owner closed it
 * on 10.10.2026 (PDL: „Odobrava se samo slika koju je moderator video"). The server's answer
 * to this address is untouched by the number, and a case on that side holds it.
 */
export function photoPath(id: string, photoId: number): string {
  return `/api/verification/${id}/photo?photo=${String(photoId)}`
}

/**
 * Yes.
 *
 * <p><b>Two functions and never one with a flag</b>, because approving and handing work
 * back are two acts rather than one act with a switch on it. The screen presses two
 * different buttons, the route takes two different roads out of
 * `DecidingOnASubmission.decide` (`APPROVE_IT` and `REJECT_IT`), and only one of the two
 * can be refused for having nothing written in it. A single `answered(approved, reason)`
 * would let a caller approve with a reason or refuse without one, and both of those are
 * shapes this portal has no meaning for.
 */
export function anApproval(): Answered {
  return { approved: true, reason: '' }
}

/**
 * Yes, to a team as the card shows it: the name, the town, the country, the description and the
 * link the moderator left there, which may be the member's or his own correction (PDL P13, owner
 * 03.08.2026: „mogu da menjaju ili ne menjaju podatke tima i ako ga prihvate"; 11.08.2026:
 * „odobriti, editovati i odobriti ili odbiti"). The route makes or changes the team out of these and
 * never writes them back over the proposal (`VerificationWriteApi.TeamAsCorrected`).
 */
export function anApprovalOfTheTeam(team: TheWordsOfATeam, seen: TheWordsOfATeam): Answered {
  return {
    approved: true,
    reason: '',
    team: { name: team.name, city: team.city, country: team.country, bio: team.bio, link: team.link },
    seenTeam: { name: seen.name, city: seen.city, country: seen.country, bio: seen.bio, link: seen.link },
  }
}

/** The five things a team is written with, which a card shows and a decision names. */
export type TheWordsOfATeam = { name: string; city: string; country: string; bio: string; link: string }

/**
 * No, to the team this card drew, and here is why.
 *
 * <p>The refusal names the words as the approval does, for the picture's reason: a reason typed about
 * one change would reach the member as the verdict on another otherwise.
 */
export function aRefusalOfTheTeam(reason: string, seen: TheWordsOfATeam): Answered {
  return {
    approved: false,
    reason,
    seenTeam: { name: seen.name, city: seen.city, country: seen.country, bio: seen.bio, link: seen.link },
  }
}

/**
 * Yes, to the words this card drew: one request that names them, so the route can tell a text the
 * moderator read from one a member wrote after he did.
 *
 * <p>Its own function for the reason {@link anApprovalOfThePicture} gives: a card of a biography and
 * a card of anything else are two different things to press on, and an optional argument to
 * {@link anApproval} would let a caller leave the words out of a decision that cannot be taken
 * without them - the route answers a form not filled in - or write them where there is no text.
 */
export function anApprovalOfTheText(seenText: string): Answered {
  return { approved: true, reason: '', seenText }
}

/**
 * Yes, to the picture this card drew and the circle over it: one request that names both, so the
 * route can tell a picture the moderator looked at from one a member sent after he did, and a
 * circle he looked at from one the member moved after.
 *
 * <p>Its own function for the reason {@link anApprovalWith} gives: a card that drew a picture
 * and a card that drew none are two different things to press on, and an optional argument to
 * {@link anApproval} would let a caller leave the number out of a decision that cannot be taken
 * without it - the route answers that a form not filled in - or write it where there is no
 * picture to name.
 */
export function anApprovalOfThePicture(seenPhotoId: number, seenCrop: Crop, moved?: Crop): Answered {
  return moved === undefined
    ? { approved: true, reason: '', seenPhotoId, seenCrop }
    : {
        approved: true,
        reason: '',
        seenPhotoId,
        seenCrop,
        /* As finely as the column holds, for the reason `photoWrites.ts` gives: a slider's floor is
           `240 / shorter edge`, which is a fraction of more places than the route takes. */
        crop: {
          x: Number(asTheColumnHolds(moved.x)),
          y: Number(asTheColumnHolds(moved.y)),
          size: Number(asTheColumnHolds(moved.size)),
        },
      }
}

/**
 * Yes, at these figures in place of the runner's: one request, so there is no moment at
 * which another moderator could read a run half changed, and nothing to undo when the
 * approval is refused.
 *
 * <p>Its own function rather than an argument to {@link anApproval}, for the reason that
 * one and {@link aRefusal} are two: the screen presses two different buttons, and an
 * optional argument would let a caller send `amended` holding nothing, a shape that reads
 * „change" and says „change nothing".
 */
export function anApprovalWith(amended: Amended): Answered {
  return { approved: true, reason: '', amended }
}

/**
 * Yes, on a race this approval makes, with its event, at these figures: one request, so the
 * event, the race, the result and the run pointed at them are written together or not at all
 * (`VerificationWriteApi`, ADL O14).
 *
 * <p>The figures travel all four, because the race is made OF them: what its kind fixes is put
 * on the race, and on a race to a limit the time is its limit (PDL P9, 30.08.2026, in the
 * record's wording: „Na vremenskoj trci van kalendara polja za vreme znače ograničenje trke, ne
 * vreme koje je član istrčao.").
 */
export function anApprovalOnANewRace(newRace: NewRace, amended: Amended): Answered {
  return { approved: true, reason: '', amended, newRace }
}

/**
 * Yes, on this race of the calendar, at these figures: the race answers for what it fixes, so
 * only what it leaves to the runner travels, exactly as {@link anApprovalWith} sends it for a run
 * sent from the calendar.
 */
export function anApprovalOnTheRace(raceId: number, amended: Amended): Answered {
  return { approved: true, reason: '', amended, raceId }
}

/**
 * No, and here is why.
 *
 * <p>The reason is whatever the moderator typed, sent exactly as typed. Where the queue
 * allows an empty one - the comments, deleted rather than returned, where the note is „za
 * moderatore" and not a reason owed to anybody (PDL P22) - the empty string is what
 * travels, and `DecidingOnASubmission` is what decides whether that is allowed. The screen
 * does not ask the question twice: `SendBack` already marks the field optional on that one
 * queue (`queues.ts`, `outcomeFor`), and the route is what settles it.
 */
export function aRefusal(reason: string): Answered {
  return { approved: false, reason }
}

/**
 * No, to the words this card drew, and here is why.
 *
 * <p>The refusal names the words as the approval does, and for the picture's reason (PDL P11,
 * 18.10.2026, derived from 10.10.2026: „I odbijanje slike traži viđenu sliku."): a reason typed about
 * one text reaches the member as the verdict on another otherwise.
 */
export function aRefusalOfTheText(reason: string, seenText: string): Answered {
  return { approved: false, reason, seenText }
}

/**
 * No, to the picture this card drew, and here is why.
 *
 * <p>The refusal names the picture as the approval does, and that is the owner's answer and not
 * symmetry (PDL, 10.10.2026: „I odbijanje slike traži viđenu sliku."): a reason typed about one
 * picture reaches the member as the verdict on another otherwise, and the outcome he turned down
 * was „da otisak traži samo odobravanje (član bi dobio odbijenu sliku koju niko nije pogledao)".
 * Its own function for the reason {@link anApprovalOfThePicture} gives, and it names the circle
 * as that one does.
 */
export function aRefusalOfThePicture(reason: string, seenPhotoId: number, seenCrop: Crop): Answered {
  return { approved: false, reason, seenPhotoId, seenCrop }
}

/**
 * A DECISION ABOUT A RUN, NAMING THE RUN AS IT WAS READ AND THE PICTURE SENT AS ITS PROOF WHERE THE ROW HOLDS ONE.
 *
 * <p>The route asks it of every row that holds a picture, whichever tab it stands in
 * (`VerificationWriteApi.whyThePictureIsNotNamedRight`; PDL, 10.10.2026: „Odobrava se samo slika koju je
 * moderator video", and „I odbijanje slike traži viđenu sliku."), and a run sent with a picture is such a row
 * since 28.11.2026 (owner: „Odradi i sliku kao dokaz uz rezultat"). Its circle is the whole picture, which
 * nothing moves (`ResultWriteApi.queue`), so it is named as the queue served it and never chosen here. The run is
 * named by its moment ({@link Answered.seenRunSentAt}), with a picture or without one.
 *
 * <p><b>One function for every door of the results queue</b> - its own Odobri, the figures set first, the race
 * named first, the refusal and the sweep - so none of them can spell the decision its own way.
 */
export function namingWhatHeSaw(answered: Answered, run: Pick<WaitingRun, 'photoId' | 'crop' | 'runSentAt'>): Answered {
  return {
    ...answered,
    ...(run.photoId === null ? {} : { seenPhotoId: run.photoId, seenCrop: run.crop }),
    ...(run.runSentAt === null ? {} : { seenRunSentAt: run.runSentAt }),
  }
}
