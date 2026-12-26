/**
 * A6: A WRITTEN PAGE WRITTEN IN THE ADMINISTRATION, FROM THE FIRST LETTER TO WHAT A VISITOR READS, AND BACK (owner, 23.12.2026:
 * „Zelim da i staticne strane mogu da se uređuju i online.", and the plan of that day, accepted with „Prihvatam sve"). It
 * takes the place of the half of A5 that measured the opposite, which was the decision until that day.
 *
 * <p>Every text here is the case's own, on a database thrown away with the run. Both cases write the terms of use, so they
 * stand in one file and run in the order they are written; each says for itself which version it found.
 */
import { expect, test, type Page, type Response } from '@playwright/test'
import { whatItSaid } from './support/answers.ts'
import { aMark, theSuperadmin } from './support/league.ts'
import { aVisitor, open, untilItStopsTalking } from './support/opening.ts'
import { literally } from './support/reading.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { press, quiet, shown, withVisits } from './support/visits.ts'
import { words } from './support/words.ts'

const day = theDay()
const SLUG = 'uslovi-koriscenja'

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

const valueOf = (read: unknown, name: string): unknown => (typeof read === 'object' && read !== null ? Reflect.get(read, name) : undefined)

/** The page as the administration is told of it: its title, and the version that is in force. */
async function thePageStands(): Promise<{ title: string; number: number }> {
  const read: unknown = (await theSuperadmin(state).send('GET', '/api/pages/standing')).json()
  const page = (Array.isArray(read) ? read : []).find((one: unknown) => valueOf(one, 'slug') === SLUG)
  const title = valueOf(page, 'title')
  const number = valueOf(valueOf(page, 'inForce'), 'number')

  if (typeof title !== 'string' || typeof number !== 'number') {
    throw notMeasured(`the server does not say how ${SLUG} stands: ${JSON.stringify(page ?? null)}`)
  }

  return { title, number }
}

/** A heading of a section with the number the portal writes before it (owner, 25.12.2026: „broj i potpis upisuje portal”). */
const numbered = (heading: string, after = '') => new RegExp(`^\\d+\\. ${literally(heading)}${literally(after)}$`)

/** What `act` made the page send to a route of the written pages, with that verb. */
async function sentBy(page: Page, ends: RegExp, method: string, act: () => Promise<void>): Promise<Response> {
  const [answered] = await Promise.all([
    page.waitForResponse((one) => ends.test(new URL(one.url()).pathname) && one.request().method() === method, { timeout: 30_000 }),
    act(),
  ])

  return answered
}

const windowOf = (page: Page, key: string, title: string) => page.getByRole('dialog', { name: words(key, { page: title }), exact: true })

/** The draft looked at and published at once, as the version of that number. */
async function publishes(page: Page, title: string, number: number): Promise<void> {
  await press(windowOf(page, 'pageEditor.title', title).getByRole('button', { name: words('pageEditor.review'), exact: true }))

  const look = windowOf(page, 'pageReview.title', title)

  await shown(look, 'the look at the draft did not open')
  await press(look.getByRole('button', { name: words('pageReview.next'), exact: true }))

  const last = page.getByRole('dialog', { name: words('pagePublish.title', { number, page: title }), exact: true })

  await shown(last, `the window that publishes does not say Version ${String(number)}`)
  await last.getByRole('checkbox', { name: words('pagePublish.read'), exact: true }).check()

  const answered = await sentBy(page, new RegExp(`/api/pages/${SLUG}/versions$`), 'POST', () =>
    press(last.getByRole('button', { name: words('pagePublish.yes'), exact: true })),
  )

  expect(answered.status(), `what publishing answered: ${await whatItSaid(answered)}`).toBeLessThan(300)
  expect(new URL(answered.url()).origin, 'the page was not published through nginx').toBe(new URL(state.portal).origin)
  await expect(last, 'the window did not close once the version was published').toHaveCount(0)
  await shown(page.getByText(words('pagePublish.done', { page: title, number }), { exact: true }).first(), 'the screen does not say that it was published')
}

test('A6, the terms of use: a section added in both languages is seen by nobody until it is published, by a visitor in both once it is, and is gone when Version 1 is restored', async ({
  browser,
}) => {
  test.setTimeout(300_000)

  const mark = aMark()
  const [sr, en] = [
    { heading: `Dodatna sekcija ${mark}`, body: `Tekst dodatne sekcije ${mark}.` },
    { heading: `An added section ${mark}`, body: `The text of the added section ${mark}.` },
  ]
  const { title, number: found } = await thePageStands()
  const desk = await aVisitor(browser, state, 'superadmin')
  const visitor = await aVisitor(browser, state)
  const typedDay = `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}.`

  await withVisits([desk, visitor], async () => {
    const { page } = desk
    const seenBy = async (locale: string) => {
      await open(visitor, `${state.portal}/${locale}/${SLUG}`)

      return visitor.page.getByRole('main')
    }

    await open(desk, `${state.portal}/sr/administracija/strane`)
    await press(page.getByRole('button', { name: title, exact: true }))

    const writing = windowOf(page, 'pageEditor.title', title)
    /* Its number stands before the box and is read with its name, and nobody types it. */
    const heading = writing.getByRole('textbox', { name: numbered(words('pageEditor.heading')) })
    const text = writing.getByRole('textbox', { name: new RegExp(`^${literally(words('pageEditor.text'))}`) })
    /** The section in the language the window stands in; what is typed is saved without a press. */
    const writes = async (words_: typeof sr) => {
      await heading.fill(words_.heading)
      await text.click()
      await page.keyboard.type(words_.body)
    }

    await press(writing.getByRole('button', { name: words('pageEditor.add'), exact: true }))
    await writes(sr)
    await press(writing.getByRole('button', { name: new RegExp(`^${literally(words('pageEditor.english'))}`) }))

    const saved = await sentBy(page, new RegExp(`/api/pages/${SLUG}/draft$`), 'PUT', () => writes(en))

    expect(saved.status(), `what saving the draft answered: ${await whatItSaid(saved)}`).toBeLessThan(300)
    await untilItStopsTalking(desk)

    /* NOBODY HAS PRESSED THAT HE READ THE ENGLISH (PDL, 24.12.2026), so the look stops the publishing and leads back to it. */
    await press(writing.getByRole('button', { name: words('pageEditor.review'), exact: true }))

    const stopped = windowOf(page, 'pageReview.title', title)

    await shown(stopped.getByText(words('pageFinding.theEnglishWasNotReviewed'), { exact: false }), 'the look does not say that the English waits to be read')
    await expect(stopped.getByRole('button', { name: words('pageReview.next'), exact: true }), 'an English nobody has read can be published').toHaveCount(0)
    await press(stopped.getByRole('button', { name: new RegExp(`${literally(en.heading)}$`) }))

    const read = await sentBy(page, new RegExp(`/api/pages/${SLUG}/draft$`), 'PUT', () =>
      press(writing.getByRole('button', { name: words('pageEditor.reviewed'), exact: true })),
    )

    expect(read.status(), `what saving that it is read answered: ${await whatItSaid(read)}`).toBeLessThan(300)
    await untilItStopsTalking(desk)

    /* A DRAFT IS THE ADMINISTRATION'S ALONE. */
    await expect(await seenBy('sr'), 'a visitor reads the draft').not.toContainText(mark)

    await publishes(page, title, found + 1)
    quiet(desk, 'the superadmin wrote and published a page')

    /* WHAT A VISITOR READS, in each language its own words, and the day under the text. */
    const srPage = await seenBy('sr')

    await shown(srPage.getByRole('heading', { name: numbered(sr.heading) }), 'the added section is not on the public page')
    await expect(srPage).toContainText(sr.body)
    await expect(srPage, 'the Serbian page carries the English of the section').not.toContainText(en.heading)
    await expect(srPage).toContainText(words('pageText.lastChanged', { day: typedDay }))

    const enPage = await seenBy('en')

    await shown(enPage.getByRole('heading', { name: numbered(en.heading) }), 'the added section is not on the English page')
    await expect(enPage).toContainText(en.body)
    quiet(visitor, 'a visitor read the page before and after it was published')

    /* BACK TO VERSION 1, which is a new version with the words of the first one. */
    await press(page.getByRole('button', { name: words('pageTable.versionsNamed', { page: title }), exact: true }))
    await press(page.getByRole('button', { name: words('pageVersions.restoreNamed', { number: 1 }), exact: true }))

    const restored = await sentBy(page, new RegExp(`/api/pages/${SLUG}/draft/restored$`), 'POST', () =>
      press(page.getByRole('button', { name: words('pageVersions.restoreYes', { number: 1 }), exact: true })),
    )

    expect(restored.status(), `what restoring answered: ${await whatItSaid(restored)}`).toBeLessThan(300)

    const look = windowOf(page, 'pageReview.title', title)

    await shown(look, 'the look at the restored draft did not open')
    await shown(look.getByRole('heading', { name: numbered(sr.heading, ` · ${words('pageReview.deleted')}`) }), 'the look does not say that the section goes')
    await press(look.getByRole('button', { name: words('pageReview.toEditing'), exact: true }))
    await publishes(page, title, found + 2)

    const after = await seenBy('sr')

    await expect(after, 'the section is still on the public page after Version 1 was restored').not.toContainText(mark)
    await expect(after).toContainText(words('pageText.lastChanged', { day: typedDay }))
    expect((await thePageStands()).number).toBe(found + 2)
    quiet(desk, 'the superadmin restored a version')
  })
})

test('A6, what stays of an earlier version: anybody reads the list from the foot of the page and the version that was replaced, and with no translator the English is typed by hand', async ({
  browser,
}) => {
  test.setTimeout(300_000)

  const { title, number } = await thePageStands()

  if (number < 2) {
    throw notMeasured(`no version of ${SLUG} was replaced before this case`)
  }

  const visitor = await aVisitor(browser, state)
  const desk = await aVisitor(browser, state, 'superadmin')

  await withVisits([visitor, desk], async () => {
    await open(visitor, `${state.portal}/sr/${SLUG}`)
    await press(visitor.page.getByRole('main').getByRole('link', { name: words('pageText.earlier'), exact: true }))
    await shown(visitor.page.getByRole('heading', { level: 1, name: words('pageText.earlierOf', { page: title }), exact: true }))

    const list = visitor.page.getByRole('main').getByRole('listitem')

    await shown(list.filter({ hasText: words('pageText.today') }).filter({ hasText: words('pageText.version', { number }) }), 'the list does not say which version is today\'s')
    await press(list.getByRole('link', { name: words('pageText.version', { number: 1 }), exact: true }))
    await shown(visitor.page.getByRole('main').getByText(words('pageText.isPast'), { exact: false }), 'the replaced version does not say that it is one')
    await untilItStopsTalking(visitor)
    quiet(visitor, 'a visitor read an earlier version')

    /* THIS STACK HAS NO TRANSLATOR (`compose.e2e.yml`), which is the state the plan asks to be measured: the suggestion does
       not come, the window says so, and the English is typed. */
    await open(desk, `${state.portal}/sr/administracija/strane`)
    await press(desk.page.getByRole('button', { name: title, exact: true }))

    const writing = windowOf(desk.page, 'pageEditor.title', title)

    await writing.locator('ol').getByRole('button').first().click()
    await sentBy(desk.page, new RegExp(`/api/pages/${SLUG}/draft$`), 'PUT', async () => {
      await writing.getByRole('textbox', { name: new RegExp(`^${literally(words('pageEditor.text'))}`) }).click()
      await desk.page.keyboard.type(`${aMark()} `)
    })
    await press(writing.getByRole('button', { name: new RegExp(`^${literally(words('pageEditor.english'))}`) }))

    const proposed = await sentBy(desk.page, new RegExp(`/api/pages/${SLUG}/draft/translated$`), 'POST', () =>
      press(writing.getByRole('button', { name: words('pageEditor.propose'), exact: true })),
    )

    expect(proposed.status(), 'a stack without a translator proposed a translation').toBe(503)
    await shown(writing.getByText(words('pageRefused.theTranslatorDidNotAnswer'), { exact: true }), 'the window does not say that no suggestion came')
    await press(writing.getByRole('button', { name: words('pageEditor.reviewed'), exact: true }))
    await untilItStopsTalking(desk)

    /* And the draft of this case is thrown away, so the page stands as it did. */
    await press(writing.getByRole('button', { name: words('pageEditor.discard'), exact: true }))
    await press(desk.page.getByRole('dialog', { name: words('pageEditor.discardTitle'), exact: true }).getByRole('button', { name: words('pageEditor.discard'), exact: true }))
    await shown(desk.page.getByText(words('pageEditor.discarded', { page: title }), { exact: true }).first())
  })
})
