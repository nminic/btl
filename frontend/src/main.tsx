import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
/* Every stylesheet, in the order the cascade has always read them, with the portal's own `index.css` among
   them; `app/stylesheets.ts` says why the order is written down since the screens are loaded one by one. */
import './app/stylesheets'
import App from './app/App.tsx'
import { countVisits } from './app/countVisits'
import { loadTheDevControlsBeforeDrawing } from './app/devControls'
import { forgetTheChosenTheme } from './app/forgetTheTheme'
import { openedWith, router } from './app/router'
import { howThePageWasLoaded, reloadOnceWhenAPieceIsGone } from './app/staleChunks'
import { startTheFirstDictionary } from './i18n/config'

/* A tab opened before a deploy asks for pieces the deploy replaced; it reads the page again once, at the
   address the router was going to (`app/staleChunks.ts`). */
reloadOnceWhenAPieceIsGone(window, () => router.state.navigation)

/* The choice of the light theme some readers made before it left the portal, taken out of their
   browser (`app/forgetTheTheme.ts`). */
forgetTheChosenTheme(window)

/* The book of the language the address carries, asked for before anything is drawn, so it is on its way
   while React starts; the page has already named it to the browser (`i18n/config.ts`). A failure here is
   answered where the book is waited for (`app/LocaleLayout.tsx`), which asks once more. */
startTheFirstDictionary(window).catch(() => undefined)

/* Every page opened, said to the server for the totals of visits (`app/countVisits.ts`). Before the first drawing, because
   an address that is only a way to another is gone by the time it is over; half a second later, because nothing about a
   total may stand in front of what the reader came for. */
countVisits(
  router,
  () => ({
    search: openedWith,
    host: window.location.hostname,
    referrer: document.referrer,
    how: howThePageWasLoaded(window),
    automated: navigator.webdriver,
  }),
  new Promise((settled) => setTimeout(settled, 500)),
)

const root = document.getElementById('root')

if (root === null) {
  throw new Error('index.html carries no #root for the portal to be drawn into')
}

/* The two development controls of QA, before anything is drawn, so that the row they stand in does not
   change shape under the reader's pointer; in a build without them there is nothing to wait for. A promise
   kept here and NOT a top-level `await`: everything this module reaches is in the piece each switch imports,
   and an `await` there on the switches waits for itself (`app/devControls.ts`). It never rejects. */
void loadTheDevControlsBeforeDrawing().then(() => {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
