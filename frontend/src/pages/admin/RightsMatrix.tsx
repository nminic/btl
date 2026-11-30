import type { ReactNode } from 'react'
import type { Moderator } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import type { Rights } from '../../session/context'
import { allowed, GROUP_STARTS, RIGHT_GROUPS, RIGHTS, type Right } from './rights'
import './Rights.css'

/**
 * What each moderator may do, a box at a time (PDL P28a, 30.07.2026: „Prava se zadaju kućicama u tabeli: red je
 * moderator, kolone su prava."), drawn in the two places the approved draft `06-moderatori` puts it (owner,
 * 28.11.2026, „Ekrani su odobreni i gradnja kreće"):
 *
 * - **`RightsMatrix`, the table, from 1000px.** A row is a moderator and a column is a right, in two groups:
 *   editing an entity and deciding in a queue. The headings are written across, as the draft draws them, and
 *   the table stands in a box of its own, so where the text is enlarged it scrolls in that box and never takes
 *   the page sideways with it (the same decision, „Na širem ekranu matrica skroluje unutar svoje kutije kad je
 *   tekst uvećan", 13.08.2026).
 * - **`RightsOfOne`, the boxes of one moderator, below 1000px**, in his own row of the list once its arrow is
 *   pressed: „Na telefonu matrica ne staje, pa se tamo prikazuje po moderator jedan blok sa kućicama jednu ispod
 *   druge (P24)." Two groups, each a `fieldset` with its short name („Uređivanje", „Odlučivanje"), and from 560px
 *   the two groups side by side.
 *
 * **The two are never both in the page for a reader.** Which one is drawn is the width's: the section of the
 * matrix is not drawn below 1000px and the open row's boxes are not drawn from it (`Rights.css`), and a box that
 * is not drawn is not in the accessibility tree either. And the boxes of a row exist only while that row is open
 * (`AdminModerators.tsx`), so the closed list carries one box per right and moderator, the matrix's.
 *
 * **The superadmin is not a row.** He may everything, always, so a row for him would be twelve boxes that cannot
 * be unticked and a lie about where the limit is (PDL P21); the screen says so in words beside both shapes.
 *
 * **NEITHER WRITES ANYTHING ITSELF** (B106). `AdminModerators.tsx` owns the write, `PUT /api/moderators/{id}`:
 * `rights` is the overlay of what the server has confirmed, `busy` says which rows have a request still out,
 * and `onToggle` is asked rather than told. Both shapes read the same `allowed()` off the same two sources, so a
 * box pressed in one is the box drawn ticked in the other.
 *
 * **The name of a box is the whole of what it does, for whom** („Ana Jovanović, uređivanje događaja"). A screen
 * reader does not read the column heading and the row heading for you when you land on a checkbox, so a box
 * called „Događaji" is twelve boxes called „Događaji". The words beside a box in an open row are the same words
 * as in its name, so they are hidden from a reader, who hears them in the name already (WCAG 2.5.3).
 */
type Shared = {
  /** What this visit has had CONFIRMED by the server, on top of what each moderator's own record carries. */
  rights: Rights
  /**
   * Which moderators have a `PUT` still out, by id. Every box of that moderator is disabled while it is out, in
   * both shapes: there is no save button, so a second box pressed before the first answer comes back would
   * compute its own next set off the same not-yet-confirmed row, and whichever answer lands last would undo
   * the other.
   */
  busy: ReadonlySet<number>
  onToggle: (moderator: Moderator, right: string, granted: boolean) => void
}

/** One box: the whole name for a reader, and the words beside it where the shape draws any. */
function Box({
  moderator,
  right,
  rights,
  busy,
  onToggle,
  words,
}: Shared & { moderator: Moderator; right: Right; words: boolean }) {
  const { t } = useI18n()
  const who = `${moderator.firstName} ${moderator.lastName}`

  return (
    <label className="rights__box">
      <input
        type="checkbox"
        className="rights__input"
        checked={allowed(moderator, right.key, rights)}
        disabled={busy.has(moderator.id)}
        aria-label={t('rights.box', { who, action: t(right.actionKey) })}
        onChange={(event) => onToggle(moderator, right.key, event.target.checked)}
      />
      {words && (
        <span className="rights__words" aria-hidden="true">
          {t(right.actionKey)}
        </span>
      )}
    </label>
  )
}

export function RightsMatrix({
  moderators,
  rights,
  busy,
  onToggle,
  refusal,
}: Shared & {
  moderators: Moderator[]
  /**
   * Why one moderator's last tick did not save, beside his own row, or `null` where nothing is refused.
   * Required rather than defaulted: this component has one caller, which always has one of the two to hand.
   */
  refusal: { id: number; node: ReactNode } | null
}) {
  const { t } = useI18n()

  return (
    <div className="rights-wrap table-scroll">
      <table className="rights">
        <caption className="visually-hidden">{t('rights.title')}</caption>
        <thead>
          <tr>
            <th scope="col" rowSpan={2} className="rights__corner">
              {t('rights.moderator')}
            </th>
            {RIGHT_GROUPS.map((group) => (
              <th
                key={group.id}
                scope="colgroup"
                colSpan={group.rights.length}
                className="rights__group"
              >
                {t(group.headingKey)}
              </th>
            ))}
          </tr>
          <tr>
            {RIGHTS.map((right) => (
              <th
                key={right.key}
                scope="col"
                className={
                  GROUP_STARTS.has(right.key) ? 'rights__column rights__column--group' : 'rights__column'
                }
              >
                {t(right.nameKey)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {moderators.map((one) => {
            const who = `${one.firstName} ${one.lastName}`

            return (
              <tr key={one.id} className="rights__row">
                <th scope="row" className="rights__who">
                  {/* Cut at its end where the column is narrower than a name, and whole in its title: the whole
                      name stands in the list right above, and in the name of every box of the row. */}
                  <span className="rights__name" title={who}>
                    {who}
                  </span>
                  {refusal !== null && refusal.id === one.id && refusal.node}
                </th>

                {RIGHTS.map((right) => (
                  <td
                    key={right.key}
                    className={
                      GROUP_STARTS.has(right.key) ? 'rights__cell rights__cell--group' : 'rights__cell'
                    }
                  >
                    <Box
                      moderator={one}
                      right={right}
                      rights={rights}
                      busy={busy}
                      onToggle={onToggle}
                      words={false}
                    />
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/**
 * THE BOXES OF ONE MODERATOR, in his open row below 1000px: the two groups, each under its short name, one box
 * under another, and the words of each box beside it.
 */
export function RightsOfOne({
  moderator,
  rights,
  busy,
  onToggle,
  refusal,
}: Shared & {
  moderator: Moderator
  /** Why his last tick did not save, said here too, since the matrix that says it from 1000px is not drawn. */
  refusal: ReactNode
}) {
  const { t } = useI18n()

  return (
    <div className="rights-one">
      {RIGHT_GROUPS.map((group) => (
        <fieldset key={group.id} className="rights-one__group">
          <legend className="rights-one__legend">{t(group.legendKey)}</legend>
          {group.rights.map((right) => (
            <Box
              key={right.key}
              moderator={moderator}
              right={right}
              rights={rights}
              busy={busy}
              onToggle={onToggle}
              words
            />
          ))}
        </fieldset>
      ))}
      {refusal}
    </div>
  )
}
