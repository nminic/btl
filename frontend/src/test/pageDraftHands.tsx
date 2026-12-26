import { act, fireEvent, render } from '@testing-library/react'
import type { ComponentType } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { ClockProvider } from '../clock/ClockProvider'
import { I18nProvider } from '../i18n/I18nProvider'
import type { WorkProps } from '../pages/admin/PageWork'
import { must } from './at'
import { typedInto, type Hand, type Language } from './pageDraftStorm'
import { aPage, THE_DAY } from './pagesOnTheServer'

/**
 * THE HANDS OF A STORM OVER THE WINDOWS THEMSELVES (`pageDraftStorm.ts`): every press is a press of a button a writer can
 * see, and every word is read out of the box it stands in. The editor of the text is a plain box here, put there by the case
 * that draws it, since its own typing is held by its own cases.
 */
export function handsOver(Work: ComponentType<WorkProps>): (slug: string) => Promise<Hand> {
  return async (slug) => {
    let gone = false
    const router = createMemoryRouter([
      {
        path: '/',
        element: (
          <Work
            page={{ ...aPage(slug), draft: null }}
            language="sr"
            reviewing={false}
            onDone={() => undefined}
            onClose={() => {
              gone = true
            }}
          />
        ),
      },
    ])
    const drawn = render(
      <ClockProvider simulatedDay={THE_DAY}>
        <I18nProvider locale="sr">
          <RouterProvider router={router} />
        </I18nProvider>
      </ClockProvider>,
    )
    const wait = async (ms: number) => void (await act(() => vi.advanceTimersByTimeAsync(ms)))
    /* Its own, since there may be two windows on the page. */
    const sheets = () => [...drawn.container.querySelectorAll<HTMLElement>('[role="dialog"]')]
    const top = () => must(sheets().at(-1), 'a window')
    const buttons = (where: HTMLElement) => [...where.querySelectorAll('button')]
    const named = (words: RegExp, where = top()) =>
      buttons(where).find((one) => words.test(one.textContent) && one.getAttribute('aria-disabled') !== 'true' && !one.closest('.page-editor__list'))
    const press = (words: RegExp, where = top()): boolean => {
      const button = named(words, where)

      if (button !== undefined) {
        fireEvent.click(button)
      }

      return button !== undefined
    }
    const writes = () => sheets().length === 1 && named(/^Zatvori$/) !== undefined
    const chosen = () => top().querySelector<HTMLSelectElement>('.page-editor__pick select')
    const language = (): Language => (must(sheets()[0], 'the writing').querySelector('[aria-pressed="true"]')?.textContent.startsWith('Srpski') === true ? 'sr' : 'en')
    /* By the attribute: two windows have every id twice, and `#` finds the first of the document or nothing. */
    const box = (id: string) => drawn.container.querySelector<HTMLElement>(`[id="${id}"]`)
    const valueOf = (id: string) => String(Reflect.get(Object(box(id)), 'value'))

    /** Opens a section in a language; false where it is not there. */
    const open = (key: string, where: Language): boolean => {
      const list = chosen()

      if (!writes() || list === null || ![...list.options].some((one) => one.value === key)) {
        return false
      }

      if (language() !== where) {
        press(where === 'sr' ? /^Srpski/ : /^Engleski/)
      }

      if (list.value !== key) {
        fireEvent.change(list, { target: { value: key } })
      }

      return true
    }
    const type = (id: string, token: string, row = 0): boolean => {
      const field = must(box(id) ?? undefined, id)

      if (field.hasAttribute('readonly')) {
        return false
      }

      fireEvent.change(field, { target: { value: typedInto(valueOf(id), row, token) } })

      return true
    }

    await wait(1)

    /* The draft is read a moment after the window opens. */
    while (box('page-title') === null) {
      await wait(500)
      press(/^Pokušaj ponovo/)
    }

    return {
      see: () => {
        const list = must(sheets()[0], 'the writing').querySelector<HTMLSelectElement>('.page-editor__pick select')
        const its = language()
        const said = box('page-said')?.textContent ?? ''

        return {
          words: list === null ? [] : [{ key: list.value, language: its, heading: valueOf('page-heading'), body: valueOf('page-text') }],
          title: { language: its, words: valueOf('page-title') },
          toReview: list === null ? null : Object.fromEntries([...list.options].map((one) => [one.value, one.text.includes('engleski za pregled')])),
          saved: said === '' && !must(sheets()[0], 'the writing').textContent.includes('Nacrt se čuva…'),
          moved: said.includes('Sačuvaj moj tekst'),
          /* What could not be read says nothing of versions. */
          without: said.includes('ne može da pročita') || said.includes('Čita se') ? undefined : Number(/Izmene iz Verzije (\d+) nisu/.exec(said)?.[1] ?? 0) || null,
        }
      },
      open,
      turn: (key, where) => {
        const at = [language(), chosen()?.value]

        return open(key, where) && (language() !== at[0] || chosen()?.value !== at[1])
      },
      type: (key, where, field, row, token) => open(key, where) && type(field === 'heading' ? 'page-heading' : 'page-text', token, row),
      title: (where, token) => {
        if (!writes()) {
          return false
        }

        if (language() !== where) {
          press(where === 'sr' ? /^Srpski/ : /^Engleski/)
        }

        return type('page-title', token)
      },
      add: () => {
        if (!writes()) {
          return false
        }

        fireEvent.click(must(box('page-add') ?? undefined, 'the button that adds'))

        return true
      },
      remove: (key) => open(key, language()) && press(/^Obriši sekciju$/) && press(/^Obriši sekciju$/),
      move: (key) => {
        if (!open(key, language())) {
          return false
        }

        fireEvent.click(must(box('page-box-up') ?? undefined, 'the arrow'))

        return true
      },
      takeBack: (key) => {
        const button = open(key, language()) ? named(/^Vrati sekciju na/) : undefined
        const number = Number(/\d+/.exec(String(button?.textContent))?.[0])

        return button !== undefined && press(/^Vrati sekciju na/) && press(/^Vrati$/) ? number : null
      },
      ask: (key) => open(key, 'en') && press(/^Predloži prevod$/),
      read: (key) => open(key, 'en') && press(/^Pregledano$/),
      keepOld: (key) => open(key, 'en') && press(/^Ostavi stari engleski$/),
      look: () => writes() && press(/^Pregledaj i objavi$/),
      back: () => sheets().length === 2 && press(/^Nazad/),
      compare: () => {
        const button = sheets().length === 2 ? named(/^Uporedi sa/) : undefined
        const number = Number(/\d+/.exec(String(button?.textContent))?.[0])

        return button !== undefined && press(/^Uporedi sa/) ? number : null
      },
      overwrite: () => writes() && press(/^Sačuvaj moj tekst$/),
      load: () => writes() && press(/^Učitaj sačuvano$/),
      close: async (withoutSaving) => {
        if (!writes()) {
          return null
        }

        press(/^Zatvori$/)
        await wait(0)

        while (!gone && sheets().length === 1 && !writes()) {
          await wait(100)
        }

        if (!gone) {
          press(withoutSaving ? /^Zatvori bez čuvanja$/ : /^Nastavi/)
        }

        if (gone) {
          drawn.unmount()
        }

        return gone
      },
      wait,
      end: async () => {
        drawn.unmount()
        await wait(20_000)
      },
    }
  }
}
