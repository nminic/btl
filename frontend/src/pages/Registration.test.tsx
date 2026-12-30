import { SLOW } from '../test/slow'
import { theCookieNames } from '../test/setup'
import { act, configure, fireEvent, getConfig, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, MemoryRouter, Route, Routes } from 'react-router'
import { countVisits, whereThisVisitCameFrom } from '../app/countVisits'
import { ClockProvider } from '../clock/ClockProvider'
import { registracija } from '../forms/definitions'
import { I18nProvider } from '../i18n/I18nProvider'
import { first, inputElement, must } from '../test/at'
import { renderAt } from '../test/render'
import sr from '../i18n/sr.json'
import en from '../i18n/en.json'
import {
  answeredWith,
  answeringCategory,
  did,
  forgetEveryCookie,
  refused,
  serverThat,
  type Asked,
  type CategoryAnswered,
} from '../test/serverAnswers'
import { setupUser } from '../test/user'
import { clearResourceCache } from '../data/client'
import { NewResult } from './member/NewResult'
import { SessionProvider } from '../session/SessionProvider'
import { Registration } from './Registration'
import { OLD_ENOUGH } from './account/formOpened'
import { typeATownTheCodebookKnows } from '../test/town'
import { proofBox } from '../test/proof'

/* EVERY WAIT OF THIS FILE IS GIVEN HALF OF THE TIME A CASE HAS, the shape of `pages/admin/saveWhileSaving.test.tsx`
   (review of PR 814, finding on the cases that go through without a telephone). The global is `SLOW` for both
   (`test/setup.ts`), so a wait that never succeeds and the case that is waiting for it had the same twenty
   seconds, and the clock of the case ended it: under a mutation that asked for a telephone of everybody the two
   cases below failed by `Test timed out in 20000ms` and by nothing they assert, which a series of mutations
   counts as caught. Set here, and so for this file alone. */
configure({ asyncUtilTimeout: SLOW / 2 })

/** After registration opens, so the form itself is on screen. */
const OPEN = '2026-10-02'

/* The password every case here types, and its length is deliberately not this
 * file's to choose.
 *
 * WHY IT IS DERIVED AND NOT TYPED OUT. Until 20.09.2026 this was the literal
 * `trkacka2027`, eleven characters. That was never a password the portal would
 * have taken: `PasswordPolicy.SHORTEST` has kept twelve since the owner decided
 * it on 11.09.2026 (`ADL.md` A43), so every one of these cases was submitting
 * something the real server refuses. It passed only because
 * `registracija.form.json` had drifted to ten and nothing held the two numbers
 * together. `forms/passwordLength.test.ts` holds them now.
 *
 * So the length is read off the same definition this screen draws, which is the
 * copy that guard keeps equal to the server. Raise `SHORTEST` and this grows
 * with it; nobody has to remember this file, and it cannot go stale again the
 * one way it already did.
 *
 * None of the cases below are about the password. They type it because the form
 * will not submit without one, and what they then assert is the referral code,
 * the picture, the town, the register of members. */
const PASSWORD_FIELD = must(
  registracija.fields.find((field) => field.name === 'password'),
  'a password field on the registration form',
)

const PASSWORD = 'trkackaliga'.padEnd(
  must(PASSWORD_FIELD.minLength, 'a length rule on the registration password'),
  '7',
)

/* For the one case about the two boxes disagreeing. Built out of the password
   rather than written beside it, so it can never quietly become equal to it and
   can never be the shorter of the two: if it were refused for its length as
   well, that case would stop telling a mismatch apart from a short password. */
const A_DIFFERENT_PASSWORD = `${PASSWORD}-nije-ista`

/* EVERY CASE HERE HAS A SERVER IN FRONT OF IT, BECAUSE SINCE 21.09.2026 THIS SCREEN
 * SPEAKS TO ONE.
 *
 * Before that the press drew the confirmation by itself, so thirteen of these cases were
 * measuring a screen that told somebody „Poslali smo poruku na …" with nothing sent. The
 * default is a server that TAKES the registration, since the great majority of these
 * cases are about the form rather than about the answer; the handful that are about the
 * answer say so by installing their own. */
let server: { asked: Asked[]; stop: () => void } | null = null

/** What `POST /api/email-confirmation/resend` answers in this case, which is „done" unless a case
 *  says otherwise: the button is only on the screen after a registration was taken. */
let resendAnswer: (init: RequestInit | undefined) => Response | Promise<Response> = () => did()

/** The address the moment is asked at, with the number that keeps two askings apart (`formOpened.ts`). */
const A_QUESTION_ABOUT_THE_MOMENT = /^\/api\/registration\/form\?[0-9a-z]+$/

/** What the server hands out as the moment the form was opened, the next stamp on each asking. */
let openings = 0
let openedForm: () => Response | Promise<Response> = () =>
  new Response(JSON.stringify({ formOpened: `opening-${++openings}` }), { status: 200 })
const ANOTHER_OPENING = openedForm

function registrationAnswered(
  answer: (init: RequestInit | undefined) => Response | Promise<Response>,
): void {
  server?.stop()
  /* Null for everything else, which hands the request back to the disc reader: the
     codebook of towns is read that way, and these cases type into a place field. */
  server = serverThat((path, init) => {
    if (path === '/api/registration') {
      return answer(init)
    }

    if (A_QUESTION_ABOUT_THE_MOMENT.test(path)) {
      return openedForm()
    }

    return path === '/api/email-confirmation/resend' ? resendAnswer(init) : null
  })
}

/** The one registration this case sent, and nothing else that went over the wire. */
function whatWasSent(): Asked[] {
  return (server?.asked ?? []).filter((one) => one.path === '/api/registration')
}

/** Every time the letter was asked for again, in the order it was asked. */
function resendsSent(): Asked[] {
  return (server?.asked ?? []).filter((one) => one.path === '/api/email-confirmation/resend')
}

/** The body of that registration, as the server would parse it. */
function theBodySent(): unknown {
  const sent = must(whatWasSent()[0], 'a registration sent to the server')

  return JSON.parse(String(sent.init?.body))
}

beforeEach(() => {
  resendAnswer = () => did()
  openings = 0
  openedForm = ANOTHER_OPENING
  forgetEveryCookie()
  /* The token already in the jar, so no case here spends a request being handed one.
     That the portal really can be handed one, and echoes it unchanged, is measured
     where it belongs (`account/askTheServer.test.ts`) rather than a second time here. */
  document.cookie = 'XSRF-TOKEN=imam'
  registrationAnswered(() => did())
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.stubGlobal('visualViewport', undefined)
  server?.stop()
  server = null
  forgetEveryCookie()
})

/* The day goes on the clock above the screen, which is where the portal keeps
   it and what the switch in the header moves (src/clock). */
/**
 * THE FIELD NOBODY SEES AND THE MOMENT THE FORM WAS OPENED (owner, 27.12.2026, „Uradi korak 1"). The
 * server judges both (`RegistrationFromAMachineTest`); this screen's half is that it sends them, that a
 * person never meets the field, and that a refusal leaves him able to send again with what he typed.
 */
describe('what tells a machine from a person', () => {
  async function fillAndSend(user: ReturnType<typeof setupUser>) {
    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))
  }

  const theField = () =>
    inputElement(must(document.querySelector('input[name="formCheck"]'), 'the field nobody sees'))

  const bodies = () => whatWasSent().map((one): unknown => JSON.parse(String(one.init?.body)))

  const openingsAsked = () =>
    (server?.asked ?? []).filter((one) => A_QUESTION_ABOUT_THE_MOMENT.test(one.path))

  it('draws the field for nobody: out of the order of the keyboard, hidden from a reader, asked to be left alone', () => {
    renderForm()

    const field = theField()

    expect(field.closest('form')).not.toBeNull()
    expect(field.tabIndex).toBe(-1)
    expect(field.closest('[aria-hidden="true"]')).toHaveClass('visually-hidden')
    expect(field.getAttribute('autocomplete')).toBe('off')
    expect(field.value).toBe('')
    expect(screen.getAllByRole('textbox')).not.toContain(field)
  })

  it('sends what was put into the field, and after a refusal empties it, keeps the rest and says the one sentence', async () => {
    registrationAnswered(() => refused('registrationNotSent'))

    const user = setupUser()
    renderForm()

    fireEvent.change(theField(), { target: { value: 'put there by a machine' } })
    await fillAndSend(user)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^Prijava ovog puta nije prošla\. Sve što piše u formi i dalje je tu, pa sačekaj koji trenutak i pošalji je ponovo\.$/,
    )
    expect(screen.queryByRole('heading', { name: 'Prijava je zabeležena' })).toBeNull()
    expect(theField().value).toBe('')
    expect(inputElement(screen.getByLabelText(/^Ime$/)).value).toBe('Vladan')

    registrationAnswered(() => did())
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
    /* The same moment both times: a new one would start the shortest time again. */
    expect(bodies()).toEqual([
      expect.objectContaining({ formCheck: '', formOpened: 'opening-1' }),
    ])
    expect(openingsAsked()).toHaveLength(0)
  }, SLOW)

  it('sends the field as it stands', async () => {
    const user = setupUser()
    renderForm()

    fireEvent.change(theField(), { target: { value: 'http://a-shop.invalid' } })
    await fillAndSend(user)

    await waitFor(() => {
      expect(bodies()).toEqual([expect.objectContaining({ formCheck: 'http://a-shop.invalid' })])
    })
  }, SLOW)

  const SEND = 'Pošalji prijavu'

  /** Every posting, with the time it left and the time the stamp it could have waited on was asked for. */
  function watched(answers: (() => Response)[]) {
    const posted: number[] = []
    const handed: number[] = []

    openedForm = () => {
      handed.push(performance.now())

      return ANOTHER_OPENING()
    }
    registrationAnswered(() => {
      posted.push(performance.now())

      return must(answers.shift(), 'an answer for this posting')()
    })

    return { posted, handed }
  }

  const theFirstName = () => inputElement(screen.getByLabelText(/^Ime$/)).value

  it('after „open it again" waits for the new moment to be old enough and sends by itself, once however it is pressed', async () => {
    const { posted, handed } = watched([() => refused('registrationNotSentOpenAgain'), () => did()])

    const user = setupUser()
    renderForm()

    await fillAndSend(user)
    await waitFor(() => {
      expect(openingsAsked()).toHaveLength(2)
    })
    await user.click(screen.getByRole('button', { name: SEND }))
    await user.click(screen.getByRole('button', { name: SEND }))

    expect(screen.getByRole('status')).toHaveTextContent(sr.registration.sending)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(theFirstName()).toBe('Vladan')
    expect(bodies()).toHaveLength(1)

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
    expect(bodies()).toEqual([
      expect.objectContaining({ formOpened: 'opening-1' }),
      expect.objectContaining({ formOpened: 'opening-2' }),
    ])
    expect(must(posted[1], 'the second posting') - must(handed[1], 'the second moment')).toBeGreaterThan(3000)
  }, SLOW)

  it('sends by itself once only, and then says the sentence and keeps what was typed', async () => {
    watched([() => refused('registrationNotSentOpenAgain'), () => refused('registrationNotSentOpenAgain')])

    const user = setupUser()
    renderForm()

    await fillAndSend(user)

    expect(await screen.findByRole('alert')).toHaveTextContent(/^Prijava ovog puta nije prošla\./)
    expect(bodies()).toHaveLength(2)
    expect(openingsAsked()).toHaveLength(2)
    expect(theFirstName()).toBe('Vladan')
  }, SLOW)

  it('asks again for a moment that never arrived, and posts once only when it is old enough', async () => {
    const { posted, handed } = watched([() => did()])
    const given = openedForm
    let asked = 0
    openedForm = () => (++asked === 1 ? Promise.reject(new TypeError('no network')) : given())

    const user = setupUser()
    renderForm()

    await fillAndSend(user)

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
    expect(bodies()).toEqual([expect.objectContaining({ formOpened: 'opening-1' })])
    expect(must(posted[0], 'the posting') - must(handed[0], 'the moment')).toBeGreaterThan(3000)
  }, SLOW)

  it('posts nothing at all where no moment can be had, and says it could not reach the server', async () => {
    openedForm = () => Promise.reject(new TypeError('no network'))

    const user = setupUser()
    renderForm()

    await fillAndSend(user)

    expect(await screen.findByRole('alert')).toHaveTextContent(sr.server.nothing)
    expect(bodies()).toEqual([])
    expect(openingsAsked()).toHaveLength(2)
    expect(theFirstName()).toBe('Vladan')
  }, SLOW)

  /** Longer than a stamp is held, so anything that was going to follow has had its turn. */
  const longerThanTheHold = () => new Promise((passed) => setTimeout(passed, OLD_ENOUGH + 600))

  /** A moment that arrives when the case says so. */
  function heldBack() {
    let arrive: () => void = () => {}
    const moment = new Promise<Response>((resolve) => {
      arrive = () => {
        resolve(new Response('{"formOpened":"opening-late"}'))
      }
    })
    openedForm = () => moment

    return () => {
      arrive()
    }
  }

  const theMail = () => screen.getByLabelText(/Adresa elektronske pošte/)

  async function pressedAndWaiting(user: ReturnType<typeof setupUser>) {
    await fillAndSend(user)
    await waitFor(() => {
      expect(openingsAsked()).toHaveLength(2)
    })
  }

  it('sends what stands on the form when it sends, not what stood there at the press', async () => {
    watched([() => refused('registrationNotSentOpenAgain'), () => did()])

    const user = setupUser()
    renderForm()

    await pressedAndWaiting(user)
    await user.clear(theMail())
    await user.type(theMail(), 'ispravljen@primer.rs')

    expect(await screen.findByText(/ispravljen@primer\.rs/)).toBeVisible()
    expect(bodies()[1]).toEqual(expect.objectContaining({ email: 'ispravljen@primer.rs' }))
  }, SLOW)

  it('sends nothing where a change made in the meantime left a field wrong, and says so on the field', async () => {
    watched([() => refused('registrationNotSentOpenAgain'), () => did()])

    const user = setupUser()
    renderForm()

    await pressedAndWaiting(user)
    await user.clear(screen.getByLabelText(/^Ime$/))

    await waitFor(() => {
      expect(screen.getByLabelText(/^Ime$/)).toHaveAttribute('aria-invalid', 'true')
    })
    expect(screen.getByLabelText(/^Ime$/)).toHaveFocus()
    expect(screen.queryByText(sr.registration.sending)).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent(sr.registration.notSent)
    expect(bodies()).toHaveLength(1)

    await user.type(screen.getByLabelText(/^Ime$/), 'Vladimir')
    await user.click(screen.getByRole('button', { name: SEND }))

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
    expect(bodies()[1]).toEqual(expect.objectContaining({ firstName: 'Vladimir' }))
  }, SLOW)

  it.each([
    ['a box he types into', /Poštanska adresa za slanje/],
    ['a list he chooses from', /Veličina majice/],
  ])('leaves the cursor in %s where a change made another field wrong, and says so', async (_, label) => {
    watched([() => refused('registrationNotSentOpenAgain'), () => did()])

    const user = setupUser()
    renderForm()

    await pressedAndWaiting(user)
    const name = screen.getByLabelText(/^Ime$/)
    fireEvent.change(name, { target: { value: '' } })
    act(() => {
      screen.getByLabelText(label).focus()
    })

    expect(await screen.findByRole('alert')).toHaveTextContent(sr.registration.notSent)
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText(label)).toHaveFocus()
    expect(bodies()).toHaveLength(1)
    /* A reader by ear is told which field, in the same alert, and only one that is wrong. */
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        `${sr.registration.notSent}Ime: ${sr.form.errors.required}`,
      )
    })
    expect(screen.getByText(`Ime: ${sr.form.errors.required}`)).toHaveClass('visually-hidden')
  }, SLOW)

  it('takes the cursor to the wrong field where the reader has stayed on the button', async () => {
    watched([() => refused('registrationNotSentOpenAgain'), () => did()])

    const user = setupUser()
    renderForm()

    await pressedAndWaiting(user)
    expect(screen.getByRole('button', { name: SEND })).toHaveFocus()
    fireEvent.change(screen.getByLabelText(/^Ime$/), { target: { value: '' } })

    await waitFor(() => {
      expect(screen.getByLabelText(/^Ime$/)).toHaveFocus()
    })
    /* He is standing on it, so it is not said a second time. Asked once everything the sentence brings with it
       has been drawn, since the names come a draw after it. */
    await screen.findByRole('alert')
    await act(async () => {})
    expect(screen.getByRole('alert').textContent).toBe(sr.registration.notSent)
  }, SLOW)

  it('names every wrong field, the country of a town too, in the language of the page', async () => {
    watched([() => refused('registrationNotSentOpenAgain'), () => did()])

    const user = setupUser()
    const router = await onTheRealRoute(user)
    await waitFor(() => {
      expect(openingsAsked()).toHaveLength(2)
    })
    fireEvent.change(screen.getByLabelText(/^Ime$/), { target: { value: '' } })
    fireEvent.change(screen.getByRole('combobox', { name: /Mesto/ }), { target: { value: 'Nedođija' } })
    act(() => {
      screen.getByLabelText(/Poštanska adresa za slanje/).focus()
    })

    const heard = await screen.findByText(/^Ime: /)
    const country = screen.getByLabelText(/^Država/)

    expect(country).toHaveAttribute('aria-invalid', 'true')
    expect(heard.textContent).toBe(`Ime: ${sr.form.errors.required}`)
    expect(heard.nextElementSibling?.textContent).toMatch(/^Država.*: /)

    await act(() => router.navigate('/en/registracija'))

    expect(screen.getByRole('alert').textContent).toContain('First name: ')
  }, SLOW)

  /* The alert is read whole every time something is written into it, so the names may not come after it: the
     first look anybody can have at the sentence already has them. */
  it('writes the names into the alert together with the sentence', async () => {
    watched([() => refused('registrationNotSentOpenAgain'), () => did()])

    const user = setupUser()
    renderForm()

    await pressedAndWaiting(user)
    let first: string | undefined
    const watch = new MutationObserver(() => {
      first ??= document.querySelector('[role="alert"]')?.textContent ?? undefined
    })
    watch.observe(document.body, { subtree: true, childList: true })
    fireEvent.change(screen.getByLabelText(/^Ime$/), { target: { value: '' } })
    act(() => {
      screen.getByLabelText(/Poštanska adresa za slanje/).focus()
    })

    await waitFor(() => {
      expect(first).toBeDefined()
    })
    watch.disconnect()
    expect(first).toBe(`${sr.registration.notSent}Ime: ${sr.form.errors.required}`)
  }, SLOW)

  /** The texts of the names the alert holds. */
  const namesInTheAlert = () =>
    [...screen.getByRole('alert').querySelectorAll('.visually-hidden')].map((one) => one.textContent)

  /** A call off with two fields emptied while the cursor is elsewhere, and both named. */
  async function calledOffOverTwo(user: ReturnType<typeof setupUser>, first: RegExp, second: RegExp) {
    await pressedAndWaiting(user)
    fireEvent.change(screen.getByLabelText(first), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText(second), { target: { value: '' } })
    act(() => {
      screen.getByLabelText(/Poštanska adresa za slanje/).focus()
    })
    await waitFor(() => {
      expect(screen.getByRole('alert').querySelectorAll('.visually-hidden')).toHaveLength(2)
    })
  }

  /* Both fields have an explanation beside them, which is named first among what describes them. */
  it('says what is wrong with a field, and not the explanation that stands beside it', async () => {
    watched([() => refused('registrationNotSentOpenAgain'), () => did()])

    const user = setupUser()
    renderForm()
    await calledOffOverTwo(user, /^Ime oca$/, /^Broj ličnog dokumenta$/)

    expect(namesInTheAlert()).toEqual([
      `Ime oca: ${sr.form.errors.required}`,
      `Broj ličnog dokumenta: ${sr.form.errors.required}`,
    ])
  }, SLOW)

  it('takes a name away once its field is put right, and writes nothing into the alert', async () => {
    watched([() => refused('registrationNotSentOpenAgain'), () => did()])

    const user = setupUser()
    renderForm()
    await calledOffOverTwo(user, /^Ime$/, /^Prezime$/)

    const alert = screen.getByRole('alert')
    const stays = within(alert).getByText(`Prezime: ${sr.form.errors.required}`)
    const written: MutationRecord[] = []
    const watch = new MutationObserver((records) => {
      written.push(...records)
    })
    watch.observe(alert, { subtree: true, childList: true, characterData: true })

    /* The cursor stands on the field still wrong, and its name stays all the same. */
    act(() => {
      screen.getByLabelText(/^Prezime$/).focus()
    })
    fireEvent.change(screen.getByLabelText(/^Ime$/), { target: { value: 'Vladimir' } })

    await waitFor(() => {
      expect(namesInTheAlert()).toEqual([`Prezime: ${sr.form.errors.required}`])
    })
    expect(within(alert).getByText(`Prezime: ${sr.form.errors.required}`)).toBe(stays)

    await user.type(screen.getByLabelText(/^Prezime$/), 'Đurišić')

    await waitFor(() => {
      expect(namesInTheAlert()).toEqual([])
    })
    watch.disconnect()
    expect(written.flatMap((one) => [...one.addedNodes])).toEqual([])
    expect(written.filter((one) => one.type === 'characterData')).toEqual([])
    expect(alert).toHaveTextContent(sr.registration.notSent)
  }, SLOW)

  /* A press the form refuses leaves the sentence standing, and the field it finds wrong takes the cursor. */
  it('adds no name to the alert when a later press finds another field wrong', async () => {
    watched([() => refused('registrationNotSentOpenAgain'), () => did()])

    const user = setupUser()
    renderForm()
    await calledOffByAChange(user)
    await waitFor(() => {
      expect(namesInTheAlert()).toEqual([])
    })
    await user.type(screen.getByLabelText(/^Ime$/), 'Vladimir')
    await user.clear(screen.getByLabelText(/^Prezime$/))

    await user.click(screen.getByRole('button', { name: SEND }))

    await waitFor(() => {
      expect(screen.getByLabelText(/^Prezime$/)).toHaveFocus()
    })
    await act(async () => {})
    expect(namesInTheAlert()).toEqual([])
    expect(screen.getByRole('alert')).toHaveTextContent(sr.registration.notSent)
  }, SLOW)

  it('brings no name of the last call off into the next one', async () => {
    watched([
      () => refused('registrationNotSentOpenAgain'),
      () => refused('registrationNotSentOpenAgain'),
      () => did(),
    ])

    const user = setupUser()
    renderForm()
    await pressedAndWaiting(user)
    fireEvent.change(screen.getByLabelText(/^Ime$/), { target: { value: '' } })
    act(() => {
      screen.getByLabelText(/Poštanska adresa za slanje/).focus()
    })
    await waitFor(() => {
      expect(namesInTheAlert()).toEqual([`Ime: ${sr.form.errors.required}`])
    })
    await user.type(screen.getByLabelText(/^Ime$/), 'Vladimir')
    await user.click(screen.getByRole('button', { name: SEND }))
    await waitFor(() => {
      expect(bodies()).toHaveLength(2)
    })
    await waitFor(() => {
      expect(openingsAsked().length).toBeGreaterThanOrEqual(3)
    })

    const seen: string[] = []
    const watch = new MutationObserver((records) => {
      for (const one of records) {
        seen.push(...[...one.addedNodes, ...one.removedNodes].map((node) => node.textContent ?? ''))
      }
    })
    watch.observe(document.body, { subtree: true, childList: true })
    fireEvent.change(screen.getByLabelText(/^Prezime$/), { target: { value: '' } })
    act(() => {
      screen.getByLabelText(/Poštanska adresa za slanje/).focus()
    })

    await waitFor(() => {
      expect(namesInTheAlert()).toEqual([`Prezime: ${sr.form.errors.required}`])
    })
    watch.disconnect()
    expect(seen.filter((text) => text.includes('Ime: '))).toEqual([])
  }, SLOW)

  /** Where the sentence stands on the screen, as the browser would measure it. */
  function theSentenceStands(top: number, bottom: number) {
    const measure = Element.prototype.getBoundingClientRect

    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.getAttribute('role') === 'alert' ? new DOMRect(0, top, 0, bottom - top) : measure.call(this)
    })
  }

  async function calledOffByAChange(user: ReturnType<typeof setupUser>) {
    await pressedAndWaiting(user)
    fireEvent.change(screen.getByLabelText(/^Ime$/), { target: { value: '' } })
    await screen.findByRole('alert')
  }

  const theBubble = () => document.querySelector('.toast__bubble')

  it.each([
    ['below the window', window.innerHeight - 20, window.innerHeight + 1],
    ['above the window', -1, 40],
  ])('says it in the bubble too where the sentence is %s, silently, until the next press', async (_, top, bottom) => {
    let presses = 0
    registrationAnswered(() => {
      presses += 1

      /* The second one never comes back, so the screen stays as the press left it. */
      return presses === 1 ? refused('registrationNotSentOpenAgain') : new Promise<Response>(() => {})
    })
    theSentenceStands(top, bottom)

    const user = setupUser()
    renderForm()
    await calledOffByAChange(user)

    /* It is drawn after the sentence is, so it is waited for. */
    await waitFor(() => {
      expect(theBubble()?.textContent).toBe(sr.registration.notSent)
    })
    expect(theBubble()?.firstElementChild).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getAllByRole('alert')).toHaveLength(1)

    await user.type(screen.getByLabelText(/^Ime$/), 'Vladimir')
    await user.click(screen.getByRole('button', { name: SEND }))

    expect(theBubble()).toBeNull()
    /* The room at the foot of the page stays, so nothing moves under him. */
    expect(document.querySelector('.toast')).not.toBeNull()
  }, SLOW)

  /* jsdom has no keyboard: what a telephone says of the part it shows is stood in (`components/seenPart.ts`). */
  it.each([
    ['under the keyboard', 0, window.innerHeight - 300, window.innerHeight - 200],
    ['above the part the reader has scrolled to', 200, 100, 150],
  ])('says it in the bubble where the sentence is in the window but %s', async (_, offsetTop, top, bottom) => {
    vi.stubGlobal(
      'visualViewport',
      Object.assign(new EventTarget(), { height: window.innerHeight - 300, offsetTop, scale: 1 }),
    )
    watched([() => refused('registrationNotSentOpenAgain'), () => did()])
    theSentenceStands(top, bottom)

    const user = setupUser()
    renderForm()
    await calledOffByAChange(user)

    /* It is drawn after the sentence is, so it is waited for. */
    await waitFor(() => {
      expect(theBubble()?.textContent).toBe(sr.registration.notSent)
    })
  }, SLOW)

  it('puts no bubble in the page where the whole sentence is in the window', async () => {
    watched([() => refused('registrationNotSentOpenAgain'), () => did()])
    theSentenceStands(0, window.innerHeight)

    const user = setupUser()
    renderForm()
    await calledOffByAChange(user)
    /* Asked once whatever the sentence brings with it has had its turn to be drawn. */
    await act(async () => {})

    expect(document.querySelector('.toast')).toBeNull()
  }, SLOW)

  it('translates the bubble that stands at a change of language, and does not show it anew', async () => {
    watched([() => refused('registrationNotSentOpenAgain'), () => did()])
    theSentenceStands(window.innerHeight - 20, window.innerHeight + 1)

    const user = setupUser()
    const router = await onTheRealRoute(user)
    await calledOffByAChange(user)
    await waitFor(() => {
      expect(theBubble()?.textContent).toBe(sr.registration.notSent)
    })
    const standing = theBubble()

    await act(() => router.navigate('/en/registracija'))

    await waitFor(() => {
      expect(theBubble()?.textContent).toBe(en.registration.notSent)
    })
    /* The same one, so its four seconds were not begun again and one that had gone would stay gone. */
    expect(theBubble()).toBe(standing)
  }, SLOW)

  it('takes the cursor to the wrong field on a press of Enter from another box', async () => {
    const user = setupUser()
    renderForm()

    await user.type(screen.getByLabelText(/^Prezime$/), 'Đurišić{Enter}')

    expect(screen.getByLabelText(/^Ime$/)).toHaveFocus()
  }, SLOW)

  it('holds a moment that arrives after the press until it is old enough', async () => {
    const { posted } = watched([() => did()])
    const arrive = heldBack()

    const user = setupUser()
    renderForm()

    await fillAndSend(user)
    expect(screen.getByText(sr.registration.sending)).toBeVisible()
    const arrived = performance.now()
    arrive()

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
    expect(bodies()).toEqual([expect.objectContaining({ formOpened: 'opening-late' })])
    expect(must(posted[0], 'the posting') - arrived).toBeGreaterThan(3000)
  }, SLOW)

  it('does not hold a moment that was there before the press', async () => {
    const { posted } = watched([() => did()])

    const user = setupUser()
    renderForm()

    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    const pressed = performance.now()
    await user.click(screen.getByRole('button', { name: SEND }))

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
    expect(must(posted[0], 'the posting') - pressed).toBeLessThan(2000)
  }, SLOW)

  it.each([
    ['the answer is lost on the way back', () => Promise.reject(new TypeError('no network'))],
    ['the server falls over', () => answeredWith(500)],
  ])('does not send again by itself where %s', async (_, answer) => {
    registrationAnswered(answer)

    const user = setupUser()
    renderForm()

    await fillAndSend(user)
    expect(await screen.findByRole('alert')).toBeVisible()
    await longerThanTheHold()

    expect(bodies()).toHaveLength(1)
    expect(openingsAsked()).toHaveLength(1)
  }, SLOW)

  it('keeps the new moment for the next press', async () => {
    watched([
      () => refused('registrationNotSentOpenAgain'),
      () => refused('theAddressIsTaken', 409),
      () => did(),
    ])

    const user = setupUser()
    renderForm()

    await fillAndSend(user)
    expect(await screen.findByRole('alert')).toBeVisible()
    await user.click(screen.getByRole('button', { name: SEND }))

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
    expect(bodies()[2]).toEqual(expect.objectContaining({ formOpened: 'opening-2' }))
    expect(openingsAsked()).toHaveLength(2)
  }, SLOW)

  it('goes on holding a late moment for the press after the one that was called off', async () => {
    const { posted } = watched([() => did()])
    const arrive = heldBack()

    const user = setupUser()
    const router = await onTheRealRoute(user)

    const arrived = performance.now()
    arrive()
    await act(() => router.navigate('/en/registracija'))
    await user.click(screen.getByRole('button', { name: en.registration.submit }))

    await waitFor(() => {
      expect(bodies()).toHaveLength(1)
    })
    expect(must(posted[0], 'the posting') - arrived).toBeGreaterThan(3000)
  }, SLOW)

  async function onTheRealRoute(user: ReturnType<typeof setupUser>) {
    const { router } = renderAt('/sr/registracija', 'visitor', null, undefined, OPEN)
    await screen.findByRole('heading', { level: 1, name: 'Registracija' })
    await fillAndSend(user)

    return router
  }

  it('sends nothing for a reader who has gone to another screen while it waited', async () => {
    watched([() => did()])
    const arrive = heldBack()

    const user = setupUser()
    const router = await onTheRealRoute(user)

    await act(() => router.navigate('/sr/takmicari'))
    arrive()
    await act(longerThanTheHold)

    expect(bodies()).toEqual([])
    expect(router.state.location.pathname).toBe('/sr/takmicari')
  }, SLOW)

  it('calls the sending off at a change of language, keeps what was typed and takes the next press', async () => {
    watched([() => refused('registrationNotSentOpenAgain'), () => did()])

    const user = setupUser()
    const router = await onTheRealRoute(user)
    await waitFor(() => {
      expect(openingsAsked()).toHaveLength(2)
    })

    await act(() => router.navigate('/en/registracija'))

    expect(screen.queryByText(en.registration.sending)).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent(en.registration.notSent)
    await act(longerThanTheHold)
    expect(bodies()).toHaveLength(1)
    expect(router.state.location.pathname).toBe('/en/registracija')
    expect(screen.getByDisplayValue('Vladan')).toBeVisible()

    await user.click(screen.getByRole('button', { name: en.registration.submit }))

    await waitFor(() => {
      expect(bodies()).toHaveLength(2)
    })
    expect(bodies()[1]).toEqual(expect.objectContaining({ mailLanguage: 'en' }))
  }, SLOW)

  it('says nothing at a change of language where nothing was being sent', async () => {
    watched([() => did()])

    const { router } = renderAt('/sr/registracija', 'visitor', null, undefined, OPEN)
    await screen.findByRole('heading', { level: 1, name: 'Registracija' })

    await act(() => router.navigate('/en/registracija'))

    expect(screen.queryByRole('alert')).toBeNull()
  }, SLOW)

  it('leaves the next press alone when the one it called off ends', async () => {
    let answer: (response: Response) => void = () => {}
    registrationAnswered(
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve
        }),
    )
    const arrive = heldBack()

    const user = setupUser()
    const router = await onTheRealRoute(user)

    await act(() => router.navigate('/en/registracija'))
    const again = screen.getByRole('button', { name: en.registration.submit })
    await user.click(again)
    arrive()
    await waitFor(() => {
      expect(bodies()).toHaveLength(1)
    })
    await act(longerThanTheHold)

    expect(screen.getByText(en.registration.sending)).toBeVisible()
    /* And the one called off says nothing over the one that is going. */
    expect(screen.queryByRole('alert')).toBeNull()
    await user.click(again)
    expect(bodies()).toHaveLength(1)

    await act(async () => {
      answer(did())
    })
  }, SLOW)

  it('asks for nothing more where the reader left while the request was out', async () => {
    let answer: (response: Response) => void = () => {}
    registrationAnswered(
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve
        }),
    )

    const user = setupUser()
    const router = await onTheRealRoute(user)
    await waitFor(() => {
      expect(bodies()).toHaveLength(1)
    })

    await act(() => router.navigate('/en/registracija'))
    /* Still out, and so still the one press: the screen goes on saying it is sending. */
    expect(screen.getByText(en.registration.sending)).toBeVisible()
    /* It may yet go through, so nothing says that it did not. */
    expect(screen.queryByRole('alert')).toBeNull()
    await act(async () => {
      answer(refused('registrationNotSentOpenAgain'))
    })
    await waitFor(() => {
      expect(screen.queryByText(en.registration.sending)).toBeNull()
    })
    await act(longerThanTheHold)

    expect(bodies()).toHaveLength(1)
    expect(openingsAsked()).toHaveLength(1)
    expect(screen.getByRole('alert')).toHaveTextContent(en.registration.notSent)
  }, SLOW)
})

function renderForm(today = OPEN, address = '/sr/registracija') {
  return render(
    <ClockProvider simulatedDay={today}>
      <I18nProvider locale="sr">
        {/* The address matters to the cases about a referral and to nothing else: a
            member who arrives by somebody's referral link arrives with the code in the
            path (since 25.10.2026) or in the old query, and that is the only fact the
            programme rests on. The two routes are the two the portal serves the screen
            at (`app/routeObjects.tsx`), so the screen reads the path's segment the way it
            does under the real router; that the real router serves the second one is held
            by its own case below, through `renderAt`. */}
        <MemoryRouter initialEntries={[address]}>
          <Routes>
            <Route path="/:locale/registracija" element={<Registration />} />
            <Route path="/:locale/registracija/:code" element={<Registration />} />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </ClockProvider>,
  )
}

const A_PHONE = '+381 64 765 4321'

async function fillEverythingExceptBirthDate(
  user: ReturnType<typeof setupUser>,
  {
    /** What is typed into both password boxes. Handed in for the one pair of cases about
     *  a secret with a space in it, which is a value the portal must not alter. */
    password = PASSWORD,
    /** And the one case beside them about a name with spaces, which the portal must
     *  still trim. Without that pair nothing tells „leave the password alone" apart from
     *  „leave everything alone". */
    firstName = 'Vladan',
    /** The telephone, typed unless it is left empty. The box for the Viber community starts ticked on
     *  this form (owner, PDL P36, 24.11.2026), which makes the telephone obligatory, so a walk that is
     *  not about the telephone has to carry one to get through at all. The cases about the box hand in
     *  `''` and say what they do with it. */
    phone = A_PHONE,
  }: /** ~~`picture`, left out where the case was about the picture being missing.~~ It
   *  went on 28.09.2026 with the field: the owner took the profile section out of the
   *  registration („Profilna sekcija se sa slikom i svojim recima izbacuje iz
   *  registracione forme - to ce clan popunjavati naknadno kad bude odobren"), so there
   *  is no picture here to leave out. */
  { password?: string; firstName?: string; phone?: string } = {},
) {
  await user.type(screen.getByLabelText(/^Ime$/), firstName)
  await user.type(screen.getByLabelText(/^Prezime$/), 'Đurišić')
  /* Obligatory since 20.08.2026: the register of members the association keeps
     by law asks for the father's name and for the number of an identity
     document, and neither is shown anywhere on the portal. */
  await user.type(screen.getByLabelText(/^Ime oca$/), 'Milan')
  await user.type(screen.getByLabelText(/^Broj ličnog dokumenta$/), '123456789')
  await user.type(screen.getByLabelText(/Adresa elektronske pošte/), 'vladan@primer.rs')
  await user.type(screen.getByLabelText(/^Lozinka$/), password)
  await user.type(screen.getByLabelText(/Ponovi lozinku/), password)
  /* Buttons since 11.08.2026, not a list: two answers worth seeing at once. */
  await user.click(screen.getByRole('radio', { name: 'Muški' }))
  /* Required since 31.07.2026: the shirt and the finisher medal are posted
     together once a member reaches twelve points, and a parcel needs an address.
     The same field is the address of residence in the register of members
     (owner, 20.08.2026). The telephone stands beside it; it is typed below unless
     the case hands in `phone: ''`. */
  await user.type(screen.getByLabelText(/^Poštanska adresa za slanje$/), 'Bulevar oslobođenja 12')
  if (phone !== '') {
    await user.type(screen.getByLabelText(/^Telefon/), phone)
  }
  /* The town carries the country: picked out of the codebook, which is what
     fills the one beside it (forms/PlaceField.tsx). */
  await user.type(screen.getByLabelText(/^Mesto$/), 'Beograd')
  /* The category is NOT touched here: the form opens on the one for the member's age (owner, PDL
     24.11.2026), so every case that sends without choosing sends the age category. */
  /* ~~The picture stood here, to the left of the box below.~~ The owner took it out of
     the registration on 28.09.2026; it is given to `POST /api/me/photo` once the account
     is live, and `member/ProfilePicture.tsx` is the screen that sends it. */
  /* ~~The biography was typed here.~~ It left the form on 28.09.2026 with the picture,
     and is written afterwards on `member/ProfileBio.tsx`. */
  await user.selectOptions(screen.getByLabelText(/Veličina majice/), 'XXXL')
  await user.click(screen.getByLabelText(/zdravstveno stanje/))
}

describe('Registration is never shut', () => {
  /* Owner, 27.09.2026 (PDL, „Zabrana registracije pre 01.10.2026 se SKIDA"): „Zapravo bih
     najradije da skinem tu zabranu i da mogu prijave odmah da krenu, a svakako niko nece
     pristupiti ovome pre nego sto sajt bude live 1.10." This block held the two cases that
     used to prove the opposite: a page saying the form was not open yet, drawn while
     `registrationOpen(today)` read false off the browser's own clock. That branch is gone,
     and what replaces it is not silence but its own claim, tested on both sides of the date
     it used to divide - a form that existed on one side of 15 October only must now be shown
     to exist on both, which is a different thing from no longer being hidden on the side it
     was hidden on. */
  it.each([
    ['well before 15 October', '2026-09-20'],
    ['after 15 October', OPEN],
  ])('renders the form %s, not the page that used to say it was shut', (_when, today) => {
    renderForm(today)

    expect(screen.getByRole('heading', { level: 1, name: 'Registracija' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Pošalji prijavu' })).toBeVisible()
    expect(
      screen.queryByRole('heading', { name: 'Registracija još nije otvorena' }),
    ).not.toBeInTheDocument()
  })

  it('renders it through the real route as well, on a day before October', async () => {
    /* Through `renderAt` and the real route table rather than through `renderForm`, which is
       what the deleted case „is shut on the route on a day before October" measured: a
       review of an earlier branch found this screen's date once read off the calendar
       rather than off the route it was meant to guard (21.09.2026). There is no date left
       that changes the answer here, and that absence is the point being measured now. */
    renderAt('/sr/registracija', 'visitor', null, undefined, '2026-09-20')

    expect(await screen.findByRole('heading', { level: 1, name: 'Registracija' })).toBeVisible()
  })

  it.each(['/sr/registracija/7f07b38ff7ee7543', '/en/registracija/7f07b38ff7ee7543'])(
    'renders it through the real route at the address with a referral code in it, %s',
    async (address) => {
      /* The address the portal shares since 25.10.2026 (owner, 22.10.2026), served by the real
         route table: a table that lost `registracija/:code` answers it with the page that is not
         there, and every case above that hands `renderForm` its own two routes would still pass. */
      renderAt(address, 'visitor', null, undefined, OPEN)

      /* Waited for through the first heading, which both the page and the page that is not there
         have, and then read: a table without the route fails on the name and not on the clock. */
      const heading = await screen.findByRole('heading', { level: 1 })

      expect(heading).toHaveTextContent(address.startsWith('/en') ? 'Registration' : 'Registracija')
      expect(screen.getByLabelText(/Datum rođenja|Date of birth/)).toBeVisible()
    },
  )
})

describe('Registration once it is open', () => {
  it('renders the JSON definition, with sizes from XS to XXXL', () => {
    renderForm()

    expect(screen.getByRole('heading', { level: 1, name: 'Registracija' })).toBeVisible()
    expect(screen.getByRole('option', { name: 'XS' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'XXXL' })).toBeInTheDocument()
  })

  it('writes the date of birth as dd/mm/gggg and puts the slashes in itself', async () => {
    const user = setupUser()
    renderForm()

    const birth = screen.getByLabelText(/Datum rođenja/)
    await user.type(birth, '12041985')

    expect(birth).toHaveValue('12/04/1985')
  })

  it('refuses a date that does not exist', async () => {
    const user = setupUser()
    renderForm()

    await user.type(screen.getByLabelText(/Datum rođenja/), '31022027')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(screen.getByText('Unesi datum u obliku dd/mm/gggg.')).toBeVisible()
  })

  it('asks for a parent as soon as the date says the competitor is under sixteen', async () => {
    const user = setupUser()
    renderForm()

    const birth = screen.getByLabelText(/Datum rođenja/)
    expect(screen.queryByLabelText(/roditelja ili staratelja/)).not.toBeInTheDocument()

    await user.type(birth, '01012015')
    expect(screen.getByLabelText(/roditelja ili staratelja/)).toBeVisible()

    await user.clear(birth)
    await user.type(birth, '01011990')
    expect(screen.queryByLabelText(/roditelja ili staratelja/)).not.toBeInTheDocument()
  })

  it('forgets what it was told about a parent the moment it stops asking', async () => {
    /* Owner, 28.09.2026: „Ukoliko ukucam greskom 2026 godinu za koju mi trazi povezano
       lice, a onda promenim na 2006 godinu za koju mi ne trazi, bitno mi je da se ne
       cuvaju nepotrebni podaci o staratelju koje sam mozda uneo pa izgubio uvid u
       njih." His reason is the whole of it and it is not tidiness: he has lost sight of
       them. A third person named in a form nobody can see any more is a record with
       nothing holding it up (PDL P23 collects nothing that is not needed).

       BOTH DIRECTIONS, AND THE SECOND IS THE ONE THAT SHOWS. Going back to an age that
       asks again has to give EMPTY boxes; a form that hands back what was typed is the
       fault itself wearing the look of a convenience. Measured in a browser on
       28.09.2026 before the change, both came back - „Milan Đurišić" and „father" - so
       this case fails on the code as it stood.

       THE OTHER HOME OF THE SAME FACT IS THE BODY, and it is asserted separately, in
       „sends nothing about a parent…" below. Only one of the two was ever broken:
       `onScreen` has left hidden fields out of what is sent since it was written, so a
       case that looked only at the body passed the whole time the box still said the
       name. One of them alone says nothing about the other. */
    const user = setupUser()
    renderForm()

    const birth = () => screen.getByLabelText(/Datum rođenja/)

    await user.type(birth(), '01012015')
    await user.type(screen.getByLabelText(/roditelja ili staratelja/), 'Milan Đurišić')
    await user.selectOptions(screen.getByLabelText(/Srodstvo/), 'father')

    expect(screen.getByLabelText(/roditelja ili staratelja/), 'the form never took the name')
      .toHaveValue('Milan Đurišić')

    await user.clear(birth())
    await user.type(birth(), '01011990')

    expect(screen.queryByLabelText(/roditelja ili staratelja/)).not.toBeInTheDocument()

    await user.clear(birth())
    await user.type(birth(), '01012015')

    expect(screen.getByLabelText(/roditelja ili staratelja/), 'the name came back with the field')
      .toHaveValue('')
    expect(screen.getByLabelText(/Srodstvo/), 'the relationship came back with the field')
      .toHaveValue('')
  })

  it('does not scold an empty parent box it emptied itself', async () => {
    /* The other half of forgetting, and it is not the same half: the VALUE goes, and the
       message about the value has to go with it. Left behind, it comes back when the
       field does, and „Ovo polje je obavezno." then stands under a box that is empty
       only because the form emptied it, over an answer nobody was asked for again. That
       is the „jezivo, prenapadno" the owner threw out on 12.08.2026 arriving by a back
       door.

       The message has to be raised first for there to be anything to lose, which is why
       this sends the form once with the parent left blank. */
    const user = setupUser()
    renderForm()

    const birth = () => screen.getByLabelText(/Datum rođenja/)

    await user.type(birth(), '01012015')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(screen.getByLabelText(/roditelja ili staratelja/), 'the parent was never refused')
      .toHaveAttribute('aria-invalid', 'true')

    await user.clear(birth())
    await user.type(birth(), '01011990')
    await user.clear(birth())
    await user.type(birth(), '01012015')

    expect(screen.getByLabelText(/roditelja ili staratelja/), 'the message came back with the field')
      .toHaveAttribute('aria-invalid', 'false')
  }, SLOW)

  it('asks the parent which of the three they are', async () => {
    /* Owner, 31.07.2026 and again 11.08.2026: the signature is kept with the
       relationship („padajući izbor: majka, otac, staratelj"), the date and time
       and the address it came from. The terms and the rulebook say the
       relationship is chosen and the privacy policy says what is kept with the
       signature; the form asked for the name and never for the relationship, so
       the portal promised a choice it never offered. */
    const user = setupUser()
    renderForm()

    expect(screen.queryByLabelText(/Srodstvo/)).not.toBeInTheDocument()

    await user.type(screen.getByLabelText(/Datum rođenja/), '01012015')

    const kinship = screen.getByLabelText(/Srodstvo/)

    /* A list and not buttons: the decision says „padajući izbor" and it has not
       been changed, unlike the gender and the category, which the owner turned
       into buttons on 11.08.2026 and said so. */
    expect(kinship.tagName).toBe('SELECT')
    expect(within(kinship).getAllByRole('option').map((one) => one.getAttribute('value'))).toEqual([
      '',
      'mother',
      'father',
      'guardian',
    ])
    /* And it is asked for, like the signature beside it. */
    expect(kinship).toHaveAttribute('aria-required', 'true')
  })

  it('takes the message off a field a date of birth has just freed', async () => {
    /* The fourth of the four rules by which one field decides another (ADL A21),
       and the one a list written by hand left out. Measured by a round on
       23.08.2026: press „Pošalji prijavu" on an empty form and „Broj ličnog
       dokumenta" is asked for and says so; type a date of birth under sixteen and
       the form stops asking, while the message and `aria-invalid` stayed on. The
       screen then says the field is wrong and that nothing is being asked of it,
       in the same breath.

       On the real registration form and not a made-up one, because this is the
       only form on the portal carrying `optionalWhenYoungerThan`, and a definition
       written inside a test would leave the real one free to lose the rule. */
    const user = setupUser()
    renderForm()

    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    const document = screen.getByLabelText(/^Broj ličnog dokumenta$/)

    expect(document).toHaveAttribute('aria-required', 'true')
    expect(document).toHaveAttribute('aria-invalid', 'true')
    expect(must(document.getAttribute('aria-describedby'), 'what describes the document')).toContain(
      'error',
    )

    await user.type(screen.getByLabelText(/Datum rođenja/), '01012015')

    expect(
      document,
      'the form goes on asking for a document a child has not got',
    ).not.toHaveAttribute('aria-required')
    expect(document, 'the field still reads as wrong').toHaveAttribute('aria-invalid', 'false')
    /* And the words themselves are gone, not only the flag beside them. */
    expect(
      document.getAttribute('aria-describedby'),
      'the message stands under a field the form has stopped asking about',
    ).not.toContain('error')
  })

  it('keeps who brought a member who arrived by a referral link', async () => {
    /* The address said `?preporuka=` and nothing read it. The link was written
       on the membership screen, printed for the member to share, and the one
       fact the whole programme rests on was dropped at the door: no record
       could say who brought whom, so no credit could ever be worked out, and
       the balance beside the link was the string „0" written out.
     *
       Owner, 12.08.2026: the link brings 5 EUR / 600 RSD „po novom članu koji
       se registrovao preko tog linka i članarina mu je postala aktivirana prvi
       naredni put". This is the first half. The second half is `active` on the
       membership screen. */
    const user = setupUser()
    renderForm(OPEN, '/sr/registracija?preporuka=7f07b38ff7ee7543')

    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
    expect(screen.getByText(/zabeležena kao preporuka/)).toBeVisible()
    /* And whoever brought them is not named: the code belongs to that member,
       not to this one. */
    expect(screen.queryByText(/7f07b38ff7ee7543/)).not.toBeInTheDocument()
  }, SLOW)

  it.each([
    ['a link that lost its code while being copied', '/sr/registracija?preporuka='],
    ['a code of the wrong shape', '/sr/registracija?preporuka=nemaovakvogkoda'],
    ['anything at all', '/sr/registracija?preporuka=%22%3E%3Cimg+src%3Dx+onerror%3Dalert(1)%3E'],
  ])('refuses %s', async (_what, address) => {
    /* `get` answers the empty string for a parameter with nothing after it, not
       null, so the first of these was recorded as a referral: somebody was told
       „Prijava je zabeležena kao preporuka" over a credit nobody could ever be
       paid, and `referredBy: ''` went out, a third state the record's own type
       does not have.

       The third arrived word for word in what is sent, sixty eight characters of
       it. React draws none of it and nothing puts it in an address, so it is not
       an attack today; it becomes one the day a backend keeps it and an
       administration screen writes out who brought whom. */
    const user = setupUser()
    renderForm(OPEN, address)

    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
    expect(screen.queryByText(/zabeležena kao preporuka/)).not.toBeInTheDocument()
  }, SLOW)

  it('leaves the form behind when it is sent, so the way back does not offer it again', async () => {
    /* The sixth screen that confirms a sending, and the last one still holding its
       confirmation in itself. Owner, 06.09.2026: „Popravi isto kao ostalih pet." Left as it
       was, one press forward brought the form back filled in, and this form carries the
       password, the electronic address, the street and the number of an identity document.

       Two presses, because the fault lives one step deep: without the replacing, the first
       press still lands on the level and only the second finds the form (review,
       06.09.2026). Drawn through the portal's own router rather than the memory one above,
       since the question is about history and only that router has any. */
    const user = setupUser()
    const { router } = renderAt('/sr/registracija', 'visitor', null, undefined, OPEN)

    const form = router.state.location.pathname

    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()

    /* **And only two facts made the journey.** The whole of this change is what does not
       travel, and nothing measured it: written as `{ ...values, ... }` the entry would carry
       the password and the number of an identity document, and no case would fall, because
       neither is ever drawn and „never on the screen" does not reach them. The browser keeps
       this entry and hands it back when a session is restored, on the machine the member
       typed on (review, 06.09.2026; ADL A12 keeps the document number as the most sensitive
       thing the portal holds).

       Asserted as the whole of what is there, not as „the password is absent": a list of
       what must not be in it is a list somebody has to remember to extend. */
    expect(router.state.location.state).toEqual({
      sent: { email: 'vladan@primer.rs', referred: false },
    })

    await router.navigate(-1)

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr')
    })

    await router.navigate(-1)

    expect(router.state.location.pathname).not.toBe(form)
  }, SLOW)

  it('says nothing about a referral to somebody who arrived without one', async () => {
    const user = setupUser()
    renderForm()

    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
    expect(screen.queryByText(/zabeležena kao preporuka/)).not.toBeInTheDocument()
  }, SLOW)

  it('will not submit when the two passwords differ', async () => {
    const user = setupUser()
    renderForm()

    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.clear(screen.getByLabelText(/Ponovi lozinku/))
    await user.type(screen.getByLabelText(/Ponovi lozinku/), A_DIFFERENT_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(screen.getByText('Ne poklapa se sa prethodnim poljem.')).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Prijava je zabeležena' })).not.toBeInTheDocument()
  }, SLOW)

  it('takes a photograph as proof, and lets it be taken back', async () => {
    const user = setupUser()
    /* The form for a result is drawn only where the server names a season open for a report, and the
       server answers that of a signed-in member only (PDL P9, 24.11.2026). */
    theCookieNames({ role: 'competitor', memberNumber: '000007' })
    render(
      <ClockProvider>
        <I18nProvider locale="sr">
          <MemoryRouter>
            <SessionProvider initialMemberNumber="000007">
              <NewResult />
            </SessionProvider>
          </MemoryRouter>
        </I18nProvider>
      </ClockProvider>,
    )

    const field = inputElement(await proofBox(user, 'Slika'))
    const file = new File(['sadržaj'], 'sat.jpg', { type: 'image/jpeg' })

    await user.upload(field, file)
    /* A field holding nothing answers `null` here and one that was emptied
       answers a list of length nought, and both mean the same thing: no
       photograph was taken. Read as the empty list, so that either way this
       fails saying the list was empty rather than passing on an undefined. */
    expect(first(field.files ?? []).name).toBe('sat.jpg')

    /* Taken back by the cross beside it, and opened again it holds nothing. */
    await user.click(screen.getByRole('button', { name: sr.form.proof.dropPhoto }))
    expect(inputElement(await proofBox(user, 'Slika')).files).toHaveLength(0)
  })

  it('puts the confirmation box before the words it confirms', () => {
    renderForm()

    const box = screen.getByLabelText(/zdravstveno stanje/)
    const label = must(
      must(box.parentElement, 'a parent').querySelector('label'),
      'a label beside the box',
    )

    expect(box.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('says what happens next once the form is correct, and never the password', async () => {
    const user = setupUser()
    renderForm()

    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
    /* The address the letter went to, what it is for, where to look if it does
       not arrive, and a way to ask for another one (PDL P22). */
    expect(screen.getByText(/vladan@primer\.rs/)).toBeVisible()
    /* ONE place says it: inside the sentence about the letter (owner, 21.10.2026). It used to be a
       line of its own under it, and `getByText` would then have found two. */
    expect(screen.getAllByText(/neželjenu poštu/)).toHaveLength(1)
    expect(screen.getByText(/neželjenu poštu/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Pošalji potvrdu ponovo' })).toBeVisible()

    /* And never what was typed. This screen used to print every field under its
       own name in the code, the password among them, in plain sight.

       It looks for the very value this case typed, not for a copy of it written
       out here: a literal beside a derived password is two sources for one
       value, and the moment they drift this line searches the screen for a
       string nobody ever typed and passes without looking at anything. */
    expect(screen.queryByText(PASSWORD, { exact: false })).not.toBeInTheDocument()
    expect(screen.queryByText('password')).not.toBeInTheDocument()

    /* Asking for the letter again says so and stays where it is. It used to
       empty the confirmation and hand back a blank form, so nothing said the
       letter had gone out and everything typed was lost. What it says, and that it
       says it only once the server has answered, is the next block's. */
    await user.click(screen.getByRole('button', { name: 'Pošalji potvrdu ponovo' }))
    expect(await screen.findByText(sr.registration.resent)).toBeVisible()
    expect(screen.getByText(/vladan@primer\.rs/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Pošalji prijavu' })).not.toBeInTheDocument()
  }, SLOW)
})

/**
 * THE LETTER ASKED FOR AGAIN, WHICH THE BUTTON SAID IT HAD SENT AND HAD NOT (PENDING stavka 26).
 *
 * <p>The button used to do `setResent(true)` and nothing else: the sentence under it told a member
 * that the confirmation had gone out again while no request had been made, and the case that held
 * the button (`says what happens next ...` above) only looked for that sentence, so it passed on
 * the lie. <b>What is measured here is what CROSSES THE WIRE</b>, which is the half that case
 * could not see: the request is recorded by the server the cases stand in front of, and its path,
 * its verb and its body are read back out of that record.
 *
 * <p><b>What the server answers is the same for every address</b> (`EmailConfirmationApi.resend`:
 * 204 whether the address belongs to nobody, to somebody already confirmed or to somebody waiting
 * on exactly this message, so that the route is no oracle for which addresses are members). A 204
 * therefore says „received", not „sent", and the sentence under the button says what that is worth:
 * <b>if</b> the address is still waiting, a message went out. The shape is `forgottenPassword.done`'s
 * for the same reason, and the words are a proposal of the author of this change (approved by the
 * coordinator) and not the owner's.
 *
 * <p><b>The address sent is the one the letter went to</b>, which is the only address this screen
 * holds: the form that took it is gone, replaced in the history by this confirmation
 * (`useSend`), and the entry carries two facts and the address is one of them.
 */
describe('the letter asked for again', () => {
  async function registered(user: ReturnType<typeof setupUser>) {
    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))
    await screen.findByRole('heading', { name: 'Prijava je zabeležena' })
  }

  const ASK = { name: 'Pošalji potvrdu ponovo' }

  it('is asked of the server, with the address the letter went to, as a POST', async () => {
    const user = setupUser()
    renderForm()

    await registered(user)

    expect(resendsSent(), 'asking happened before the button was pressed').toHaveLength(0)

    await user.click(screen.getByRole('button', ASK))

    expect(await screen.findByText(sr.registration.resent)).toBeVisible()

    const sent = must(resendsSent()[0], 'the request that asks for the letter again')

    expect(resendsSent()).toHaveLength(1)
    expect(sent.init?.method).toBe('POST')
    /* The whole body and not the key that is expected in it: `ResendTyped` has one component, and a
       second key sent beside it is a key nothing reads, which is the shape the registration body
       is written out name by name to make impossible. */
    expect(JSON.parse(String(sent.init?.body))).toEqual({ email: 'vladan@primer.rs' })
  }, SLOW)

  it('says nothing is sent until the server has answered, and says it is being asked', async () => {
    const holding: { answer: ((response: Response) => void) | null } = { answer: null }

    resendAnswer = () =>
      new Promise<Response>((resolve) => {
        holding.answer = resolve
      })

    const user = setupUser()
    renderForm()

    await registered(user)
    await user.click(screen.getByRole('button', ASK))

    /* While the request is out, which is the only moment the old behaviour is visible: it drew
       the sentence on the press. */
    expect(await screen.findByText(sr.registration.resending)).toBeVisible()
    expect(screen.queryByText(sr.registration.resent)).toBeNull()
    expect(screen.getByRole('button', ASK)).toHaveAttribute('aria-disabled', 'true')

    must(holding.answer, 'the answer the server was holding')(did())

    expect(await screen.findByText(sr.registration.resent)).toBeVisible()
    expect(screen.queryByText(sr.registration.resending)).toBeNull()
    /* And it goes once, like the registration: the sentence replaces the button, which is what
       keeps one member from asking the mail relay for a letter per press. */
    expect(screen.queryByRole('button', ASK)).toBeNull()
  }, SLOW)

  it('sends one request however many times the button is pressed while it is out', async () => {
    /* The ref and not the state, for the reason the registration carries: two presses that arrive
       before a redraw both read the state as not sending. The ordinary double press is what is
       measured, and that the guard lets go once the answer is here is the case below. */
    const holding: { answer: ((response: Response) => void) | null } = { answer: null }

    resendAnswer = () =>
      new Promise<Response>((resolve) => {
        holding.answer = resolve
      })

    const user = setupUser()
    renderForm()

    await registered(user)
    await user.click(screen.getByRole('button', ASK))
    await user.click(screen.getByRole('button', ASK))
    await user.click(screen.getByRole('button', ASK))

    expect(resendsSent()).toHaveLength(1)

    must(holding.answer, 'the answer the server was holding')(did())
    await screen.findByText(sr.registration.resent)
  }, SLOW)

  it.each([
    ['a bare 400', () => answeredWith(400), sr.server.malformed],
    ['a 403, which is the token the server did not recognise', () => answeredWith(403), sr.server.rejected],
    ['a 500', () => answeredWith(500), sr.server.wrong.replace('{status}', '500')],
    [
      'no answer at all',
      () => {
        throw new TypeError('Failed to fetch')
      },
      sr.server.nothing,
    ],
  ])('says what came back, and not that the letter went, on %s', async (_what, answer, words) => {
    resendAnswer = answer

    const user = setupUser()
    renderForm()

    await registered(user)
    await user.click(screen.getByRole('button', ASK))

    expect(await screen.findByText(words)).toBeVisible()
    expect(screen.queryByText(sr.registration.resent)).toBeNull()
    /* The button stays, because the letter has not gone and the one way to get it is to ask. */
    expect(screen.getByRole('button', ASK)).toBeVisible()
    expect(screen.getByRole('button', ASK)).not.toHaveAttribute('aria-disabled', 'true')
  }, SLOW)

  it('puts the keyboard on the sentence when the sentence replaces the button', async () => {
    /* A control taken out of the document under the focus drops a keyboard reader to the top of
       the page, and the sentence is where he was looking (WCAG 2.2 SC 2.4.3). */
    const user = setupUser()
    renderForm()

    await registered(user)
    await user.click(screen.getByRole('button', ASK))

    expect(await screen.findByText(sr.registration.resent)).toHaveFocus()
  }, SLOW)

  it('takes the last refusal off the screen while the next request is out', async () => {
    /* MEASURED WHILE THE SECOND REQUEST IS STILL IN FLIGHT, which is the only moment the fault
       exists and the registration's own case says so in the same words: once the answer arrives
       the sentence under the button is replaced either way, so a case that looked afterwards would
       measure nothing. Left standing, somebody who pressed again reads the old refusal over a
       request that has not been answered and cannot tell which press it is about. */
    resendAnswer = () => answeredWith(500)

    const user = setupUser()
    renderForm()

    await registered(user)
    await user.click(screen.getByRole('button', ASK))
    await screen.findByText(sr.server.wrong.replace('{status}', '500'))

    const holding: { answer: ((response: Response) => void) | null } = { answer: null }

    resendAnswer = () =>
      new Promise<Response>((resolve) => {
        holding.answer = resolve
      })

    await user.click(screen.getByRole('button', ASK))

    expect(await screen.findByText(sr.registration.resending)).toBeVisible()
    expect(screen.queryByText(sr.server.wrong.replace('{status}', '500'))).toBeNull()

    must(holding.answer, 'the answer the server was holding')(did())

    expect(await screen.findByText(sr.registration.resent)).toBeVisible()
  }, SLOW)

  it('says there were too many attempts when this address has asked three times in the hour', async () => {
    /* The one reason the route names (owner, 21.11.2026), the same for every address. */
    resendAnswer = () => refused('tooManyAttempts', 429)

    const user = setupUser()
    renderForm()

    await registered(user)
    await user.click(screen.getByRole('button', ASK))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^Previše pokušaja\. Pokušaj ponovo za sat vremena\.$/,
    )
    expect(screen.queryByText(sr.registration.resent)).toBeNull()
  }, SLOW)

  it('lets the next press through after a refusal, and then says it', async () => {
    resendAnswer = () => answeredWith(500)

    const user = setupUser()
    renderForm()

    await registered(user)
    await user.click(screen.getByRole('button', ASK))
    await screen.findByText(sr.server.wrong.replace('{status}', '500'))

    resendAnswer = () => did()
    await user.click(screen.getByRole('button', ASK))

    expect(await screen.findByText(sr.registration.resent)).toBeVisible()
    /* The refusal is gone with the press that followed it, and not left standing under a sentence
       that says the opposite. */
    expect(screen.queryByText(sr.server.wrong.replace('{status}', '500'))).toBeNull()
    expect(resendsSent()).toHaveLength(2)
  }, SLOW)
})

describe('the address, at the moment of joining', () => {
  /* Required since 31.07.2026: the shirt and the finisher medal are posted
     together once a member reaches twelve points, and a parcel needs an
     address. */
  it('will not let the form through without it', async () => {
    const user = setupUser()
    renderForm()

    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12031990')
    await user.clear(screen.getByLabelText(/^Poštanska adresa za slanje$/))
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(screen.queryByRole('heading', { name: 'Prijava je zabeležena' })).not.toBeInTheDocument()
    /* ~~And the summary above the form links to it.~~ The summary went on 28.09.2026;
       the cursor goes to the field instead (`forms/FormRenderer.tsx`, `owed`). This is
       the real form's version of that road, and the strongest shape it can take here:
       everything else on the form is answered, so the address is the ONE field that is
       wrong, and a cursor that merely went to the top of the form would fail. */
    const address = screen.getByLabelText(/^Poštanska adresa za slanje$/)

    expect(address).toHaveFocus()
    expect(address).toHaveAttribute('aria-invalid', 'true')
  }, SLOW)
})

describe('the biography', () => {
  it('is not asked for here at all, and the form goes through without it', async () => {
    /* Owner, 28.09.2026: „Profilna sekcija se sa slikom i svojim recima izbacuje iz
       registracione forme - to ce clan popunjavati naknadno kad bude odobren."

       ~~It was asked for at the moment of joining (owner, 31.07.2026), because before
       that it was a field somewhere in the member area that most people never found.~~
       The panel under Settings is that field's home now, and it is the one the owner
       decided on for a refused biography on 15.08.2026, so the words are written where
       they are also corrected.

       BOTH HALVES, for the reason the picture's case beside this one gives: that the box
       is not drawn is what was asked for, and that the form SENDS without it is what says
       the field was taken out rather than hidden behind a rule that still refuses. */
    const user = setupUser()
    renderForm()

    expect(screen.queryByLabelText(/Svojim rečima/)).toBeNull()
    /* And the words are gone from the whole screen, not only from a box: a legend or a
       summary line still saying them would read as a field nobody can find. */
    expect(screen.queryByText(/Svojim rečima/)).toBeNull()

    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12031990')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
  }, SLOW)

  it('takes the whole profile section with it, so no empty part of the form is left', () => {
    /* The picture and the words were the two fields of one group, and a group is the
       fields that stand in it: „Profilna sekcija" is what the owner named, not two fields
       that happened to share a legend. Held here as well as in `fieldHint.test.tsx`,
       because that file reads the definition and this one reads the screen - a legend
       drawn from somewhere else would pass there and fail here.

       AND A GROUP THAT SHOULD BE THERE IS ASKED FOR FIRST, because „no group called
       Profil" is satisfied by a screen that draws no groups at all: a form that failed
       to render, a renderer that stopped drawing legends, a blank page. An absence can
       always be satisfied by nothing being there, so it is asked beside a presence. */
    renderForm()

    expect(screen.getByRole('group', { name: 'Takmičenje' })).toBeVisible()
    expect(screen.queryByRole('group', { name: 'Profil' })).toBeNull()
  })
})

describe('the profile picture', () => {
  it('is not asked for here at all, and the form goes through without one', async () => {
    /* Owner, 28.09.2026: „Profilna sekcija se sa slikom i svojim recima izbacuje iz
       registracione forme - to ce clan popunjavati naknadno kad bude odobren."

       ~~It was obligatory from the day the list of obligatory fields was written (PDL
       P8) and kept its place in the layout on 11.08.2026~~, and the case that stood here
       refused a registration without it. What did NOT change is that a picture is still
       approved and still cropped the same way: `member/ProfilePicture.tsx` sends it to
       `POST /api/me/photo` once the account is live, and the queue decides it there.

       BOTH HALVES, because either alone is half a guard. That the field is not drawn is
       what the owner asked for; that the form SENDS without it is what says the field
       was taken out rather than merely hidden behind a rule that still refuses. A field
       left in the definition and not drawn would pass the first and fail the second. */
    const user = setupUser()
    renderForm()

    expect(screen.queryByLabelText(/Profilna slika/)).toBeNull()
    /* And the label is gone from the whole screen, not only from a box: a legend or a
       summary line still saying it would read as a field the member cannot find. */
    expect(screen.queryByText(/Profilna slika/)).toBeNull()

    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
  }, SLOW)
})

describe('the country a member lives in', () => {
  it('is refused when the town was typed by hand and no country was picked', async () => {
    /* The country has no field of its own: the town carries it (PDL P6). What
       that cost was the rule that used to stand on the country field: a town the
       codebook does not know leaves the country as the form opened it, which is
       empty, and the registration went through with no country at all. The price
       and the way of paying it hang on it (PDL P8), and a member with no country
       is offered PayPal, which must never be offered to a member from Serbia. */
    const user = setupUser()
    renderForm()

    await user.type(screen.getByLabelText(/^Ime$/), 'Vladan')
    await user.type(screen.getByLabelText(/^Prezime$/), 'Đurišić')
    await user.type(screen.getByLabelText(/^Ime oca$/), 'Milan')
    await user.type(screen.getByLabelText(/^Broj ličnog dokumenta$/), '123456789')
    await user.type(screen.getByLabelText(/Adresa elektronske pošte/), 'vladan@primer.rs')
    await user.type(screen.getByLabelText(/^Lozinka$/), PASSWORD)
    await user.type(screen.getByLabelText(/Ponovi lozinku/), PASSWORD)
    await user.click(screen.getByRole('radio', { name: 'Muški' }))
    await user.type(screen.getByLabelText(/^Poštanska adresa za slanje$/), 'Bulevar oslobođenja 12')
    /* A hamlet of two hundred people that no codebook of the world has heard
       of, which is exactly what the field is allowed to take. */
    await user.type(screen.getByLabelText(/^Mesto$/), 'Zaseok pod brdom')
    /* The Viber box opens ticked, so the telephone is typed (owner, PDL P36, 24.11.2026). */
    await user.type(screen.getByLabelText(/^Telefon/), A_PHONE)
    await user.click(screen.getByRole('radio', { name: 'Starosna' }))
    await user.selectOptions(screen.getByLabelText(/Veličina majice/), 'XXXL')
    await user.click(screen.getByLabelText(/zdravstveno stanje/))
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(screen.getByText('Izaberi državu uz mesto.')).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Prijava je zabeležena' })).toBeNull()

    /* And it goes through once the country is answered. */
    await user.selectOptions(screen.getByRole('combobox', { name: /^Država/ }), 'RS')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
  }, SLOW)
})

describe('an empty form', () => {
  it('draws no list of what is wrong above it, and puts the cursor in it instead', async () => {
    /* THE OWNER'S OWN SCREEN AND THE ONE HE PHOTOGRAPHED. 28.09.2026, over a picture of
       „Prijava nije poslata. Popravi ova polja:" with eleven links under it: „U strani
       registracije (a i na svim ostalim stranama) zbirne greske kao u prilogu ne treba
       da se pojavljuju. Dovoljna je validacija na nivou polja kako je sad u
       Registraciji."

       An empty registration is the worst case there is for this - fourteen fields are
       wrong at once - so if the box is ever rebuilt it is rebuilt here. Measured before
       the change: the box was 437px tall at 360, 412 at 768 and 387 at 1280, and the
       whole form sat under it.

       Asked as „is there anything announcing itself above the form" rather than by
       class name: what he objected to is the thing that hits the eye first, and one
       built again under another class would be the same thing to him and to a screen
       reader. The two halves of the replacement are asserted beside it, so a case that
       merely deleted the box could not pass: the field says what is wrong with it, and
       the cursor is put there. */
    const user = setupUser()
    renderForm()

    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(screen.queryByRole('alert'), 'a summary of broken fields came back')
      .not.toBeInTheDocument()
    expect(screen.queryByText(/Popravi ova polja/), 'the words of the summary came back')
      .toBeNull()

    const first = screen.getByLabelText(/^Ime$/)

    expect(first, 'the keyboard was left at the top of the document').toHaveFocus()
    expect(
      must(document.getElementById('field-firstName-error'), 'what the first field points at'),
      'the field says nothing about what is wrong with it',
    ).toHaveTextContent('Ovo polje je obavezno.')
  }, SLOW)

  it('says the town is missing, and not that a country was not chosen', async () => {
    /* The town and the country are one field and two controls, so the rule about
       the country was written beside the rule about the town and then over the
       top of it: an empty form said „Izaberi državu uz mesto." under a box
       nobody had typed into. The answer to that is to type the town, and the
       sentence sent whoever read it to the other control (WCAG 2.2 SC 3.3.1). */
    const user = setupUser()
    renderForm()

    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(screen.queryByText('Izaberi državu uz mesto.')).toBeNull()

    const town = screen.getByLabelText(/^Mesto$/)
    const said = must(town.getAttribute('aria-describedby'), 'what the town is described by')

    expect(town).toHaveAttribute('aria-invalid', 'true')
    expect(document.getElementById(said.split(' ').filter((one) => one.endsWith('-error'))[0] ?? ''))
      .toHaveTextContent('Ovo polje je obavezno.')
    /* And the country is not the one being pointed at. */
    expect(screen.getByRole('combobox', { name: /^Država/ })).toHaveAttribute('aria-invalid', 'false')
  })

  it('never shows a visitor the mark where the link to the rulebook goes', async () => {
    /* ~~And names the confirmation in the summary of errors without the mark in it.~~
       The summary went on 28.09.2026, and with it the one place on this form that had
       to write the name of a field WITHOUT its link: a link inside a link is not a
       thing, so the list wrote the plain words instead (`forms/worded.tsx`,
       `plainWords`). Nothing on the registration asks for that shape any more, and
       `plainWords` is measured where it still has a reader, in
       `forms/FormRenderer.test.tsx` and on `pages/admin/EntityEditor.tsx`.

       WHAT SURVIVES IS THE HALF THAT IS ABOUT A VISITOR: the sentence carries `{link}`
       where the link goes, and „Potvrđujem da poznajem {link} i da mi
       zdravstveno stanje dozvoljava" is what was really on the screen the day the first sentence
       carried one. Asserted over the whole form and not over one field, because the
       mark reaching the screen is a fault wherever it happens. */
    const user = setupUser()
    renderForm()

    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(screen.queryByText(/\{link\}/)).toBeNull()

    const confirm = screen.getByLabelText(/zdravstveno stanje/)

    /* And the confirmation is drawn as one link inside its words, rather than as words
       with a mark left in them: without this the case above passes on a form that lost
       the link altogether. */
    expect(within(must(confirm.closest<HTMLElement>('.field'), 'the field of the confirmation'))
      .getByRole('link', { name: 'pravilnik' })).toBeVisible()
    /* And it is marked wrong, which is what the cursor is found by now that there is no
       list to follow (`forms/FormRenderer.tsx`, `owed`). */
    expect(confirm).toHaveAttribute('aria-invalid', 'true')
  })

  it('points at the country once the town is one the codebook does not know', async () => {
    const user = setupUser()
    renderForm()

    await user.type(screen.getByLabelText(/^Mesto$/), 'Zaseok pod brdom')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    const country = screen.getByRole('combobox', { name: /^Država/ })

    expect(country).toHaveAttribute('aria-invalid', 'true')
    /* And the town is no longer the one being blamed for it. */
    expect(screen.getByLabelText(/^Mesto$/)).toHaveAttribute('aria-invalid', 'false')
    expect(screen.getByText('Izaberi državu uz mesto.')).toBeVisible()

    /* ~~And the list of things to fix leads to the country, not to the town: it said
       „Mesto" and led to a box that was already filled in, while the one marked wrong
       could not be reached from the list at all.~~ The list went on 28.09.2026 and the
       cursor took over its job, so what has to lead to the country is the mark, and it
       is the two assertions above: the country carries `aria-invalid="true"` and the
       town does not, which is the whole of what the cursor reads
       (`forms/FormRenderer.tsx`, `owed`). The cursor actually landing on the country
       half of a place is measured in `forms/FormRenderer.test.tsx`, „lands on the
       country when the country is the half that is wrong"; here the form is otherwise
       empty, so the first field that is wrong is the name and not this. */

    /* And the town says nothing at all while somebody else's error is shown. It
       used to keep its own rule beside it, because the rule and the error arrived
       as one string and dropping the error dropped the rule with it; since
       31.08.2026 the town carries no rule (the owner kept seven on the whole
       portal), so what is held is that the error of another control does not
       attach itself here. */
    const town = screen.getByLabelText(/^Mesto$/)

    expect(town.getAttribute('aria-describedby')).toBeNull()

    /* And the country carries what is wrong with it, and not the rule that
       belongs to the town: given the whole of that, it was read out as „Država,
       od drugog slova portal nudi mesta iz svetskog šifarnika...", which is a
       rule about the other control. */
    const saidCountry = must(
      country.getAttribute('aria-describedby'),
      'what describes the country',
    )

    expect(saidCountry).toBe('field-city-error')
  })
})

describe('a town the codebook does know', () => {
  it('carries its country, so nothing more is asked', async () => {
    /* The other half of the rule above: a town out of the codebook answers the
       country itself, and the form goes through without anybody choosing one. */
    const user = setupUser()
    renderForm()

    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(screen.queryByText('Izaberi državu uz mesto.')).toBeNull()
    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
  }, SLOW)
})

describe('the telephone', () => {
  it('never shows what the register of members asks for, once the form is sent', async () => {
    /* The father's name and the number of an identity document are collected for
       the register the association keeps by law, and the policy promises they
       are shown nowhere. The confirmation is the first screen that could break
       that promise, since it is the one holding what was just typed. */
    const user = setupUser()
    renderForm()

    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
    expect(screen.queryByText(/123456789/)).toBeNull()
    expect(screen.queryByText(/Milan/)).toBeNull()
  }, SLOW)

  it('is asked for, optional once the Viber box is unticked, and the form goes through without it', async () => {
    /* Obligatory on 01.08.2026, optional on 03.08, gone on 11.08, and back as
       something optional on 20.08. What holds it here is that it is genuinely
       optional: the walk below never touches the field and the form still goes
       through. Written as a walk rather than as a look at the JSON, because the
       JSON is what would be changed back. */
    const user = setupUser()
    renderForm()

    /* The word beside the name is what makes it optional to a reader, and every
       field on the portal that may be left alone carries it (FormRenderer). */
    await user.click(screen.getByRole('checkbox', { name: 'Želim u BTL zajednicu na Viberu (obaveštenja, novosti)' }))

    const phone = screen.getByLabelText(/^Telefon \(neobavezno\)$/)

    expect(phone).toBeVisible()
    expect(phone).not.toBeRequired()

    await fillEverythingExceptBirthDate(user, { phone: '' })
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    /* Asked at once, before the wait: what the form says about the telephone is on the screen when the press
       returns, so a form that asked for it fails here with these words and not by the clock of the case. */
    expect(phone).not.toHaveAccessibleDescription(/Za Viber zajednicu upiši broj telefona\./)
    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
  }, SLOW)
})

/**
 * THE BOX FOR THE LEAGUE'S COMMUNITY ON VIBER, beside the telephone (owner, PDL P36, 20.11.2026, „Pored
 * telefona stoji kvadratić za BTL zajednicu na Viberu").
 */
describe('the box for the community on Viber', () => {
  const THE_BOX = 'Želim u BTL zajednicu na Viberu (obaveštenja, novosti)'

  it('stands in the row of the telephone, TICKED, and is unticked by its words and ticked again by the keyboard', async () => {
    /* Ticked from the start (owner, PDL P36, 24.11.2026, „Hoću da kvadratić bude default štikliran i telefon
       obavezan"); it was empty until 24.11.2026. The whole sentence is its name, so a press on the words
       flips it and Space does too (ADL A7, written into PDL P36). */
    const user = setupUser()
    renderForm()

    const box = screen.getByRole('checkbox', { name: THE_BOX })

    expect(box).toBeChecked()
    expect(box).not.toBeRequired()
    /* In the group of the telephone, and the row after the address and the telephone. */
    expect(box.closest('fieldset')).toBe(screen.getByLabelText(/^Telefon/).closest('fieldset'))

    await user.click(screen.getByText(THE_BOX))
    expect(box).not.toBeChecked()

    await user.keyboard(' ')
    expect(box).toHaveFocus()
    expect(box).toBeChecked()
  }, SLOW)

  it('opens with the telephone obligatory and named so, and is optional and named so once unticked, and again once ticked', async () => {
    /* „Kad je kvadratić štikliran, natpis telefona postaje „Telefon” sa zvezdicom ... kad nije, ostaje
       „Telefon (neobavezno)”." Both halves, and the way back: a rule that stayed once it was lifted would
       ask for a number from somebody who unticked the box. */
    const user = setupUser()
    renderForm()

    expect(screen.getByLabelText(/^Telefon$/)).toBeRequired()
    expect(screen.queryByLabelText(/^Telefon \(neobavezno\)$/)).toBeNull()

    await user.click(screen.getByRole('checkbox', { name: THE_BOX }))

    expect(screen.getByLabelText(/^Telefon \(neobavezno\)$/)).not.toBeRequired()

    await user.click(screen.getByRole('checkbox', { name: THE_BOX }))

    expect(screen.getByLabelText(/^Telefon$/)).toBeRequired()
    expect(screen.queryByLabelText(/^Telefon \(neobavezno\)$/)).toBeNull()
  }, SLOW)

  it('as it opens, will not let the form through without a telephone, and says why under the telephone', async () => {
    /* „Kad je kvadratić štikliran, telefon je obavezan: ispod telefona piše „Za Viber zajednicu upišite
       broj telefona.” i prijava ne ide dok broja nema." Nothing is ticked here: the box is already. */
    const user = setupUser()
    renderForm()

    await fillEverythingExceptBirthDate(user, { phone: '' })
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    const phone = screen.getByLabelText(/^Telefon/)

    expect(phone).toHaveAccessibleDescription(/Za Viber zajednicu upiši broj telefona\./)
    expect(phone).toHaveFocus()
    expect(screen.queryByText('Obavezno polje')).toBeNull()
    expect(whatWasSent()).toHaveLength(0)

    /* And spaces alone are no number, as on the server. */
    await user.type(phone, '   ')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))
    expect(whatWasSent()).toHaveLength(0)
  }, SLOW)

  it('ticked with a telephone, goes through and says both', async () => {
    const user = setupUser()
    renderForm()

    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    await waitFor(() => {
      expect(whatWasSent()).toHaveLength(1)
    })

    expect(theBodySent()).toMatchObject({ phone: A_PHONE, viberCommunity: true })
  }, SLOW)

  it('unticked, goes through without a telephone and says so', async () => {
    const user = setupUser()
    renderForm()

    await fillEverythingExceptBirthDate(user, { phone: '' })
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('checkbox', { name: THE_BOX }))
    /* Taken before the press: a form that goes through is gone from the screen when the press returns. */
    const phone = screen.getByLabelText(/^Telefon/)

    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    /* At once, as in the walk above: the refusal of a form that wants the number is on the screen when the press
       returns, and is told by its own words and not by the clock of the case. */
    expect(phone).not.toHaveAccessibleDescription(/Za Viber zajednicu upiši broj telefona\./)

    await waitFor(() => {
      expect(whatWasSent()).toHaveLength(1)
    })

    expect(theBodySent()).toMatchObject({ phone: '', viberCommunity: false })
  }, SLOW)
})

/**
 * WHAT ACTUALLY GOES TO `/api/registration`, WHICH UNTIL 21.09.2026 WAS NOTHING AT ALL.
 *
 * <p>The screen drew „Prijava je zabelezena" and „Poslali smo poruku na …" on the press,
 * and no request had been made: `Registration.tsx` called `confirm(...)` and stopped. The
 * cases in this file all read a rendered sentence, so not one of them could see it.
 *
 * <p><b>These read the body instead, which is the half no drawn sentence shows.</b> The
 * other end of it - that a real server accepts exactly this - is measured in Java
 * (`RegistrationApiTest`); neither is the other.
 */
describe('what the registration sends', () => {
  /** The birthday of somebody comfortably over sixteen on the day the form opens. */
  const GROWN = '12041985'

  /** And of somebody who is fourteen on that day, so a guardian holds the account. */
  const A_CHILD = '20052012'

  async function fillAndSend(
    user: ReturnType<typeof setupUser>,
    born = GROWN,
    { beginner = false }: { beginner?: boolean } = {},
  ) {
    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), born)

    if (beginner) {
      await user.click(screen.getByRole('radio', { name: 'Početnička' }))
    }

    if (born === A_CHILD) {
      await user.type(screen.getByLabelText(/roditelja ili staratelja/), 'Milan Đurišić')
      await user.selectOptions(screen.getByLabelText(/Srodstvo/), 'father')
    }

    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))
  }

  it('writes every answer under the name the route reads it by, and nothing else', async () => {
    /* ASSERTED AS THE WHOLE OF WHAT IS THERE, and that is the point of the case rather
       than a style of writing it. A mismatch of names is silent in both directions: the
       route reads a name it cannot find as null and answers „the form is not complete"
       naming no field, so a list of things that must be present would pass while a
       twentieth key nobody meant to send sat beside them.

       Three faults are held by this one comparison and each was real:

       - `beginner` is a BOOLEAN. The form offers the strings „yes" and „no", and
         `Typed.beginner` is a `Boolean`, so the word would have been refused by
         Jackson before the handler ran at all - a bare 400 with no reason in it, which
         no screen can turn into a sentence.
       - ~~`photo` IS ABSENT, because its value in the form is the name of a file on
         somebody's disc and the route does not collect a picture.~~ The field itself went
         on 28.09.2026, so there is no longer a value to leave out; what this comparison
         still says about it is that nothing put one back under another name.
       - `placeId` IS ABSENT. `ATownFromTheCodebookOrTyped` takes the codebook's mark or a
         name with a country and refuses BOTH TOGETHER, so a mark sent beside the name
         would refuse every registration this portal makes.

       And `passwordRepeat` is here at all only because `FormRenderer` hands it over
       beside what it sends: `onScreen` drops it, and with one argument this body could
       not be built. */
    const user = setupUser()
    renderForm()

    await fillAndSend(user)

    await waitFor(() => {
      expect(whatWasSent()).toHaveLength(1)
    })

    expect(theBodySent()).toEqual({
      firstName: 'Vladan',
      lastName: 'Đurišić',
      fatherName: 'Milan',
      birthDate: '1985-04-12',
      gender: 'M',
      beginner: false,
      email: 'vladan@primer.rs',
      password: PASSWORD,
      passwordRepeat: PASSWORD,
      address: 'Bulevar oslobođenja 12',
      city: 'Beograd',
      country: 'RS',
      idNumber: '123456789',
      phone: A_PHONE,
      viberCommunity: true,
      shirtSize: 'XXXL',
      healthStatement: true,
      parentConsent: '',
      parentRelation: '',
      referredBy: null,
      formOpened: 'opening-1',
      formCheck: '',
      mailLanguage: 'sr',
    })
  }, SLOW)

  it('posts it, rather than reading anything', async () => {
    /* The mutation this exists for is „send nothing at all": put `confirm(...)` back on
       the press and every other case in this file still passes, because every one of
       them reads a drawn sentence and the sentence would be drawn. */
    const user = setupUser()
    renderForm()

    await fillAndSend(user)

    await waitFor(() => {
      expect(whatWasSent()).toHaveLength(1)
    })

    expect(must(whatWasSent()[0], 'the registration').init?.method).toBe('POST')
  }, SLOW)

  it('chooses the beginners category as a boolean the other way round too', async () => {
    /* The second state of the axis. With only the case above, `beginner: false`
       is satisfied by a line that answers false to everything. */
    const user = setupUser()
    renderForm()

    await fillAndSend(user, GROWN, { beginner: true })

    await waitFor(() => {
      expect(whatWasSent()).toHaveLength(1)
    })

    expect(Reflect.get(Object(theBodySent()), 'beginner')).toBe(true)
  }, SLOW)

  it('carries the signature of a guardian for somebody under sixteen', async () => {
    /* The other state of the age axis, and the two fields move in opposite directions
       across it: at sixteen the identity card starts being asked for and the signature
       stops. Sent for a grown competitor they are empty strings, which is what the case
       above asserts, and the route reads a blank as nothing. */
    const user = setupUser()
    renderForm()

    await fillAndSend(user, A_CHILD)

    await waitFor(() => {
      expect(whatWasSent()).toHaveLength(1)
    })

    const body = Object(theBodySent())

    expect(Reflect.get(body, 'parentConsent')).toBe('Milan Đurišić')
    expect(Reflect.get(body, 'parentRelation')).toBe('father')
    /* And the date is the child's, not the grown competitor's: without this the two
       cases differ only in two fields nothing else looks at. */
    expect(Reflect.get(body, 'birthDate')).toBe('2012-05-20')
  }, SLOW)

  it('sends nothing about a parent for somebody who stopped being a child', async () => {
    /* The second home of the fact the case „forgets what it was told about a parent…"
       holds on screen, and the two are asserted apart on purpose: this one has been
       right all along (`onScreen` drops a field the form has stopped asking for), so
       every guard over the body passed while the box still carried the name. A case
       that watched only this one would go on passing the day the dropping is taken out
       of the state again.

       THE MUTATION THAT FELLS IT IS THE REMOVAL OF THE FORGETTING, measured on
       28.09.2026: take `setValues(outside(held))` out of `FormRenderer` and this case
       fails beside the one on screen, 2 of 49.

       AND A BOUNDARY, WRITTEN DOWN BECAUSE IT WAS MEASURED AND NOT ASSUMED. The swap
       that ought to fell a case about the body - hand `onSubmit` the values as typed
       instead of `onScreen(filled)` - SURVIVES this, and the reason is worth knowing
       rather than hiding: once the form stops holding what it stops asking for, the two
       sources agree, so nothing can tell them apart from out here. `onScreen` is a
       second line and no case can see it fall on its own. It is kept anyway, because it
       is what the body's shape is written against and it answers for a caller that hands
       the form another definition without remounting it; but this case is held up by the
       forgetting, and saying otherwise would be a comment claiming a guard that is not
       there. */
    const user = setupUser()
    renderForm()

    await fillEverythingExceptBirthDate(user)

    const birth = () => screen.getByLabelText(/Datum rođenja/)

    await user.type(birth(), A_CHILD)
    await user.type(screen.getByLabelText(/roditelja ili staratelja/), 'Milan Đurišić')
    await user.selectOptions(screen.getByLabelText(/Srodstvo/), 'father')

    await user.clear(birth())
    await user.type(birth(), GROWN)
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    await waitFor(() => {
      expect(whatWasSent()).toHaveLength(1)
    })

    const body = Object(theBodySent())

    expect(Reflect.get(body, 'parentConsent')).toBe('')
    expect(Reflect.get(body, 'parentRelation')).toBe('')
    /* And the registration went through as the grown competitor it now describes,
       rather than being refused for a reason that would have hidden all of the above. */
    expect(Reflect.get(body, 'birthDate')).toBe('1985-04-12')
  }, SLOW)

  it('carries the referral code itself, and never the empty string', async () => {
    /* `referredBy: ''` is a third state the record's own type does not have, and it went
       out for every address that said `?preporuka=` with nothing after it. The screen
       already refuses to SAY a referral was recorded in that case; this is the half that
       goes over the wire, which no drawn sentence shows. */
    const user = setupUser()
    renderForm(OPEN, '/sr/registracija?preporuka=7f07b38ff7ee7543')

    await fillAndSend(user)

    await waitFor(() => {
      expect(whatWasSent()).toHaveLength(1)
    })

    expect(Reflect.get(Object(theBodySent()), 'referredBy')).toBe('7f07b38ff7ee7543')
  }, SLOW)

  /* **THE CODE IN THE PATH, since 25.10.2026** (owner, 22.10.2026: „Link preporuke nosi samo šifru
     u adresi strane za registraciju [...] Stari oblik ?preporuka= i dalje radi"). Each row is an
     address and what goes over the wire for it. Read off the body and not off the sentence after
     sending, because the body is the fact the credit is worked out of.

     - The path, in both languages of the pair.
     - A wrong code in the path, of each kind the query is already held to, is no referral (PDL,
       13.08.2026, „Portal prima samo kod tačnog oblika", derived for the path on 25.10.2026).
     - **One link, one code**: where the path carries a segment only the path is read, so a right
       code in the query beside a wrong one in the path is no referral, and a right code in the path
       beside ANOTHER right code in the query is the path's (derived 25.10.2026, PDL). The second of
       these is the case that tells „the path first" from „whichever is right", and the first tells
       „only the path" from „the path, else the query".
     - The address with nothing after the slash is the plain registration page. */
  it.each([
    ['the code in the path', '/sr/registracija/7f07b38ff7ee7543', '7f07b38ff7ee7543'],
    ['the code in the path of the English pair', '/en/registracija/7f07b38ff7ee7543', '7f07b38ff7ee7543'],
    ['a code of the wrong shape in the path', '/sr/registracija/nemaovakvogkoda', null],
    ['a code in capitals in the path, which the schema refuses', '/sr/registracija/7F07B38FF7EE7543', null],
    ['anything at all in the path', '/sr/registracija/%22%3E%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E', null],
    ['a wrong code in the path beside a right one in the query', '/sr/registracija/nemaovakvogkoda?preporuka=7f07b38ff7ee7543', null],
    ['a right code in the path beside another right one in the query', '/sr/registracija/7f07b38ff7ee7543?preporuka=aaaaaaaaaaaaaaaa', '7f07b38ff7ee7543'],
    ['nothing after the slash', '/sr/registracija/', null],
  ])('carries what the address names for %s', async (_what, address, carried) => {
    const user = setupUser()
    renderForm(OPEN, address)

    await fillAndSend(user)

    await waitFor(() => {
      expect(whatWasSent()).toHaveLength(1)
    })

    expect(Reflect.get(Object(theBodySent()), 'referredBy')).toBe(carried)
  }, SLOW)

  it('carries the language of the page it was typed on, so an English page starts his mail in English', async () => {
    /* THE OWNER'S ANSWER OF 10.10.2026: „registracija nosi jezik strane na kojoj je kucana kao
       početni izbor". Every other case here types on the Serbian page, where „the page's
       language" and „always Serbian" send the same two letters; this one types on the English
       page, so a body that wrote `sr` whatever the page was, or the default language instead of
       the page's own, fails here and nowhere else. The labels are the English ones because the
       page is. */
    const user = setupUser()

    render(
      <ClockProvider simulatedDay={OPEN}>
        <I18nProvider locale="en">
          <MemoryRouter initialEntries={['/en/registracija']}>
            <Registration />
          </MemoryRouter>
        </I18nProvider>
      </ClockProvider>,
    )

    await user.type(screen.getByLabelText(/^First name$/), 'Vladan')
    await user.type(screen.getByLabelText(/^Last name$/), 'Đurišić')
    await user.type(screen.getByLabelText(/^Father's name$/), 'Milan')
    await user.type(screen.getByLabelText(/^Identity document number$/), '123456789')
    await user.type(screen.getByLabelText(/Email address/), 'vladan@primer.rs')
    await user.type(screen.getByLabelText(/^Password$/), PASSWORD)
    await user.type(screen.getByLabelText(/Repeat the password/), PASSWORD)
    await user.click(screen.getByRole('radio', { name: 'Male' }))
    await user.type(screen.getByLabelText(/^Postal address$/), 'Bulevar oslobođenja 12')
    await user.type(screen.getByLabelText(/^Town$/), 'Beograd')
    /* The Viber box opens ticked, so the telephone is typed (owner, PDL P36, 24.11.2026). */
    await user.type(screen.getByLabelText(/^Telephone/), A_PHONE)
    await user.click(screen.getByRole('radio', { name: 'By age' }))
    await user.selectOptions(screen.getByLabelText(/Shirt size/), 'XXXL')
    await user.click(screen.getByLabelText(/medically fit/))
    await user.type(screen.getByLabelText(/Date of birth/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Send the application' }))

    await waitFor(() => {
      expect(whatWasSent()).toHaveLength(1)
    })

    expect(Reflect.get(Object(theBodySent()), 'mailLanguage')).toBe('en')
  }, SLOW)

  it('sends the password exactly as it was typed, spaces and all', async () => {
    /* THE SECRET IS NOT TRIMMED, and until 21.09.2026 it was: `trimValues` trimmed every
       string, so „trkackaliga7 " arrived as „trkackaliga7" and the server hashed a string
       the member had never chosen. Signing in sends the password RAW
       (`session/SignIn.tsx`), so that member could then never sign in again with what he
       typed - and nothing said so, because the form compares the two boxes BEFORE the
       trim and measures the length AFTER it.

       Owner, 21.09.2026, `btl-produkt/ADL.md` A62c: a password is never trimmed anywhere.
       The fix lives in `trimValues` rather than here, so the next form that asks for a
       password inherits it.

       BOTH BOXES ARE ASSERTED, and that is the axis rather than a flourish: the repeated
       password travels through the second argument, which is trimmed by a separate call,
       so a fix that spared only one side would send two different strings for one typed
       value and the server would refuse a form filled in correctly.

       AND THE NAME BESIDE IT, which is what keeps this from being satisfied by switching
       trimming off altogether: „Vladan" is typed with no spaces here, so the name is read
       from the case below rather than from this one - see the next case. */
    const user = setupUser()
    renderForm()

    const withSpace = `${PASSWORD} `

    await fillEverythingExceptBirthDate(user, { password: withSpace })
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    await waitFor(() => {
      expect(whatWasSent()).toHaveLength(1)
    })

    const body = Object(theBodySent())

    expect(Reflect.get(body, 'password')).toBe(withSpace)
    expect(Reflect.get(body, 'passwordRepeat')).toBe(withSpace)
  }, SLOW)

  it('takes a password that is long enough only with its spaces, and sends it as typed', async () => {
    /* THE LENGTH IS MEASURED OVER WHAT IS SENT. The case above sends a password that is long
       enough with or without its space, so it says nothing about where the length is
       measured. This one reaches the minimum ONLY with the two spaces in front of it: on the
       server it is long enough (the server measures what arrives, and what arrives is what
       was typed), and until 02.10.2026 the form measured it trimmed, came to two short and
       refused it aloud (derived that day from `ADL.md` A62c in `PDL.md`, „Odluke iz ciscenja
       nalaza"). */
    const user = setupUser()
    renderForm()

    const spaced = `  ${PASSWORD.slice(2)}`

    await fillEverythingExceptBirthDate(user, { password: spaced })
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    await waitFor(() => {
      expect(whatWasSent()).toHaveLength(1)
    })

    expect(Reflect.get(Object(theBodySent()), 'password')).toBe(spaced)
  }, SLOW)

  it('goes on trimming everything that is not a secret', async () => {
    /* The other half, and without it the case above is satisfied by a fix that switches
       trimming off for the whole form: then „  Vladan  " would be stored with its spaces
       and no case here would fall. */
    const user = setupUser()
    renderForm()

    await fillEverythingExceptBirthDate(user, { firstName: '  Vladan  ' })
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    await waitFor(() => {
      expect(whatWasSent()).toHaveLength(1)
    })

    expect(Reflect.get(Object(theBodySent()), 'firstName')).toBe('Vladan')
  }, SLOW)

  it('sends one registration however many times the button is pressed', async () => {
    /* WHAT A SECOND PRESS COSTS HERE IS NOT WHAT IT COSTS ELSEWHERE. `/api/registration`
       writes an account and posts a letter, so the second request is answered 409 - and
       it is answered 409 because of the FIRST one, which means this very person is told
       his own address belongs to somebody else.

       Measured while the first answer is still out, which is the only moment the fault
       exists: the server here is handed a promise that has not come back. */
    /* Held on an object rather than in a bare `let`, and that is the compiler's habit
       rather than a taste: an assignment made inside a callback is invisible to the
       narrowing, so a plain variable stays „null" as far as the types are concerned. */
    const holding: { answer: ((response: Response) => void) | null } = { answer: null }

    registrationAnswered(
      () =>
        new Promise<Response>((resolve) => {
          holding.answer = resolve
        }),
    )

    const user = setupUser()
    renderForm()

    await fillAndSend(user)

    await waitFor(() => {
      expect(whatWasSent()).toHaveLength(1)
    })

    /* And the screen says so rather than looking unpressed, which is the reason somebody
       presses a second time at all. */
    expect(screen.getByText('Šaljemo prijavu...')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(whatWasSent()).toHaveLength(1)

    must(holding.answer, 'the answer the server was holding')(did())

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
  }, SLOW)
})

/**
 * WHAT THE SCREEN DOES WITH AN ANSWER THAT IS NOT „DONE", WHICH UNTIL 21.09.2026 IT HAD
 * NO WAY OF HAVING.
 *
 * <p>The confirmation was drawn on the press, so a refusal had nowhere to appear and the
 * form it belonged to was already gone from the history: `useSend` REPLACES the entry
 * underneath before pushing the confirmation over it.
 */
describe('a registration the server refuses', () => {
  async function fillAndSend(user: ReturnType<typeof setupUser>) {
    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))
  }

  it('says the address is taken, in as many words, and keeps what was typed', async () => {
    /* THE 409, WHICH IS THE ONE REFUSAL ON THIS PORTAL THAT IS NOT A 400. Read as
       anything else it lands on „the server answered 409 and nothing changed, try again
       in a minute" - wrong twice, since trying again will never work and the one thing
       he can do was never said.

       That he is told at all is the owner's decision and not a choice of wording here
       (`btl-produkt/ADL.md`, 08.09.2026): „Registracija na vec zauzetu adresu kaze da je
       zauzeta." He was shown what it costs - anybody can then test whether an address
       belongs to a member - and took it. A vaguer sentence would quietly undo that. */
    registrationAnswered(() => refused('theAddressIsTaken', 409))

    const user = setupUser()
    renderForm()

    await fillAndSend(user)

    expect(await screen.findByText(/Ova adresa je već registrovana/)).toBeVisible()
    /* AND NOTHING MOVED. The confirmation is not drawn, the form is still here, and it
       still holds what was typed into it: the whole of this change is that the screen
       waits for an answer before it throws the form away. */
    expect(screen.queryByRole('heading', { name: 'Prijava je zabeležena' })).toBeNull()
    expect(inputElement(screen.getByLabelText(/Adresa elektronske pošte/)).value).toBe(
      'vladan@primer.rs',
    )
    expect(inputElement(screen.getByLabelText(/^Ime$/)).value).toBe('Vladan')
  }, SLOW)

  it('says there were too many attempts when the server counts this one past the hour\'s five', async () => {
    /* Owner, 21.11.2026 (ADL): five registrations an hour from one network, every attempt
       counted, answered 429 with the reason named. The form stays as it was typed: an hour later
       the same press goes through. */
    registrationAnswered(() => refused('tooManyAttempts', 429))

    const user = setupUser()
    renderForm()

    await fillAndSend(user)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^Previše pokušaja\. Pokušaj ponovo za sat vremena\.$/,
    )
    expect(screen.queryByRole('heading', { name: 'Prijava je zabeležena' })).toBeNull()
    expect(inputElement(screen.getByLabelText(/Adresa elektronske pošte/)).value).toBe(
      'vladan@primer.rs',
    )
  }, SLOW)

  it('tells a leaked password apart from a form the route would not take', async () => {
    /* Three refusals and three sentences, by name and never by number. Folded into one
       „something went wrong" the reader is handed a form to press again with no idea
       what to change, which is the fault `askTheServer` was written not to have. */
    registrationAnswered(() => refused('thePasswordHasLeaked'))

    const user = setupUser()
    renderForm()

    await fillAndSend(user)

    expect(await screen.findByText(/Ova lozinka je na crnoj listi/)).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Prijava je zabeležena' })).toBeNull()
  }, SLOW)

  it('says the form was not taken when the route says so, and names no field', async () => {
    registrationAnswered(() => refused('theFormIsNotComplete'))

    const user = setupUser()
    renderForm()

    await fillAndSend(user)

    expect(await screen.findByText(/Prijava nije poslata/)).toBeVisible()
  }, SLOW)

  it('reads a refusal it has no sentence for out loud, code and all', async () => {
    /* A screen one release behind its server must not pick the nearest sentence it does
       have: the nearest sentence tells the reader to fix something that is not wrong.
       `account/refusals.test.ts` reads the Java source so this branch stays a boundary
       rather than a plan. */
    registrationAnswered(() => refused('theMoonIsInTheWrongHouse'))

    const user = setupUser()
    renderForm()

    await fillAndSend(user)

    expect(await screen.findByText(/theMoonIsInTheWrongHouse/)).toBeVisible()
  }, SLOW)

  /**
   * A 400 THAT NAMES NO REASON IS A REQUEST THE PORTAL SHOULD NEVER HAVE SENT, and the reader is
   * told so (owner, 02.10.2026, PENDING stavka 376; the sentence is the coordinator's proposal).
   *
   * <p><b>Measured on a real screen because the join is the thing.</b> `askTheServer` turns a 400
   * whose body names no reason into `{ got: 'wrong', status: 400 }` and `ServerSaid` turns that
   * into a sentence, and each file has a case of its own about its half; neither can fail on the
   * other. The three bodies are the three ways `reasonIn` answers nothing: no body at all, a body
   * Spring wrote itself (`error`, `status`, `path`, no `reason`), and a reason that is not text.
   *
   * <p>And a 400 that DOES name its reason keeps the sentence of that reason: the three cases
   * above this one hold it, so the new sentence is not what a 400 now always says.
   */
  it.each([
    ['no body at all', () => answeredWith(400)],
    [
      'a body of the shape Spring writes itself',
      () =>
        new Response(JSON.stringify({ status: 400, error: 'Bad Request', path: '/api/registration' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        }),
    ],
    [
      'a reason that is not text',
      () =>
        new Response(JSON.stringify({ reason: 7 }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        }),
    ],
  ])('says the fault is the portal’s, and nothing changed, on a 400 with %s', async (_what, answer) => {
    registrationAnswered(answer)

    const user = setupUser()
    renderForm()

    await fillAndSend(user)

    expect(await screen.findByText(sr.server.malformed)).toBeVisible()
    expect(screen.queryByText(sr.server.wrong.replace('{status}', '400'))).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Prijava je zabeležena' })).toBeNull()
  }, SLOW)

  it.each([404, 409, 500])(
    'keeps the number and the old advice for a %i that named no reason',
    async (status) => {
      /* The boundary of the sentence above, said as a case: the owner's decision is about the 400,
         so a number that is not 400 is not read as one. A bare 409 in particular is NOT the
         address being taken (that one names `theAddressIsTaken`), and is reported as a finding
         rather than changed here. */
      registrationAnswered(() => answeredWith(status))

      const user = setupUser()
      renderForm()

      await fillAndSend(user)

      expect(await screen.findByText(sr.server.wrong.replace('{status}', String(status)))).toBeVisible()
      expect(screen.queryByText(sr.server.malformed)).toBeNull()
    },
    SLOW,
  )

  it('says nothing came back when the server never answered', async () => {
    registrationAnswered(() => {
      throw new TypeError('Failed to fetch')
    })

    const user = setupUser()
    renderForm()

    await fillAndSend(user)

    expect(await screen.findByText(/nije uspeo da dođe do servera/)).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Prijava je zabeležena' })).toBeNull()
  }, SLOW)

  it('takes the last refusal off the screen while the next attempt is out', async () => {
    /* MEASURED WHILE THE SECOND REQUEST IS STILL IN FLIGHT, which is the only moment the
       fault exists. Left standing, somebody who corrected his form and pressed again
       reads the old sentence over a request that has not been answered, and cannot tell
       whether it is about the press he just made or the one before it. Once the answer
       arrives the sentence is replaced either way, so a case that looked afterwards would
       measure nothing. */
    registrationAnswered(() => refused('theAddressIsTaken', 409))

    const user = setupUser()
    renderForm()

    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(await screen.findByText(/Ova adresa je već registrovana/)).toBeVisible()

    const holding: { answer: ((response: Response) => void) | null } = { answer: null }

    registrationAnswered(
      () =>
        new Promise<Response>((resolve) => {
          holding.answer = resolve
        }),
    )

    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(screen.getByText('Šaljemo prijavu...')).toBeVisible()
    expect(screen.queryByText(/Ova adresa je već registrovana/)).toBeNull()

    must(holding.answer, 'the answer the server was holding')(did())

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
  }, SLOW)

  it('lets a second press through once the first has been refused', async () => {
    /* The other half of the guard above, and it is not decoration: a guard written with
       a ref that is never turned back would refuse every press for the rest of the
       visit, so somebody told to correct his form could never send it again. */
    registrationAnswered(() => refused('theFormIsNotComplete'))

    const user = setupUser()
    renderForm()

    await fillAndSend(user)
    expect(await screen.findByText(/Prijava nije poslata/)).toBeVisible()

    registrationAnswered(() => did())
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))

    expect(await screen.findByRole('heading', { name: 'Prijava je zabeležena' })).toBeVisible()
  }, SLOW)
})

describe('the town of the registration, once it stops being a town the codebook knows', () => {
  it('empties the country the town wrote and asks for it, where it used to keep sending it', async () => {
    /* Owner, 20.10.2026 (PDL, „Čim ukucano ime mesta prestane da odgovara šifarniku, država koju je
       prepoznavanje upisalo se prazni i čeka izbor"; PENDING 29216). The registration opens on no
       country, so „Kranj" writes Slovenia, and the letters after it used to leave Slovenia under a
       hamlet. Nothing here submits: what is measured is the field, on the form the decision names. */
    const user = setupUser()
    renderForm()

    await typeATownTheCodebookKnows(user, 'Kranj', 'SI')
    await user.type(screen.getByLabelText(/^Mesto$/), ' pod brdom')

    const country = screen.getByRole('combobox', { name: /^Država/ })

    expect(screen.getByLabelText(/^Mesto$/)).toHaveValue('Kranj pod brdom')
    expect(country).toHaveValue('')
    expect(country).toBeEnabled()
  })
})

/**
 * THE CATEGORY OPENS ON THE ONE FOR THE MEMBER'S AGE (owner, PDL 24.11.2026, „Neka to svakako bude default u
 * prijavi").
 *
 * <p>Axes: the opening state; pressed to the beginners' category (`beginner: true` is sent, asked in the case
 * further up); left untouched (`beginner: false`, asked by the case that writes every answer); and a member
 * who already chose the beginners' category, whose own screen must still show it, so the default of the
 * registration cannot have leaked into the box on „Moja članarina".
 */
const BEGINNER_MEMBER: CategoryAnswered = {
  season: 2027,
  firstSeason: true,
  firstSeasonAllowed: true,
  category: 'M R',
  open: true,
}

describe('the category on the registration', () => {
  it('opens on the one for the age, with the beginners one not chosen', () => {
    renderForm()

    expect(screen.getByRole('radio', { name: 'Starosna' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Početnička' })).not.toBeChecked()
  }, SLOW)

  it('shows a member who chose the beginners category as one, and not the default of the registration', async () => {
    clearResourceCache()
    const server = serverThat((path) => (path === '/api/me/category' ? answeringCategory(BEGINNER_MEMBER) : null))

    try {
      renderAt('/sr/moja-clanarina', 'competitor', '000013', undefined, '2026-10-20')

      const box = await screen.findByRole('group', { name: /U kojoj kategoriji se takmičiš 2027/ })

      await waitFor(() => {
        expect(within(box).getByRole('radio', { name: 'U početničkoj kategoriji' })).toBeChecked()
      })
      expect(within(box).getByRole('radio', { name: 'U svojoj starosnoj kategoriji' })).not.toBeChecked()
    } finally {
      server.stop()
    }
  }, SLOW)
})

describe('what a case of this file may end in', () => {
  it('is an assertion and never its own clock: every wait is given less time than a case has', () => {
    /* The floor under the paragraph at the head of the file. Every long case is given `SLOW`, and every wait is
       given half of it by the `configure` there. Take that line away and both are `SLOW` again
       (`test/setup.ts`). Asked of the number that decides and not of the text of the file. */
    expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
  })
})

/* THE TOTALS OF THE DAY KNOW WHERE A NEW MEMBER CAME FROM (owner, 27.12.2026), and only from what the registration itself
   says: the word the server gave the visit and the mark of the post it came through. The visit is a real one, begun over
   the wire, and ended at the end of the case, because it lives as long as the page does. */
describe('where the registration came from', () => {
  const visitAnswered = async (answer: () => Response) => {
    server?.stop()
    server = serverThat((path) => (path === '/api/visits' ? answer() : null))
    countVisits(
      createMemoryRouter([{ path: '*', element: null }], { initialEntries: ['/sr/registracija?fb=260927'] }),
      () => ({ search: '?fb=260927', host: 'portal.example', referrer: '', how: 'navigate', automated: false }),
      Promise.resolve(),
    )
    await waitFor(() => expect(server?.asked.map((one) => one.path)).toContain('/api/visits'))
  }

  it('is said with it where a visit is counted', async () => {
    await visitAnswered(
      () => new Response(JSON.stringify({ day: '2026-10-02', signedIn: false, source: 'facebook' }), { status: 200 }),
    )
    await waitFor(() => expect(whereThisVisitCameFrom()).toEqual({ visitSource: 'facebook', visitPost: '260927' }))

    registrationAnswered(() => did())
    const user = setupUser()
    renderForm()
    await fillEverythingExceptBirthDate(user)
    await user.type(screen.getByLabelText(/Datum rođenja/), '12041985')
    await user.click(screen.getByRole('button', { name: 'Pošalji prijavu' }))
    await waitFor(() => expect(whatWasSent()).toHaveLength(1))

    expect(theBodySent()).toMatchObject({ visitSource: 'facebook', visitPost: '260927' })

    await visitAnswered(() => did())
    await waitFor(() => expect(whereThisVisitCameFrom()).toEqual({}))
  }, SLOW)
})
