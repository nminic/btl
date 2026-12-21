import { useEffect, useState } from 'react'
import { Prompt } from '../../components/Prompt'
import { Resource } from '../../components/Resource'
import type { SponsorEntered } from '../../data/types'
import { useSponsors } from '../../data/useResource'
import { AskedLabel } from '../../forms/AskedLabel'
import type { FormValues } from '../../forms/types'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { Sponsor, SponsorStrip } from '../home/Sponsor'
import { EntityEditor, type Saving } from './EntityEditor'
import { SPONSORS, type Editing } from './entityForms'
import { identityIn } from './leagueWrites'
import { SponsorLogo, THE_TYPES_OFFERED } from './SponsorLogo'
import type { Unseen } from './sponsorTableList'
import { theLogoOf, theSponsor, theSponsorsHaveChanged, upsertFrom, WHEN_SENDING_A_LOGO, WHEN_WRITING_A_SPONSOR } from './sponsorWrites'

/**
 * „PODACI SPONZORA” AND „NOVI SPONZOR” (the plan, „Prozori”), over the table: the administration's form of a sponsor,
 * the old screen's own (`EntityEditor` over `admin-sponzor.form.json`), in a window, the way the screen „Timovi” puts
 * the form of a team in one (`TeamTable.tsx`, `TeamData`). The rules of every field are the form's, so the window and
 * the row that counts against them read one number.
 *
 * <p><b>„Glavni sponzor” is ticked here and not in the row</b>, because it moves another sponsor (the plan: „Oznaka se
 * menja u prozoru Podaci sponzora, a ne u redu, jer pogađa i drugog sponzora: prozor to kaže rečenicom pre čuvanja”).
 *
 * <p><b>A NEW SPONSOR AND ITS LOGO ARE ONE WINDOW AND ONE „SAČUVAJ”</b> (owner, 21.12.2026, (2): „novi sponzor i logo u
 * jednom prozoru, jedno „Sačuvaj” (ako logo ne prođe, sponzor ostaje sačuvan i prozor to kaže)”): the sponsor is
 * written first, because the logo is sent to its address, and then the logo. [IZVEDENO 21.12.2026, my reasoning] Where
 * the logo is refused the window becomes the window of that sponsor's logo, saying that the sponsor is saved and the
 * logo is not, and why: a second „Sačuvaj” in the form would enter the same sponsor twice. It is entered switched off,
 * which the window says before the press (owner, (3)), and the route holds whatever the request carries.
 */
export function SponsorData({
  sponsor,
  sponsors,
  at,
  onSaved,
  onLogoRefused,
  onClose,
}: {
  sponsor: SponsorEntered | null
  sponsors: readonly SponsorEntered[]
  /** The field the cursor starts in, where the window was opened off the column „Opis”. */
  at?: 'descriptionSr' | 'descriptionEn'
  onSaved: (name: string) => void
  onLogoRefused: (sponsor: SponsorEntered, refused: Exclude<Answer, { got: 'done' }>) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const [picked, setPicked] = useState<File | null>(null)
  const editing: Editing = sponsor === null ? { mode: 'new' } : { mode: 'one', record: sponsor }
  const otherMain = sponsors.find((one) => one.main && one.id !== sponsor?.id)

  /* THE CURSOR IN THE DESCRIPTION IT WAS OPENED FROM (the plan: „otvara Podaci sponzora, kursor u tom polju”). The window
     puts the focus on its heading as it opens (`Prompt`), and its effect runs before this one, its parent's, so this is
     the last word; opened off the name, the heading keeps it. */
  useEffect(() => {
    if (at !== undefined) {
      document.getElementById(`field-${at}`)?.focus()
    }
  }, [at])

  async function save(values: FormValues): Promise<Saving> {
    const typed = upsertFrom(values)
    const answer = await askTheServer(sponsor === null ? '/api/sponsors' : theSponsor(sponsor.id), typed, sponsor === null ? 'POST' : 'PUT')

    if (answer.got !== 'done') {
      return { said: <ServerSaid answer={answer} refusals={WHEN_WRITING_A_SPONSOR} /> }
    }

    theSponsorsHaveChanged()

    if (sponsor !== null) {
      onSaved(typed.name.trim())

      return { written: String(sponsor.id) }
    }

    /* The write happened and the answer did not say under which id, so there is no address for the logo of the new
       sponsor: the truth, and nothing drawn (the sentence the old screen said). */
    const made = identityIn(answer.body)

    if (made === null) {
      return {
        said: (
          <p className="field__error" role="alert">
            {t('admin.sponsorSavedUnseen')}
          </p>
        ),
      }
    }

    if (picked !== null) {
      const body = new FormData()

      body.append('picture', picked)

      const sent = await askTheServer(theLogoOf(made), body)

      if (sent.got !== 'done') {
        onLogoRefused(
          {
            id: made,
            name: typed.name.trim(),
            url: typed.url.trim(),
            descriptionSr: typed.descriptionSr.trim(),
            descriptionEn: typed.descriptionEn.trim() === '' ? null : typed.descriptionEn.trim(),
            main: typed.main,
            inRotation: false,
            inStrip: false,
            position: 0,
            logo: null,
            boxLogo: null,
            stripLogo: null,
          },
          sent,
        )

        return { written: String(made) }
      }

      theSponsorsHaveChanged()
    }

    onSaved(typed.name.trim())

    return { written: String(made) }
  }

  return (
    <Prompt
      title={sponsor === null ? t('sponsorTable.newSponsor') : t('sponsorTable.dataTitle', { name: sponsor.name })}
      choices={[]}
      decline={t('sponsorTable.close')}
      onDecline={onClose}
    >
      <EntityEditor
        entity={SPONSORS}
        editing={editing}
        openAt={at}
        save={save}
        beneath={() => (
          <>
            {sponsor?.main !== true && (
              <p className="member__note sponsor-table__main-note">
                {otherMain === undefined ? t('sponsorTable.mainAlone') : t('sponsorTable.mainTakesOver', { old: otherMain.name })}
              </p>
            )}
            {sponsor === null && (
              <>
                <div className="rankings__field rankings__field--wide">
                  <AskedLabel id="sponsor-new-logo" asked={false} unmarked>
                    {t('sponsorTable.logoField')}
                  </AskedLabel>
                  <input
                    id="sponsor-new-logo"
                    type="file"
                    accept={THE_TYPES_OFFERED}
                    onChange={(event) => setPicked(event.target.files?.[0] ?? null)}
                  />
                </div>
                <p className="member__note">{t('sponsorTable.startsOff')}</p>
              </>
            )}
          </>
        )}
        onDone={onClose}
      />
    </Prompt>
  )
}

/**
 * „LOGO SPONZORA” (the plan: „Blok „Logo sponzora” ispod forme → Prozor Logo sponzora, iz kolone Logo”): the old
 * screen's own box (`SponsorLogo`), with its preview on the dark ground, its „Sačuvaj logo” and „Ukloni logo” and the
 * rule of the sentence when both switches are off (owner, 24.11.2026), in a window over the table.
 *
 * <p>Opened after the logo of a new sponsor was refused, it says so first: the sponsor is saved, the logo is not, and the
 * route's reason (owner, 21.12.2026, (2)).
 */
export function SponsorLogoWindow({
  sponsor,
  refused,
  onClose,
}: {
  sponsor: SponsorEntered
  refused?: Exclude<Answer, { got: 'done' }>
  onClose: () => void
}) {
  const { t } = useI18n()

  return (
    <Prompt title={t('sponsorTable.logoNamed', { name: sponsor.name })} choices={[]} decline={t('sponsorTable.close')} onDecline={onClose}>
      {refused !== undefined && (
        <div role="alert">
          <p className="field__error">{t('sponsorTable.savedLogoNot', { name: sponsor.name })}</p>
          <ServerSaid answer={refused} refusals={WHEN_SENDING_A_LOGO} />
        </div>
      )}
      <SponsorLogo key={sponsor.id} sponsor={sponsor} />
    </Prompt>
  )
}

/**
 * „NA NASLOVNOJ DANAS” (owner, 21.12.2026, (5): „ikonica „Pogledaj na naslovnoj” otvara pregled boksa i trake kakvi su
 * danas”): the box „Sponzor dana” and the strip, drawn by the front page's own components out of the front page's own
 * answer (`GET /api/sponsors`, in the language of the screen), so the sponsor of the day is the one the server chose
 * for today and not one this screen works out. „Pregled ne menja ništa.”
 *
 * <p>The sponsors switched on with no logo are named under it, because the front page leaves them out and says nothing
 * (the plan: „Putokaz putovanja je uključen u boks, ali bez loga ne ulazi u smenu.”).
 */
export function FrontPageToday({ unseen, onClose }: { unseen: readonly Unseen[]; onClose: () => void }) {
  const { t } = useI18n()
  const state = useSponsors()

  return (
    <Prompt title={t('sponsorTable.frontPageTitle')} choices={[]} decline={t('sponsorTable.close')} onDecline={onClose}>
      <p className="member__note">{t('sponsorTable.frontPageSays')}</p>
      <Resource state={state} inline label={t('sponsorTable.frontPageTitle')}>
        {(front) => (
          <div className="sponsor-preview">
            {front.ofTheDay === null ? (
              <p className="sponsor-preview__none">{t('sponsorTable.noBoxToday')}</p>
            ) : (
              <div className="sponsor-preview__box">
                <Sponsor sponsor={front.ofTheDay} />
              </div>
            )}
            {front.strip.length === 0 ? (
              <p className="sponsor-preview__none">{t('sponsorTable.noStripToday')}</p>
            ) : (
              <SponsorStrip sponsors={front.strip} />
            )}
          </div>
        )}
      </Resource>
      {unseen.map((one) => (
        <UnseenSentence key={one.sponsor.id} one={one} />
      ))}
    </Prompt>
  )
}

/** A sponsor switched on with no logo, named, by where it is switched on (the plan, „Sponzor uključen bez loga”). */
export function UnseenSentence({ one }: { one: Unseen }) {
  const { t } = useI18n()
  const name = one.sponsor.name

  return (
    <p className="sponsor-table__warning">
      {one.box && one.strip
        ? t('sponsorTable.unseenBoth', { name })
        : one.box
          ? t('sponsorTable.unseenBox', { name })
          : t('sponsorTable.unseenStrip', { name })}
    </p>
  )
}

/**
 * „OBRIŠI SPONZORA?” from the symbol of the column Akcije (the plan: „Ikonica u koloni Akcije, isto pitanje i ista
 * rečenica”), the shape of „Obriši tim?” on the screen „Timovi” (`TeamTable.tsx`, `DeleteTeam`): the name, what goes with
 * it, and the route's refusal said in the window, which stays open over it. Enter never confirms it: the window opens on
 * its heading. Deleting a sponsor deletes its logo (the plan approved 24.11.2026).
 */
export function DeleteSponsor({ sponsor, onDone, onClose }: { sponsor: SponsorEntered; onDone: () => void; onClose: () => void }) {
  const { t } = useI18n()
  const [working, setWorking] = useState(false)
  const [refused, setRefused] = useState<Exclude<Answer, { got: 'done' }> | null>(null)

  /* No second guard of its own: the window tells off every press while `working` stands (`components/Prompt.tsx`). */
  async function yes(): Promise<void> {
    setWorking(true)

    try {
      const answer = await askTheServer(theSponsor(sponsor.id), {}, 'DELETE')

      if (answer.got === 'done') {
        onDone()
      } else {
        setRefused(answer)
      }
    } finally {
      setWorking(false)
    }
  }

  return (
    <Prompt
      title={t('admin.sponsorDeleteAsk')}
      choices={[{ label: t('admin.form.delete'), onChoose: () => void yes() }]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>{sponsor.name}</p>
      <p>{t('admin.sponsorDeleteWith')}</p>
      <div role="status">{refused === null ? null : <ServerSaid answer={refused} refusals={WHEN_WRITING_A_SPONSOR} />}</div>
    </Prompt>
  )
}
