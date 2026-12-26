import { Fragment, useState, type ReactNode } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionButton } from '../../components/ActionButton'
import { Resource } from '../../components/Resource'
import { clearResourceCache } from '../../data/client'
import type { Moderator } from '../../data/types'
import { useModerators } from '../../data/useResource'
import { moderator } from '../../forms/definitions'
import type { FormDef, FormValues } from '../../forms/types'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { recordKey, type Rights } from '../../session/context'
import { useSession } from '../../session/useSession'
import { DeletionSaid } from './DeletionSaid'
import { EntityBar, EntityEditor, RowActions, type Saving } from './EntityEditor'
import { MODERATORS, recordsOf, type Editing, type Overlay } from './entityForms'
import {
  emailIn,
  identityIn,
  invitedFrom,
  renamedFrom,
  ticksIn,
  WHEN_WRITING_A_MODERATOR,
} from './moderatorWrites'
import { allowed, grantedCount, RIGHTS, type Right } from './rights'
import '../member/Member.css'
import './Rights.css'

/**
 * The moderator's own form, without the address - PDL, 26.09.2026, „Izabrao ime da, adresa
 * ne". Modeled on `AdminEvents.tsx`'s own `copyOfEvent`, which narrows a form the same way
 * for the same reason: a save writes the fields the form carries, so what is not asked
 * keeps what the record already had, and `ModeratorWriteApi.change` refuses an address by
 * name regardless of what any form sends - this is one half of never asking, not the only
 * thing standing between a superadmin and that mistake.
 */
const editModerator: FormDef = {
  ...moderator,
  fields: moderator.fields.filter((one) => one.name !== 'email'),
}

/** An overlay holding nothing, which is what this screen starts every visit with
 *  (the name, the address and the existence of a row - see `rightsOverlay` below
 *  for the fourth thing this screen keeps, which this type does not cover). */
const NOTHING_YET: Overlay = { edits: {}, creations: {}, deletions: {} }

/** No right confirmed by the server yet, which is what the boxes start every
 *  visit reading. */
const NO_RIGHTS_YET: Rights = {}

/**
 * Moderators, as an entity among the others, and the boxes that say what each
 * of them may do (PDL P28a, 30.07.2026).
 *
 * **ONE TABLE, SINCE 26.12.2026.** A row is a moderator, and between his name and the two buttons stand seven
 * boxes, one for each section over this one in the menu; a right is a whole section and there are no others
 * (`rights.ts`, and the owner: „Moderatori treba da imaju pune pristupe gornjim sekcijama, tako da je potrebno da
 * imaju ukupno 7 kolona sa pravima”, with the draft: „Kolone jednake širine. Kreni”). Until then the list stood
 * over a second table of twelve boxes in two groups.
 *
 * The superadmin is not a row. He may everything, always, so a row for him would be seven boxes that cannot be
 * unticked, and the sentence under the table says so.
 *
 * This is the one screen a moderator does not reach, and the door on it is
 * fitted by the route table like every other (needs.ts, Guard.tsx). What he
 * alone does is decide what the moderator may (PDL P21). Without that boundary
 * the difference between the two roles is a word in the code, and a moderator
 * standing in front of his own row of boxes is not a moderator being limited by
 * anything.
 *
 * **THIS SCREEN WRITES TO THE SERVER, SINCE B106** (PDL P28c point 2, owner
 * 24.09.2026: „Svi ekrani administracije prestaju da pisu u sesijski sloj i
 * pocinju da zovu rute"). `ModeratorApi`/`ModeratorWriteApi` answer four routes
 * and this screen now uses all four: `POST /api/moderators` makes one and sends
 * him his invitation, `PUT /api/moderators/{id}` replaces his whole row of ticks
 * and nothing besides, `PUT /api/moderators/{id}/name` corrects his name and
 * nothing besides, and `DELETE /api/moderators/{id}` takes his moderatorship away
 * (never his account - see that route's own javadoc). Reading the list already
 * went to the server before this: `useModerators()` has been
 * `GET /api/moderators` since ADL A50, and only the writes below are what changes
 * here.
 *
 * **HIS NAME AND HIS TICKS ARE TWO REQUESTS, SINCE 02.10.2026, AND NEITHER CARRIES
 * THE OTHER.** The owner decided (PDL, „Odluke iz ciscenja nalaza") that
 * correcting a moderator's name sends only the name and the rights are sent
 * separately, so that a correction does not undo what another superadmin ticked
 * since this screen last read the row. Until then both went to the one `PUT`:
 * `saveOne` worked the rights out from the last read of the list plus this
 * visit's ticks and sent them beside the name, and `toggleRight` sent the name
 * beside the ticks, which is the same fault the other way round. `saveOne` now
 * sends the name and `toggleRight` the ticks, each to its own route, and
 * `ModeratorWriteApi` has no statement that lets one write what the other does.
 * **The shape of the two routes is derived reasoning, not the owner's word.**
 *
 * **HIS NAME MAY BE CHANGED HERE, SINCE 26.09.2026; HIS ADDRESS NEVER, AND THAT
 * IS NOT AN OVERSIGHT.** PDL P21 says the superadmin „menja" moderators as well
 * as their rights, and until B106 the session let him try changing both:
 * `EditableCell` on all three columns, and the full form behind „Otvori". Both
 * wrote into the session overlay and neither ever reached the database - the
 * change was lost on the next refresh, which is a screen showing a control that
 * does nothing. The owner then chose, on three offered outcomes, that a mistake in
 * the name is corrected through the portal and the address is not, because the
 * address is what he signs in with (PDL, 26.09.2026). So an existing
 * moderator's row still shows his name as plain text - `AdminLeagues.tsx` keeps
 * its own name the same way, on the very form that changes it - and „Otvori" now
 * opens `editModerator`, the one form on this screen with no field for an
 * address at all. Both `ModeratorWriteApi.change` and `ModeratorWriteApi.rename`
 * refuse a request naming one regardless of what any form sends (their javadoc
 * carries the reason: the address is what a moderator signs in with, and moving
 * it would let whoever changed it read the next password reset link meant for the
 * man who used to hold it), so leaving the field off this form is this screen's
 * own half of never asking, not the only thing standing in the way.
 *
 * A moderator is entered the way the other six entities are, by the one
 * renderer reading one JSON definition - `EntityEditor` with `save` handed in,
 * the same shape `AdminLeagues.tsx` uses. The rights are not on either form on
 * purpose: they are the boxes of the table, and a second place to set them would be a
 * second answer to the same question.
 *
 * **WHAT THIS VISIT HOLDS, ON TOP OF WHAT THE SERVER ANSWERED WITH**, and there
 * are two overlays rather than one: `written` for a made or removed row (the
 * same `Overlay` shape and the same reason `AdminLeagues.tsx` keeps one - a
 * screen that is still mounted never asks its resource again, so nothing here
 * re-reads the moment a write comes back), and `rightsOverlay` beside it for a
 * confirmed tick, because a tick is not a form field: `rights` is not on
 * `MODERATORS.form`, so it cannot travel through `edits`, and it is the same
 * `Rights` shape the boxes used to read out of the session. Both are
 * written only inside the branch that ran because an answer said the write went
 * through, never on the strength of a click alone.
 *
 * **AND THE SESSION IS STILL WRITTEN TO, IN TWO NARROW PLACES, FOR A REASON THAT
 * HAS NOTHING TO DO WITH PERSISTING ANYTHING HERE.** `useMay()`
 * (`pages/admin/rights.ts`) answers what the person AT THE KEYBOARD may do, and
 * it reads `useSession().rights` on purpose: that is what lets the development
 * role switch (`roles/RoleSwitch.tsx`) simulate becoming a named moderator and
 * meet the very limits the superadmin just set, in the same visit, without a
 * server session of his own (`pages/admin/guard.test.tsx`, „carries a tick taken
 * away in the table through to the screen behind it"). The switch reads its own
 * list of moderators once and never again while it is mounted, so the record it
 * hands `become()` is not refreshed by a `PUT` here - what makes the simulation
 * see the change is `session.rights`, not a fresher record. So once a `PUT` is
 * confirmed, this screen also calls `setRight` for every right of that
 * moderator, matching the row the server just confirmed rather than only the one
 * box that was pressed (a full resync, not a single tick, so this screen and the
 * switch cannot read two different rows for the same moderator). The same is
 * true of a confirmed `DELETE`: the switch also reads `deletions.moderators` to
 * stop offering somebody who has been removed (`RoleSwitch.tsx`'s own comment,
 * „a control that reads as revoking access and does not is worse than none"),
 * so this screen calls `remove` once the server has confirmed it, never before
 * and never instead of the real `DELETE`.
 */
export function AdminModerators() {
  const { t } = useI18n()
  const { remove, setRight } = useSession()
  const [editing, setEditing] = useState<Editing | null>(null)

  /**
   * WHICH MODERATOR'S NAME IS BEING CHANGED, KEPT FULLY TYPED RATHER THAN READ
   * OUT OF `editing.record`.
   *
   * `Editing` is shared with six entities that are not moderators, so its
   * `record` is `Record<string, unknown>` - correct for them, and a value ADL
   * A14 would have this screen narrow out of `unknown` for a row that already
   * IS a `Moderator` the moment „Otvori" is pressed. Set beside `editing` in the
   * same press and read only when `editing.mode === 'one'`, so `saveOne` always
   * has a properly typed id to address the name `PUT` at, and a way to tell that
   * `PUT` from the `POST` that makes a new moderator - never `null` there in
   * practice, but `null` while nothing is open or a new moderator is being made,
   * where no such row exists yet. Nothing else of the row is read: the rights
   * are not this save's to send (see the class comment).
   */
  const [editingModerator, setEditingModerator] = useState<Moderator | null>(null)
  const state = useModerators()

  const [written, setWritten] = useState<Overlay>(NOTHING_YET)
  const [rightsOverlay, setRightsOverlay] = useState<Rights>(NO_RIGHTS_YET)

  /** Which moderators have a rights `PUT` still out, so their row of boxes is
   *  held rather than pressed a second time before the first answer is back. */
  const [savingRights, setSavingRights] = useState<ReadonlySet<number>>(new Set())

  /** What just happened, for whoever is not watching the list. */
  const [said, setSaid] = useState('')

  /** Why a deletion did not happen, beside the row it was pressed on. */
  const [refused, setRefused] = useState<{
    id: number
    answer: Exclude<Answer, { got: 'done' }>
  } | null>(null)

  /** Why the last tick of one row did not save, beside that row's own name. */
  const [rightsRefused, setRightsRefused] = useState<{ id: number; node: ReactNode } | null>(null)

  /**
   * THE ONE ROW WHOSE BOXES ARE OPEN UNDER IT, where the table folds (`Rights.css`), and nothing while none is
   * (the approved draft of 26.12.2026, and the one open row of the queue of results, `ReviewQueue.tsx`). One at a time: the arrow
   * of another row opens that row and closes this one, and the open row's own arrow closes it.
   */
  const [unfolded, setUnfolded] = useState<number | null>(null)

  /** The words for an answer that was not „it was done". */
  function saying(answer: Exclude<Answer, { got: 'done' }>) {
    return <ServerSaid answer={answer} refusals={WHEN_WRITING_A_MODERATOR} />
  }

  /**
   * MAKING ONE, WHO SETS HIS OWN PASSWORD THROUGH A LINK THE ROUTE SENDS HIM -
   * OR CORRECTING THE NAME OF ONE WHO ALREADY EXISTS, SINCE 26.09.2026.
   *
   * **Correcting a name is a `PUT` of the name and of nothing else, since
   * 02.10.2026**, to `/api/moderators/{id}/name`: `renamedFrom` carries the two
   * parts and no right, not the rights read off the last list, not this visit's
   * ticks, and not whatever another superadmin has ticked since - so the
   * correction cannot undo any of them. It answers 204 with nothing in it, which
   * is the route's own reasoning and not a decision: what goes into the row
   * afterwards is what was typed, which this screen already holds as `text`, the
   * same shape `AdminLeagues.saveOne` uses for its own `PUT`.
   *
   * **Making one is unchanged from B106.** `POST` answers 201 with `{id,
   * email}` (`ModeratorWriteApi.Made`) and never with a row he can be drawn
   * from otherwise; the two other fields for this visit's own row come off
   * what was typed, exactly as `AdminLeagues.saveOne` reads `text` rather than
   * the answer for everything the answer does not carry. The address is the
   * one exception: read back off the answer rather than off what was typed,
   * because the row folds it to lower case (`WhatAnAddressLooksLike.asItIsStored`)
   * and a screen that echoed the typed spelling would show one the database
   * does not hold the moment the two differ by case.
   */
  async function saveOne(values: FormValues, text: Record<string, string>): Promise<Saving> {
    if (editingModerator !== null) {
      const answer = await askTheServer(
        `/api/moderators/${editingModerator.id}/name`,
        renamedFrom(values),
        'PUT',
      )

      if (answer.got !== 'done') {
        return { said: saying(answer) }
      }

      /* THE NEXT MOUNT READS THE SERVER, not this visit's first answer - the
         same reason the branch below clears its own cache. */
      clearResourceCache('moderators')

      setWritten((was) => ({
        ...was,
        edits: {
          ...was.edits,
          [recordKey(MODERATORS.id, String(editingModerator.id))]: text,
        },
      }))

      return { written: String(editingModerator.id) }
    }

    /* Kept rather than re-read off `text`: `Invited.email` is a plain `string`
       (built once, in `invitedFrom`, with its own fallback for a field the form
       left out), where `text.email` is `string | undefined` under
       `noUncheckedIndexedAccess` and would need a second fallback for a branch
       that can never be taken - `text` always carries every field the form
       declares by the time a submit reaches here (`forms/records.ts`,
       `textFrom`). */
    const typed = invitedFrom(values)
    const answer = await askTheServer('/api/moderators', typed, 'POST')

    if (answer.got !== 'done') {
      return { said: saying(answer) }
    }

    /* THE NEXT MOUNT READS THE SERVER, not this visit's first answer - the same
       reason `AdminLeagues.saveOne` clears its own cache in the same branch. */
    clearResourceCache('moderators')

    const made = identityIn(answer.body)

    if (made === null) {
      return {
        said: (
          <p className="field__error" role="alert">
            {t('admin.moderatorSavedUnseen')}
          </p>
        ),
      }
    }

    setWritten((was) => ({
      ...was,
      creations: {
        ...was.creations,
        [MODERATORS.id]: [
          ...(was.creations[MODERATORS.id] ?? []),
          { id: String(made), values: { ...text, email: emailIn(answer.body) ?? typed.email } },
        ],
      },
    }))

    return { written: String(made) }
  }

  /**
   * AND TAKING HIS MODERATORSHIP AWAY, WHICH IS NOT TAKING HIS ACCOUNT AWAY
   * (`ModeratorWriteApi.remove`). Nothing on this screen asks whether he also
   * races: the route decides what he becomes instead, off `competitor_id`.
   */
  async function deleteOne(moderator: Moderator): Promise<void> {
    const answer = await askTheServer(`/api/moderators/${moderator.id}`, {}, 'DELETE')

    if (answer.got !== 'done') {
      setRefused({ id: moderator.id, answer })
      /* The sentence of an earlier deletion is not about this one (`DeletionSaid.tsx`). */
      setSaid('')

      return
    }

    clearResourceCache('moderators')
    setRefused(null)
    setSaid(t('admin.moderatorGone'))
    setWritten((was) => ({
      ...was,
      /* Out of both stores, for the same reason `AdminLeagues.deleteOne` reads:
         a moderator made during this visit is held as a CREATION, and one that
         was served is filtered out by a DELETION. Written into the second only,
         a just-made row would go on standing and could be pressed again against
         a moderator the server has already forgotten. */
      creations: {
        ...was.creations,
        [MODERATORS.id]: (was.creations[MODERATORS.id] ?? []).filter(
          (one) => one.id !== String(moderator.id),
        ),
      },
      deletions: {
        ...was.deletions,
        [MODERATORS.id]: [...(was.deletions[MODERATORS.id] ?? []), String(moderator.id)],
      },
    }))

    /* SEE THE CLASS COMMENT: the role switch stops offering him only because of
       this, never because the DELETE above happened. */
    remove(MODERATORS.id, String(moderator.id))
  }

  /**
   * CHANGING WHAT ONE MODERATOR MAY DO, ONE BOX AT A TIME BUT THE WHOLE ROW SENT
   * (`ModeratorWriteApi.change`, `PUT`).
   *
   * There is no save button on this screen (`rights.savedAtOnce`), so a box writes the
   * moment it is pressed - but the route takes the whole set a moderator should
   * hold, not the one box that changed (`Ticks.rights`), so what is sent is every
   * right this screen already believes he holds, with the pressed one flipped.
   * Read off `RIGHTS` and `allowed()` rather than off a set kept on the side, so
   * a moderator holding two different rights (the ordinary case) keeps the one that was not pressed: a version of this that
   * tracked only the pressed box would satisfy „rights are kept" while quietly
   * dropping every other one on the next press.
   *
   * <p>**The name does NOT travel with a press, since 02.10.2026.** From 26.09.2026
   * until then `ModeratorWriteApi.change` required it beside the rights, so every
   * press resent the one this screen had on `moderator` - and a press on a screen
   * that was a minute old wrote back a name another superadmin had corrected in the
   * meantime. The name has its own route now (`saveOne`), `change` takes the rights
   * and nothing besides, and a press sends exactly that.
   */
  async function toggleRight(moderator: Moderator, right: string, granted: boolean): Promise<void> {
    const nextRights = RIGHTS.map((one) => one.key).filter((key) =>
      key === right ? granted : allowed(moderator, key, rightsOverlay),
    )

    setSavingRights((was) => new Set(was).add(moderator.id))

    const answer = await askTheServer(
      `/api/moderators/${moderator.id}`,
      { rights: nextRights },
      'PUT',
    )

    setSavingRights((was) => {
      const next = new Set(was)

      next.delete(moderator.id)

      return next
    })

    if (answer.got !== 'done') {
      setRightsRefused({ id: moderator.id, node: saying(answer) })

      return
    }

    /* READ BACK OUT OF THE ANSWER, NOT OUT OF WHAT WAS SENT - the same reason
       `Ticked.rights` gives: the two agree whenever the write worked, and an
       overlay that echoed the request would draw a row nobody had written the
       moment the database refused something this screen thought it asked for. */
    const confirmed = ticksIn(answer.body)

    if (confirmed === null) {
      setRightsRefused({
        id: moderator.id,
        node: (
          <p className="field__error" role="alert">
            {t('admin.moderatorRightsSavedUnseen')}
          </p>
        ),
      })

      return
    }

    clearResourceCache('moderators')
    setRightsRefused(null)
    setRightsOverlay((was) => ({
      ...was,
      [moderator.id]: Object.fromEntries(
        RIGHTS.map((one) => [one.key, confirmed.includes(one.key)]),
      ),
    }))

    /* SEE THE CLASS COMMENT: every right of this moderator, not only the one
       pressed, so the role switch's own simulation cannot read a different row
       than this screen just drew. */
    for (const one of RIGHTS) {
      setRight(String(moderator.id), one.key, confirmed.includes(one.key))
    }
  }

  return (
    <div className="member">
      {/* The name of the screen is in the navigation beside it and in the
          browser tab (owner, 30.07.2026). It stays in the markup so the page
          has a name for anyone who cannot see which entry is marked. */}
      <h1 className="visually-hidden">{t('admin.moderators')}</h1>

      <Resource state={state}>
        {(moderators) => {
          const rows = recordsOf(MODERATORS, moderators, written)

          if (editing !== null) {
            return (
              <EntityEditor
                entity={MODERATORS}
                editing={editing}
                /* NO ADDRESS FIELD WHEN AN EXISTING ROW IS OPEN - see the class
                   comment and `editModerator`'s own. Creating one still asks
                   for all three, since that address is what the invitation is
                   sent to and there is no row yet whose address could move. */
                form={editing.mode === 'one' ? editModerator : undefined}
                save={saveOne}
                onDone={() => {
                  setEditing(null)
                  setEditingModerator(null)
                }}
              />
            )
          }

          return (
            <>
              {/* THE BAR OVER THE LIST: what a box does, and „Nov moderator" at its end (the approved draft). There
                  is no save button anywhere on the screen, so this is the one sentence that says a press writes. */}
              <EntityBar entity={MODERATORS} onNew={() => setEditing({ mode: 'new' })}>
                <p className="moderators-bar__note">{t('rights.savedAtOnce')}</p>
              </EntityBar>

              {/* What the deletion said, DRAWN and not only said (owner, 23.10.2026: the deletion asks and
                  answers as the member's row does, `DeletionSaid.tsx`). */}
              <DeletionSaid said={said} clear={setSaid} />

              {/* ONE TABLE IN TWO SHAPES (the approved draft of 26.12.2026; `Rights.css` says which, where). Where it
                  fits, a row is the moderator, his seven boxes in seven columns of one width, and the pencil and the
                  x. Where it does not, a row is his name, his address, the number of his rights, the two buttons and
                  an arrow, and the arrow opens his seven boxes in his own row (PDL, 30.07.2026: „Na telefonu matrica
                  ne staje, pa se tamo prikazuje po moderator jedan blok sa kućicama jednu ispod druge”).
                  THE BOXES ARE DRAWN ONCE: the sheet lays the same seven cells out in either shape. */}
              <div className="moderators-fit">
                <div className="table-scroll">
                  <table className="table moderators">
                    <caption className="visually-hidden">{t('admin.moderators')}</caption>
                    <thead>
                      <tr>
                        <th scope="col" className="moderators__who">
                          {t('rights.moderator')}
                        </th>
                        {RIGHTS.map((right) => (
                          <th key={right.key} scope="col" className="moderators__right">
                            {t(right.nameKey)}
                          </th>
                        ))}
                        <th scope="col" className="moderators__act">
                          {t('rights.options')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((one) => {
                        const named = `${one.firstName} ${one.lastName}`
                        const granted = grantedCount(one, rightsOverlay)
                        const opened = unfolded === one.id
                        const boxOf = (right: Right) => `moderator-${String(one.id)}-${right.key.replace(':', '-')}`
                        const wrong = [
                          rightsRefused !== null && rightsRefused.id === one.id ? rightsRefused.node : null,
                          refused !== null && refused.id === one.id ? saying(refused.answer) : null,
                        ].filter((said) => said !== null)

                        return (
                          <Fragment key={one.id}>
                            <tr className={opened ? 'moderators__row moderators__row--open' : 'moderators__row'}>
                              {/* Read here, and changed on the form behind the pencil - the same division
                                  `AdminLeagues.tsx` keeps for its own name. The address stays read-only
                                  everywhere: there is no form on this screen, new or open, that ever asks for a
                                  change to one. */}
                              <th scope="row" className="moderators__who">
                                {/* The surname is one piece: it goes to the next line whole and breaks at its hyphen only
                                    when it does not fit even alone (PDL, 20.10.2026: „Imena i nazivi trka se nikad ne
                                    lome usred reči"). */}
                                <span className="moderators__name">
                                  {one.firstName} <span className="moderators__surname">{one.lastName}</span>
                                </span>
                                {/* Where an address does not fit on one line it goes to the next after its „@”, and only a part
                                    that is still too long is broken inside itself (`Rights.css`). */}
                                <span className="moderators__address">
                                  {one.email.slice(0, one.email.indexOf('@') + 1)}
                                  <wbr />
                                  {one.email.slice(one.email.indexOf('@') + 1)}
                                </span>
                                <span className="moderators__count">
                                  {granted === 0 ? t('rights.none') : t('rights.granted', { count: granted })}
                                </span>
                              </th>
                              {RIGHTS.map((right) => (
                                <td key={right.key} id={boxOf(right)} className="moderators__right">
                                  <label className="moderators__box">
                                    {/* Named by the moderator and the section, since a column of boxes all called
                                        „Događaji" is no list of controls. The word beside it, drawn where the heads are
                                        not, is part of that name already and is not said twice. */}
                                    <input
                                      type="checkbox"
                                      className="moderators__input"
                                      checked={allowed(one, right.key, rightsOverlay)}
                                      disabled={savingRights.has(one.id)}
                                      aria-label={t('rights.box', { who: named, right: t(right.nameKey) })}
                                      onChange={(event) => void toggleRight(one, right.key, event.target.checked)}
                                    />
                                    <span className="moderators__word" aria-hidden="true">
                                      {t(right.nameKey)}
                                    </span>
                                  </label>
                                </td>
                              ))}
                              <td className="moderators__act">
                                <div className="moderators__buttons">
                                  <RowActions
                                    entity={MODERATORS}
                                    asks={t('admin.moderatorDeleteAsk')}
                                    asksWith={t('admin.moderatorDeleteNote')}
                                    record={one}
                                    name={named}
                                    onOpen={() => {
                                      setEditingModerator(one)
                                      setEditing({ mode: 'one', record: one })
                                    }}
                                    deleteRecord={() => deleteOne(one)}
                                    /* The sentence of an earlier refusal of THIS row goes when the reader
                                       puts the question away (registry item 311). */
                                    onKeep={() => setRefused((was) => (was !== null && was.id === one.id ? null : was))}
                                  />
                                  {/* THE ARROW AT THE END OF THE ROW, only where the table folds: it opens his boxes in
                                      his own row. Named by the row, so a reader's list of controls tells them apart. */}
                                  <ActionButton
                                    symbol={opened ? SYMBOL.up : SYMBOL.down}
                                    word={t(opened ? 'verification.foldCard' : 'verification.openCard')}
                                    name={t(opened ? 'verification.foldCardNamed' : 'verification.openCardNamed', {
                                      name: named,
                                    })}
                                    className="button button--secondary moderators__toggle"
                                    aria-expanded={opened}
                                    aria-controls={RIGHTS.map(boxOf).join(' ')}
                                    onClick={() => {
                                      setUnfolded(opened ? null : one.id)
                                    }}
                                  />
                                </div>
                              </td>
                            </tr>
                            {/* Why his last tick was not kept, or his deletion not done, under his row and as wide as the
                                table: a sentence in the column of the two buttons would be a word on a line. */}
                            {wrong.length > 0 && (
                              <tr className="moderators__said">
                                <td colSpan={RIGHTS.length + 2}>
                                  {wrong.map((said, at) => (
                                    <Fragment key={at}>{said}</Fragment>
                                  ))}
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <p className="moderators-note">{t('rights.superadminNote')}</p>
</>
          )
        }}
      </Resource>
    </div>
  )
}
