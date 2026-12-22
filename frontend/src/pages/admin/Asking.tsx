import { Prompt } from '../../components/Prompt'
import type { MembershipDue } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import type { Question, Sending } from './activation'

/**
 * THE QUESTION ITSELF, in the owner's own words and with his own buttons.
 *
 * <p>Split out from the window because the window is about controls and this is about which of three
 * questions is being put. One of the three offers a choice of ground and two are a yes or no, and
 * `components/Prompt` takes both shapes.
 *
 * <p><b>IT CHOOSES BETWEEN BODIES AND NEVER BUILDS ONE, which is what changed on 28.09.2026.</b>
 * Every request its question could send arrives already made, on the {@link Question} it is
 * handed; this file decides which button carries which of them and what the words on it are. So
 * „which number out of the row goes into which field of the request" is not a question that can be
 * answered wrongly here, because it is not answered here at all.
 *
 * <p><b>The word „pocasno" appears nowhere, and that is a decision rather than a choice of
 * phrasing.</b> The owner used it three times while dictating, and the Statute of 17.08.2026
 * forbade it outright; the portal's name for the thing is „oslobodjenje od clanarine". All
 * three of his prompts are written with that word.
 */
export function Asking({
  one,
  season,
  what,
  inHisCurrency,
  onChoose,
  onDecline,
  working,
}: {
  one: MembershipDue
  season: number
  /** One of the three presses that put a question, with the request each answer sends already on
   *  it. See `activation.ts#Question` for why that is a type and not a comment. */
  what: Question
  inHisCurrency: (amount: number) => string
  onChoose: (what: Sending) => void
  onDecline: () => void
  /** Whether the request one of the answers started is still out with the server. */
  working: boolean
}) {
  const { t } = useI18n()

  const whose = `${one.firstName} ${one.lastName}`
  /* THE PORTAL'S OWN SENTENCE FOR A REQUEST THAT IS OUT, and not a new one: `results.sending` is
     read by the two forms that send a result, and four other keys carry the same words. Handed to
     the sheet as text because the sheet draws none of its own. */
  const workingSays = working ? t('results.sending') : undefined

  if (what.press === 'asksAboutTheGround') {
    return (
      <Prompt
        title={t('verification.askGround', { whose, season })}
        choices={[
          {
            label: t('verification.grantExemption'),
            onChoose: () => onChoose(what.freeOfTheFee),
          },
          {
            /* ONE GROUND AND TWO LABELS, which is the owner's grid and the server's own word for
               it: cases 4 and 5 both send `balance` and differ in what the button says. The
               server works out how much comes off the book, so the screen never sends an
               amount. */
            label: what.covers
              ? t('verification.grantFromBalance')
              : t('verification.grantReducedFromBalance'),
            onChoose: () => onChoose(what.onTheBalance),
          },
        ]}
        decline={t('review.cancel')}
        onDecline={onDecline}
        working={workingSays}
      >
        {/* THE FEE AND NOT THE EXPECTED AMOUNT, which is the owner's choice of 10.10.2026 among the
            outcomes put to him (PDL, the entry „Odgovori na pitanja skupljena dok je bio odsutan",
            item „Članstvo i uplate": „prompt „Odobri iz balansa" pokazuje članarinu umesto
            očekivanog iznosa"). Nothing is being sent when this question is put, a balance pays the
            fee and never the processing charge, and the sentence beside „Balans" names the number the
            balance is measured against: „Članarina: 40 EUR" over „Balans: 41 EUR" says why the second
            button reads „Odobri iz balansa" where „Očekivan iznos: 43 EUR" over the same balance
            made it look like a fault. The other prompts of this file draw the expected amount
            still: the owner's choice was about this prompt, and nothing else was put to him. */}
        <p>{t('verification.askGroundFee', { amount: inHisCurrency(one.price) })}</p>
        <p>{t('verification.askGroundBalance', { amount: inHisCurrency(one.balance) })}</p>
      </Prompt>
    )
  }

  /**
   * HIS CASES 3 AND 3b, IN HIS OWN WORDS: „Prihvatam umanjen ukupan iznos? Da / Ne".
   *
   * <p><b>Drawn since 28.09.2026, and it is the question this file was written around the absence
   * of.</b> What stood here said it „is reached only with an amount typed, and no route takes an
   * amount... so its „Da" would have nowhere to go". `POST /api/payments` takes one, so it does.
   *
   * <p><b>ONE QUESTION FOR BOTH OF HIS ROWS, which is his own table rather than an economy</b>: 3
   * and 3b share a cell („isti prompt"). 3 is the box ticked with the balance spent to the last
   * and 3b is the box cleared, and what the moderator is being asked is the same either way.
   *
   * <p><b>What is missing is NAMED, and that is the whole reason this is a question and not a
   * warning.</b> He is accepting a total short of the price, so the number he needs is how short,
   * and it is in his own money like every other number on the row.
   */
  if (what.press === 'asksAboutTheShortfall') {
    return (
      <Prompt
        title={t('verification.askShortfall')}
        choices={[{ label: t('admin.yes'), onChoose: () => onChoose(what.sending) }]}
        decline={t('admin.no')}
        onDecline={onDecline}
        working={workingSays}
      >
        <p>{t('verification.askExemptionWhose', { whose, season })}</p>
        <p>{t('verification.askGroundExpected', { amount: inHisCurrency(one.expected) })}</p>
        <p>{t('verification.askShortfallShort', { amount: inHisCurrency(what.short) })}</p>
      </Prompt>
    )
  }

  /* CASE 6, in his own words - „Odobri oslobodjenje od clanarine? Da / Ne" - and with it the
     state his grid does not name: the box ticked over an empty book. */
  return (
    <Prompt
      title={t('verification.askExemption')}
      choices={[{ label: t('admin.yes'), onChoose: () => onChoose(what.freeOfTheFee) }]}
      decline={t('admin.no')}
      onDecline={onDecline}
      working={workingSays}
    >
      <p>{t('verification.askExemptionWhose', { whose, season })}</p>
      <p>{t('verification.askGroundExpected', { amount: inHisCurrency(one.expected) })}</p>
    </Prompt>
  )
}
