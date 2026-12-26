import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { ClockProvider } from '../clock/ClockProvider'
import type { Competitor } from '../data/types'
import type { Locale } from '../i18n/config'
import { I18nProvider } from '../i18n/I18nProvider'
import type { Readers } from '../pages/event/RunnerFace'
import { RoleProvider } from '../roles/RoleProvider'
import { SessionProvider } from '../session/SessionProvider'
import { aCompetitor } from './theAnswer'

/**
 * ONE BOX OF THE PAGE OF AN EVENT ON ITS OWN, inside what every box leans on: the day, the language, the reader and an
 * address to lead from. For a case about what a box draws of what it is handed; what the page hands it is the page's own
 * (`afterTheRace.test.tsx`).
 */
export function renderBox(ui: ReactNode, { locale = 'sr', today = '2026-12-26' }: { locale?: Locale; today?: string } = {}) {
  return render(
    <MemoryRouter>
      <ClockProvider simulatedDay={today}>
        <RoleProvider initialRole="visitor" initialModerator={null}>
          <SessionProvider initialMemberNumber={null}>
            <I18nProvider locale={locale}>{ui}</I18nProvider>
          </SessionProvider>
        </RoleProvider>
      </ClockProvider>
    </MemoryRouter>,
  )
}

/** Members the portal lists, by number, each without a picture unless the case gives him one. */
export const listed = (memberNumber: string, more: Partial<Competitor> = {}): Competitor => ({
  ...aCompetitor,
  firstName: `Ime${memberNumber}`,
  lastName: 'Petrović',
  photo: null,
  smallPhoto: null,
  crop: null,
  ...more,
  memberNumber,
})

export const readersOf = (people: Competitor[], me: string | null = null): Readers => ({
  people: new Map(people.map((one) => [one.memberNumber, one])),
  me,
})
