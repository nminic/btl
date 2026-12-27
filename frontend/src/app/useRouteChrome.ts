import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { dictionaryLocale } from '../i18n/config'
import { useI18n } from '../i18n/useI18n'
import { useToday } from '../clock/useClock'
import { seasonShown } from '../data/season'
import { applyHead, canonicalPath } from './head'
import type { DeclareMeta, PageMeta } from './pageMetaContext'
import { ROUTES, seoKeyFor } from './routes'

/** No address matched, so the screen is the not found page. */
const NOT_FOUND = 'notFound'

/**
 * The three things a single page application has to do by hand on every route
 * change, because the browser no longer does them: name the document, describe
 * it, and say out loud that the page changed.
 *
 * Without the title, twenty routes share one browser tab name, one history entry
 * name and one bookmark name. Without the description, a search engine writes
 * its own from whatever text it finds first. Without the announcement, a screen
 * reader user clicks a link and hears nothing at all.
 *
 * A screen that shows one record replaces both texts with the record itself
 * through <PageMeta>, which hands them here rather than writing them anywhere.
 * The declaration is what this returns as `declare`.
 */
export function useRouteChrome(): { pageTitle: string; declare: DeclareMeta } {
  const { locale, t } = useI18n()
  const location = useLocation()
  const [declared, setDeclared] = useState<PageMeta | null>(null)

  const path = canonicalPath(location.pathname.split('/').slice(2).join('/'))
  const route = ROUTES.find((candidate) => candidate.path === path)
  const seoKey = seoKeyFor(path) ?? NOT_FOUND

  /* The title of the calendar carries the year, which changes by itself: „BTL kalendar trka 2027 - to je pun naslov" (owner,
     27.12.2026), so it is whole as well. The heading on the screen carries no year. */
  const year = seasonShown(useToday())
  const title = declared?.title ?? t(`seo.${seoKey}.title`, { year })
  const description = declared?.description ?? t(`seo.${seoKey}.description`)
  /* The address being read, always.
   *
     A page used to be able to declare a different one, and two screens did: the
     profile and its trophies handed in the canonical form of the address. It
     could not differ for any address the portal itself leads to: both screens
     send a reader arriving at another form of the address to the canonical one
     before anything is drawn (`redirectTo` in pages/profileAddress.ts), so by
     the time a declaration was made the address being read was already the
     canonical one, and a query changes nothing either because it is not part of
     `location.pathname`. Four mutations of that machinery survived the whole
     suite, which is what a mechanism that cannot change anything looks like from
     the outside.
   *
     What it did do, for two screens out of forty, was tidy an address nothing
     links to: a trailing slash, or the section typed in capitals. That tidying is
     now the first thing this file does, for all forty at once, in `canonicalPath`
     above. It has to be here and not only in the canonical link: the same path
     also looks up which screen this is, and while the link was being tidied and
     the lookup was not, /sr/KALENDAR named /sr/kalendar as the original page and
     titled itself „Ove strane nema". */

  /* What the live region announces is the wording the person just clicked, so it
   * comes from the navigation label wherever there is one. The tab and the
   * shared link are read without the navigation around them, so those get the
   * fuller wording from the seo entry instead, or the record itself. */
  let pageTitle = title

  if (path === '') {
    pageTitle = t('nav.home')
  } else if (route !== undefined) {
    pageTitle = t(route.labelKey)
  }

  useEffect(() => {
    // The dictionary's language, not the address's: `dictionaryLocale`
    // (i18n/config.ts) is how a locale would read as another one's words while
    // its own dictionary is not ready, which is not sr/en today but was /en's
    // own state before 26.09.2026.
    document.documentElement.lang = dictionaryLocale(locale)
  }, [locale])

  const shareTitle = declared?.shareTitle
  const whole = declared === null ? seoKey === 'calendar' : declared.whole

  useEffect(() => {
    applyHead({
      title,
      description,
      whole,
      shareTitle,
      siteName: t('app.name'),
      path,
      textLocale: dictionaryLocale(locale),
    })
  }, [title, description, whole, shareTitle, path, locale, t])

  return { pageTitle, declare: setDeclared }
}
