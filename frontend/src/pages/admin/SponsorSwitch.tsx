import { useI18n } from '../../i18n/useI18n'

/**
 * ONE SWITCH OF A SPONSOR'S ROW: the box „Sponzor dana” or the strip (owner, PDL 24.11.2026, „Zelim prekidace i za
 * rotaciju u boksu i za donju liniju”; 21.12.2026, „prekidač u redu deluje odmah, uz oblačić, i isti klik vraća”).
 *
 * <p><b>The state is never the colour alone</b> (the plan: „stanje ne nosi samo boja: čitač ekrana čuje „Sponzor dana,
 * uključeno”, a na telefonu uz prekidač piše reč”; ADL A7): a button with the role of a switch, whose `aria-checked` a
 * screen reader says, and in a card the word beside it. On a computer the knob stands to the right when it is on.
 *
 * <p><b>A press that is out answers nothing</b>, told off and not switched off, the way every control that cannot act
 * is on this portal: the focus is on it, and `disabled` would drop it to the top of the page. The press is refused in
 * the handler of the screen, off a ref, because the render that says so comes after the press.
 */
export function SponsorSwitch({
  label,
  name,
  on,
  out,
  onPress,
}: {
  /** What the switch is, as the row draws it („Sponzor dana”, „Traka”). */
  label: string
  /** Its name for a reader, which carries the sponsor, so two rows are two switches and not one. */
  name: string
  on: boolean
  /** Whether a press of it is on its way. */
  out: boolean
  onPress: () => void
}) {
  const { t } = useI18n()

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={name}
      aria-disabled={out ? true : undefined}
      className={on ? 'sponsor-switch sponsor-switch--on' : 'sponsor-switch'}
      onClick={onPress}
    >
      <span className="sponsor-switch__track" aria-hidden="true">
        <span className="sponsor-switch__knob" />
      </span>
      <span className="sponsor-switch__label" aria-hidden="true">
        {label}
      </span>
      <span className="sponsor-switch__word" aria-hidden="true">
        {t(on ? 'sponsorTable.on' : 'sponsorTable.off')}
      </span>
    </button>
  )
}
