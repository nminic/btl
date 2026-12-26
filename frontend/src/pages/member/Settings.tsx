import { useEffect } from 'react'
import { Link } from 'react-router'
import { MEMBERSHIP_ADDRESS } from '../../app/routes'
import { useFilterParams } from '../../app/useFilterParams'
import { Resource } from '../../components/Resource'
import type { Competitor } from '../../data/types'
import { useCompetitors, type ResourceState } from '../../data/useResource'
import { useRole } from '../../roles/useRole'
import { Sentence } from '../../i18n/Sentence'
import { useI18n } from '../../i18n/useI18n'
import { MEMBERS, recordsOf } from '../admin/entityForms'
import { useOverlay } from '../admin/overlay'
import { ChangeAddress } from './ChangeAddress'
import { ChangePassword } from './ChangePassword'
import { GoogleCalendar } from './GoogleCalendar'
import { MailLanguageChoice } from './MailLanguageChoice'
import { ProfileVisibility } from './ProfileVisibility'
import { useScreenForEveryAccount } from './memberScreen'
import './Member.css'

/* Where the cog in the header leads.
 *
 * **THERE IS NO CHOICE OF THEME HERE, SINCE 24.11.2026** (owner, PDL „Portal ima samo tamnu temu;
 * svetla se izbacuje": „Da, izbaci, a onda boks iz priloga prebaci odmah ispod sekcije Privatnosti (a
 * desno od promene šifre)."). The portal has one theme, the dark one, so there is nothing to choose; the
 * box „Izgled" left the screen.
 *
 * **THERE IS NO NOTIFICATION PANEL HERE, AND THAT IS A DECISION RATHER THAN AN
 * OVERSIGHT** (PDL, owner, 28.09.2026: „Ekran za podesavanja obavestenja se sklanja u
 * celini"). Until that day this screen ended in a panel of three checkboxes bound to
 * `NOTIFICATION_KEYS` in the session, and all three were a promise the portal cannot
 * keep: „Kad mi rezultat bude odobren" and „Kad mi neko izmeni rezultat" are two of the
 * mails P22 (11.08.2026) makes obligatory - „Sest mejlova iz spiska su obavezni i clan
 * ih ne moze iskljuciti" - and „Povremene vesti iz lige" was a newsletter the same
 * decision abolished. With all three gone the panel held no switch at all, and the owner
 * chose to take the panel rather than leave an empty one: „Ekran koji ne radi nista je
 * obecanje da negde postoji izbor."
 *
 * <p><b>What brings it back, named in the same decision:</b> „ako sutra nastane mejl koji
 * sme da se iskljuci, ekran se pravi ponovo." `settings.test.tsx` is the floor that makes
 * a return deliberate rather than accidental.
 *
 * <p><b>THE SCREEN HAS THREE SHAPES SINCE 23.10.2026, AND WHICH ONE IS DRAWN IS DECIDED BY THE
 * HOOK AND BY NOTHING ON THIS PAGE</b> (`memberScreen.tsx`, `useScreenForEveryAccount`). The fourth
 * of 17.10.2026, somebody who registered and has not paid, is gone: the address sends him to the
 * page he pays on and he is not drawn the password (PDL 22.10.2026, „Član koji još
 * nije platio: bez reči nalog, samo Članarina": „Sve opcije koje mu nisu dostupne privremeno (dakle
 * sve osim Članarine) ne treba da mu uopšte budu dostupne"). The three that are left are below, and
 * the first two are the ones of 11.10.2026. PDL P8,
 * the entry „Šta sme neplaćen član" (10.10.2026) and its addition of 11.10.2026, both chosen by
 * the owner between offered outcomes - the sentences are the record's and not his own words:
 *
 * <ul>
 * <li><b>A member whose fee stands</b> is drawn the password, the switch that hides his profile,
 * the language of his mail and, where the server offers it, the BTL calendar on his Google account (26.12.2026). His picture and his words about himself are not here since
 * 06.11.2026: they stood at the bottom of the card „Podaci" of his profile, and stand on „Moji podaci"
 * since 07.11.2026 (owner, PDL „Boksovi
 * „Profilna slika" i „Tekst o sebi" prelaze sa Podešavanja": „Podešavanja ostaju podešavanja naloga
 * (lozinka, privatnost, tema, jezik pošte)").</li>
 * <li><b>A member whose fee has lapsed</b> is drawn the language of his mail and one sentence: his data and his
 * password are answered 404 (the addition of 11.10.2026: „izmena podataka (PUT /api/me) i lozinke
 * (PUT /api/me/password) mu daje 404"), and so is the switch, which this screen did not draw him
 * before either - he is on no row of the public list it is drawn from. That is now said by the shape
 * rather than by that accident. The sentence, since
 * 16.10.2026, says his data and his password open once his fee is renewed, with a link to the page
 * he renews it on ({@link WhatOpensWhenTheFeeIsRenewed}).</li>
 * <li><b>An account with no competitor record</b> - a moderator, a superadmin - is drawn the
 * language of its mail since 17.10.2026 (PDL, the answers of 17.10.2026: „Jezik pošte sme da promeni
 * svako ko ima nalog [...] jer je to podešavanje naloga a ne takmičarsko pravo", chosen by the owner
 * between offered outcomes; the sentence is the record's and not his own words), and **the password
 * with it, since the evening of the same day** (PDL, the answers of 17.10.2026 in the
 * evening, chosen by the owner between offered outcomes; the sentence is the
 * record's and not his own words: „Nalog administracije bez člana na strani Podešavanja vidi sve troje: jezik pošte, izbor
 * teme i promenu lozinke"; rejected there: the language and the password without the theme, and the
 * language alone; the theme of that sentence left the portal on 24.11.2026). It was told „Ovaj deo je za
 * takmičare" before, as on every screen of the member area
 * (PDL P21: administration is nobody's member), and that stays true of every other screen. The
 * password route takes such an account (`MePasswordApiTest`, the case for both roles), and it is
 * the member whose fee has LAPSED that the route answers 404, which is the third shape and not this
 * one.</li>
 * </ul>
 *
 * <p>The language of the mail (`MailLanguageChoice`) is the one panel drawn in every shape.
 *
 * <p><b>The server is the authority in all four and this is only what is worth offering.</b> A
 * control drawn to a reader whose every press is refused does nothing for him, and the owner's
 * word for that is that it is worse than none (PDL P11, 15.08.2026, „Kontrola koja ništa ne radi
 * je gora nego da je nema"; that a refused press counts as doing nothing is this record's reading
 * and not the entry's), so what is refused is not drawn; a reader who ends up pressing something
 * the door answers 404 is told what every screen of this portal tells him then. */
export function Settings() {
  const { t } = useI18n()
  const who = useScreenForEveryAccount()
  const { role } = useRole()
  /* Above the early return, because a hook is: called after it, the order of
     hooks changes between a signed in reader and a signed out one. */
  const competitors = useCompetitors()
  const [params, setParams] = useFilterParams()
  const known = who.standing !== null

  /* WHAT GOOGLE SENT HIM BACK WITH (`?google=`) LEAVES THE ADDRESS, so that a page opened again or sent to a friend does
     not say it. Here and not in the box, which reads it as it is first drawn: a member whose fee ended while he was at
     Google has no box (PDL, 26.12.2026, „Ostavi zatvoreno"). */
  useEffect(() => {
    if (known && params.has('google')) {
      setParams({}, { replace: true })
    }
  }, [known, params, setParams])

  if (who.standing === null) {
    return who.instead
  }

  const { memberNumber } = who
  /* WHOSE LANGUAGE OF MAIL THIS IS, for the panel that holds it (`MailLanguageChoice`): the member number
     where there is one and the account where there is not, which is every reader this screen draws. */
  const reader = who.memberNumber === null ? String(who.account) : who.memberNumber

  return (
    <div className="member">
      <h1>{t('settings.title')}</h1>
      <p className="member__note">{t('settings.intro')}</p>

      {/* **BOXES IN TWO COLUMNS THAT STAND EACH ON ITS OWN, since 26.12.2026**: on the left the password and
          under it the privacy, on the right the mail and right under it the Google calendar (owner, PDL
          26.12.2026: „mozda gore levo lozinka, dole levo privatnost, gore desno jezik poste, dole desno Google
          kalendar”). A box is as tall as what it holds and the columns do not end on one line. On a telephone
          they are one column, the left before the right. It was one tall row until then, the password beside
          the privacy with the mail under it.

          **WHERE THERE IS NO PRIVACY, THE MAIL STANDS BESIDE THE PASSWORD**, alone in the right column: an
          administration account with no member. Where there is no password either, a member whose fee has
          lapsed, the column is the only thing in the row and takes the whole of it, which is what a panel
          with no neighbour has always done here (`.member__pair > :only-child`).

          **THE PERSONAL DATA ARE NOT ON THIS SCREEN FOR ANYBODY.** A member whose fee stands and
          somebody who has not paid yet change them on the page „Moji podaci" (PDL 07.11.2026, „Član
          svojim podacima pristupa iz glavnog menija”; 22.10.2026, „Neka ima u navigaciji stranu Moji
          Podaci dok nije odobren"), which draws the panel (`PersonalData.tsx`).

          **THE PASSWORD, AND UNDER IT WHO SEES THE PROFILE.** The password is drawn to a
          member whose fee stands and to an administration account with no member (PDL, the answers of
          17.10.2026 in the evening: „Nalog administracije bez člana na strani Podešavanja vidi sve
          troje"), named for the two who see it rather than excluded for the one who does not, so a
          fifth way of being signed in is not handed a password by a condition written as „anybody but a
          lapsed member" (`PUT /api/me/password` answers a lapsed member 404). Somebody who has not paid
          is not among them since 23.10.2026: he is not on this screen at all (`memberScreen.tsx`). The
          switch that hides the profile is a member's whose fee stands and nobody else's: hiding a
          profile is one of the three things somebody who has not paid may not do (PDL P8, 10.10.2026).
          **AND RIGHT UNDER THE PASSWORD THE ADDRESS HE SIGNS IN WITH, since 25.12.2026** (PDL P28b, owner, 24.09.2026:
          „adresu elektronske pošte član menja sam, ali mora da potvrdi novu"; 10.10.2026: „ne važi za nalog bez
          člana, a superadmin ne menja adresu kroz portal"). So it is a member's whose fee stands and not the
          superadmin's, who is answered 404 by `PUT /api/me/email` as the other two are.
          The mail is drawn in every shape: the language of the mail is an account's setting and not a
          competitor's right (PDL, the answers of 17.10.2026). The Google calendar is a member's whose fee
          stands and nobody else's (PDL 26.12.2026, „Ostavi zatvoreno"), and only where the server offers it. */}

      {/* **THE ONE SENTENCE A MEMBER WHOSE FEE HAS LAPSED IS TOLD**, since 16.10.2026 (PDL P8, the
          entry „Šta sme neplaćen član", the decision of that day, chosen by the owner between
          offered outcomes; the sentence is the record's and not his own words): „Članu kome je
          istekla članarina strana Podešavanja dobija jednu rečenicu da se podaci i lozinka otvaraju
          kad članarina bude obnovljena, uz vezu na stranu za obnovu." The data are on the card of his
          profile now and not here, and they open with the fee all the same (`PUT /api/me` answers him
          404), so the sentence stays true as it is written. Drawn by the flag the session carries
          (`standing === 'lapsed'`) and by nothing else. */}
      {who.standing === 'lapsed' && <WhatOpensWhenTheFeeIsRenewed />}

      <div className="member__pair member__boxes">
        {who.standing === 'account' && <ChangePassword />}
        {who.standing === 'standing' && (
          <div className="member__column">
            <ChangePassword />
            {role !== 'superadmin' && <ChangeAddress />}
            <HisPrivacy competitors={competitors} memberNumber={memberNumber} />
          </div>
        )}
        <div className="member__column">
          <MailLanguageChoice reader={reader} />
          {who.standing === 'standing' && (
            <GoogleCalendar key={reader} reader={reader} settled={competitors.status !== 'loading'} />
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * **WHO SEES THE PROFILE, the panel under the password.** The published privacy policy has promised
 * this control since it was written („U podešavanjima možete sakriti profil"), and the owner chose the
 * control rather than striking the sentence (06.09.2026).
 *
 * <p>Read through the overlay rather than off the file, so the box shows what was chosen in this visit
 * and not what the data shipped with; since 28.09.2026 what puts a choice into that overlay is the
 * server's own answer (`ProfileVisibility.tsx`), so a choice made here survives a reload. Keyed by the
 * member, because „Sačuvano." and a refusal both belong to whoever pressed, and one visit can hold two
 * people.
 */
function HisPrivacy({
  competitors,
  memberNumber,
}: {
  competitors: ResourceState<Competitor[]>
  memberNumber: string | null
}) {
  const overlay = useOverlay()

  return (
    <Resource state={competitors} inline>
      {(everybody) => {
        const me = recordsOf(MEMBERS, everybody, overlay).find((one) => one.memberNumber === memberNumber)

        return me === undefined ? null : <ProfileVisibility key={me.memberNumber} me={me} />
      }}
    </Resource>
  )
}

/**
 * THE SENTENCE FOR A MEMBER WHOSE FEE HAS LAPSED, with the way to the page he renews it on.
 *
 * <p>The way is the page he pays on (`MEMBERSHIP_ADDRESS`, the same address `SentToTheFee` sends
 * somebody who has not paid to), and it stands INSIDE the sentence as a link, so a screen reader
 * hears where it goes without a label repeating what the sentence says (`i18n/Sentence.tsx`, the
 * same arrangement the club on a profile uses). It is named by what the menu calls it
 * (`nav.membership`), so the link and the entry in the menu cannot be two names for one page.
 */
function WhatOpensWhenTheFeeIsRenewed() {
  const { locale, t } = useI18n()

  return (
    <p className="member__note">
      <Sentence text={t('settings.opensWhenTheFeeIsRenewed')} slot="renewal">
        <Link to={`/${locale}/${MEMBERSHIP_ADDRESS}`}>{t('nav.membership')}</Link>
      </Sentence>
    </p>
  )
}
