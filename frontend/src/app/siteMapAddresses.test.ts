import { LOCALES } from '../i18n/config'
import { addressOf, addressOfThePage, SITE_ORIGIN } from './head'
import { PHONE_CALENDAR_ON } from './phoneCalendarSwitch'
import { routeObjects } from './routeObjects'
import DECIDED from './siteMapAddresses.json'

/**
 * WHICH ADDRESSES A SEARCH ENGINE IS TOLD OF, AND THAT SOMEBODY DECIDED IT OF EVERY ONE OF THEM.
 *
 * Owner, 27.12.2026 (PDL, step 1 of the first SEO package). The map is written by the backend (`SiteMapApi`), which
 * cannot see the router, so the decision stands in `siteMapAddresses.json` and is held from both ends: here every address
 * the router serves has to be in one of its lists, and `SiteMapApiTest` holds the backend to the first two. A screen added
 * tomorrow fails here until it is put on a list, and put on the first two fails there until the map carries it.
 */
function served(): string[] {
  return routeObjects
    .filter((route) => route.path === '/:locale')
    .flatMap((route) => route.children ?? [])
    /* The group with no address of its own holds the screens that are loaded when they are opened (`routeObjects.tsx`). */
    .flatMap((child) => (child.path === undefined && child.index !== true ? (child.children ?? []) : [child]))
    .map((child) => (child.index === true ? '' : String(child.path)))
}

/** Every address decided of; the calendar of the telephone is one only while the portal has it on. */
const everyDecision = [...DECIDED.written, ...DECIDED.ofARecord, ...DECIDED.leftOut].filter(
  (path) => PHONE_CALENDAR_ON || path !== 'kalendar-u-telefonu',
)

describe('the addresses of the map of the site', () => {
  it('are decided of for every address the router serves, once each, and for none it does not', () => {
    expect(served().length).toBeGreaterThan(30)
    expect([...everyDecision].sort()).toEqual([...served()].sort())
  })

  it('are written screens, or a screen of one record, and never the two mixed', () => {
    expect(DECIDED.written.filter((path) => path.includes(':'))).toEqual([])
    expect(DECIDED.ofARecord.filter((path) => !/^[a-z]+\/:[a-zA-Z]+$/.test(path))).toEqual([])
  })

  /** What the map writes is `origin/locale/path`, so each has to be the one form `head.ts` calls the page's own address. */
  it('are the canonical addresses the pages name themselves', () => {
    expect(DECIDED.origin).toBe(SITE_ORIGIN)

    for (const locale of LOCALES) {
      for (const path of DECIDED.written) {
        expect(addressOf(locale, addressOfThePage(path))).toBe(
          `${DECIDED.origin}/${locale}${path === '' ? '' : `/${path}`}`,
        )
      }
    }
  })
})
