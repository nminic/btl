import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import '../app/stylesheets'
import { ClockProvider } from '../clock/ClockProvider'
import { TextEditor } from '../components/TextEditor'
import { strana } from '../forms/definitions'
import { limitOf } from '../forms/records'
import { loadDictionary } from '../i18n/config'
import { I18nProvider } from '../i18n/I18nProvider'

/*
 * THE EDITOR WITH TABLES AND WITH THE PLACE OF A DRAWING, ON A PAGE OF ITS OWN, for Chrome
 * (`geometry/textEditorTable.geometry.ts`).
 *
 * No screen of the portal asks for either yet; the first will be the one of the static pages. Until it
 * does, this is what is measured, with the portal's own sheets around it: two editors one under the
 * other, as a section stands in Serbian and in English, and a button before them and after. The text and
 * the drawing are read off the address (`?text=...&drawing=prices`), and the text of the second where it is another one
 * (`&english=...`). What the first one holds, and how
 * many times each was left, is written on the page for the case to read.
 */

const asked = new URLSearchParams(window.location.search)
const text = asked.get('text') ?? ''
const english = asked.get('english') ?? text
const drawing = asked.get('drawing')
const which = drawing === 'prices' || drawing === 'ducats' ? drawing : undefined

function OneEditor({ name, begins }: { name: string; begins: string }) {
  const [value, setValue] = useState(begins)
  const [left, setLeft] = useState(0)

  return (
    <div data-editor={name} data-left={left}>
      <TextEditor
        id={name}
        leftId={`${name}-left`}
        label={name}
        value={value}
        maxLength={limitOf(strana, 'body')}
        tables
        drawing={which}
        onChange={setValue}
        onLeave={() => setLeft((times) => times + 1)}
      />
      <output hidden>{value}</output>
    </div>
  )
}

const root = document.getElementById('root')

if (root === null) {
  throw new Error('the page of the editor has no #root')
}

void loadDictionary('sr').then(() => {
  createRoot(root).render(
    <MemoryRouter>
      <ClockProvider>
        <I18nProvider locale="sr">
          <main className="shell__main">
            <button type="button">Pre</button>
            <OneEditor name="Srpski" begins={text} />
            <OneEditor name="Engleski" begins={english} />
            <button type="button">Posle</button>
            <div style={{ blockSize: '60rem' }} />
          </main>
        </I18nProvider>
      </ClockProvider>
    </MemoryRouter>,
  )
})
