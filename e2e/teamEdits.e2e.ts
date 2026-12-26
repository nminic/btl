/**
 * T3 AND T4: A TEAM CHANGED BY ITS OWN EDITOR THROUGH THE QUEUE, AND BY THE ADMINISTRATION AT ONCE (predlog e2e, phase 3,
 * „izdanje i administracija": T3 „Fajl kroz nginx, slika koja čeka, odluka druge uloge.", T4 „Pet ruta jednog ekrana sa
 * javnom posledicom.").
 *
 * <p><b>The day decides what can be measured, as in T1</b> (`teams.e2e.ts`): a team is made only while the transfer window
 * is open (PDL 26.09.2026, „Prozor za osnivanje tima vezuje oba pozivaoca") or, since 22.12.2026, from 1 January to 31 March
 * (P13: „Član bez tima od 1. januara do 31. marta sme i da osnuje nov tim"), which among the days of the suite is 22.11.2027 and
 * 15.03.2027 (`A_TEAM_MAY_BE_MADE_ON`). On those days T3 and T4 are measured, but „Izbaci" takes a member out of a team and so
 * needs the transfer window itself (`THE_WINDOW_IS_OPEN_ON`): on 15.03.2027 it is measured REFUSED, with leaving a team and
 * deleting one (P13: „prelazak iz tima u tim i izlazak ostaju samo u prelaznom roku do 31. decembra"). On a day no team may be
 * made there is no team to change, and T4 measures the shut half: the administration's „Novi tim" is refused, and the screen
 * says why.
 *
 * <p><b>The decisions these cases hold</b>, by the words they are found with in PDL and ADL:
 * <ul>
 *   <li>„Izmeni tim ulazi u podatke tima koji se menjaju i ponovo prolaze verifikaciju, dok na strani timova ostaju
 *       postojeći podaci dok se novi ne verifikuju." (04.09.2026), and „Isto važi i za adresu izmene tima za onoga ko nije
 *       administrator tog tima." (the way in by its address leads to the front page);</li>
 *   <li>„Administracija pravi i menja tim direktno, bez reda za moderaciju." and „predlozi članova i izmene koje traži
 *       administrator tima i dalje idu u red." (09.10.2026);</li>
 *   <li>23.11.2026, point 3: „u izmeni tima (administrator tima; ide na odobravanje, a dok čeka vidi se stari opis) i u
 *       Administracija → Timovi (direktno, bez odobravanja, i za postojeće timove)"; „nova zamenjuje staru: u redu ostaje
 *       samo poslednja izmena"; „Administracija dodaje i izbacuje članove tima direktno." with „a član dobija poruku na
 *       portalu"; and the organizer a team is made for „dobija poruku na portalu";</li>
 *   <li>25.11.2026, „Urednik tima postavlja znak tima slikom”, with what was derived from it that day: „Znak koji pošalje
 *       urednik tima ide moderatoru na odobrenje i ne vidi se dok nije odobren." and „Znak koji postavi administracija važi
 *       odmah, bez odobravanja."; and the owner's answers of the same day: „i urednik tima sme da ukloni logo, i to važi
 *       odmah", „odobren logo ne šalje poruku uredniku", „kad administracija postavi logo dok logo urednika čeka, logo koji
 *       čeka OSTAJE u redu";</li>
 *   <li>ADL 25.11.2026: „Slika koja čeka nije javna: uredniku je servira uska ruta `GET /api/teams/own-logo/{digest}`,
 *       moderatoru `/api/verification/{id}/photo`, a javni nosilac ostaje samo `team.logo_id`."</li>
 * </ul>
 *
 * <p><b>Two pictures, never one</b>: the editor's logo and the administration's are different files with different prints,
 * so a public logo that is the wrong one of the two is told apart from the right one. And every team measured stands beside
 * a THIRD team made before it, which nothing here changes and every case reads back whole.
 */
import { expect, test, type Page, type Response } from '@playwright/test'
import { whatItSaid } from './support/answers.ts'
import { holding, hisInbox } from './support/inbox.ts'
import { aMark, aPaidMember, aPictureOfNoise, theSuperadmin, type Member } from './support/league.ts'
import { aVisitor, aVisitorWith, open, untilItStopsTalking, type Visit } from './support/opening.ts'
import { Person } from './support/portal.ts'
import { literally } from './support/reading.ts'
import { aModeratorWith, digestIn, theDigestOf, theModeratorWithoutTheRight } from './support/profile.ts'
import { A_TEAM_MAY_BE_MADE_ON, THE_WINDOW_IS_OPEN_ON } from './support/seed.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { aCountry, aTeamOf, theCardOfTheItem, theTeamNamed, type PublicTeam } from './support/teams.ts'
import { press, quiet, shown, withVisits } from './support/visits.ts'
import { words } from './support/words.ts'

const day = theDay()
const teamMayBeMade = A_TEAM_MAY_BE_MADE_ON[day]
const windowIsOpen = THE_WINDOW_IS_OPEN_ON[day]

if (teamMayBeMade === undefined || windowIsOpen === undefined) {
  throw notMeasured(`${day} is a day of the suite and a table of the days does not say whether teams can be made on it`)
}

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

function made(what: string, answer: { status: number; text: string }) {
  if (answer.status < 200 || answer.status > 299) {
    throw notMeasured(`${what} answered ${answer.status}: ${answer.text.slice(0, 300)}`)
  }
}

/** A name of a team nobody else in the run is given, with a capital so it reads as one. */
const aTeamName = (what: string) => {
  const mark = aMark()

  return `${what} ${mark.charAt(0).toUpperCase()}${mark.slice(1)}`
}

/** A team as a visitor is served it through nginx, every field the route answers. */
async function theServedTeam(id: number): Promise<Record<string, unknown> | undefined> {
  const read: unknown = await (await fetch(`${state.portal}/api/teams`, { signal: AbortSignal.timeout(30_000) })).json()

  return (Array.isArray(read) ? read : []).find((one: unknown): one is Record<string, unknown> => typeof one === 'object' && one !== null && 'id' in one && one.id === id)
}

/** The print of the logo a visitor is served for a team, or nothing where the team carries none. */
async function thePublicLogoOf(id: number): Promise<string> {
  return digestIn((await theServedTeam(id))?.logo ?? null)
}

/** The bytes of a public picture of a team, as a visitor fetches them through nginx, and their print. */
async function thePrintAt(address: string): Promise<{ status: number; print: string }> {
  const answer = await fetch(`${state.portal}${address}`, { signal: AbortSignal.timeout(30_000) })

  return { status: answer.status, print: theDigestOf(Buffer.from(await answer.arrayBuffer())) }
}

/** Every row of the queue of teams the reader is served, the fields these cases read. */
type TeamsRow = { id: number; kind: string; subjectId: string; body: string; photoId: number | null }

async function theTeamsQueue(reader: Person): Promise<TeamsRow[]> {
  const read: unknown = (await reader.send('GET', '/api/verification')).json()

  return (Array.isArray(read) ? read : []).flatMap((one: unknown) =>
    typeof one === 'object' && one !== null && 'queue' in one && one.queue === 'teams' && 'id' in one && typeof one.id === 'number'
      ? [
          {
            id: one.id,
            kind: 'kind' in one ? String(one.kind) : '',
            subjectId: 'subjectId' in one ? String(one.subjectId) : '',
            body: 'body' in one ? String(one.body) : '',
            photoId: 'photoId' in one && typeof one.photoId === 'number' ? one.photoId : null,
          },
        ]
      : [],
  )
}

const ofTheTeam = (rows: TeamsRow[], team: PublicTeam, kind: string) => rows.filter((one) => one.kind === kind && one.subjectId === String(team.id))

/** Presses a control and hands back the answer of the route it writes to, by the shape of the path. */
async function writesTo(page: Page, path: RegExp, method: string, control: ReturnType<Page['getByRole']>): Promise<Response> {
  const [answered] = await Promise.all([
    page.waitForResponse((one) => path.test(new URL(one.url()).pathname) && one.request().method() === method, { timeout: 60_000 }),
    press(control),
  ])

  return answered
}

/** The logo the editor's own route says he sent and is standing: the print at the end of each address. */
async function theLogosHeIsServed(editor: Member, team: PublicTeam): Promise<{ waiting: string; standing: string }> {
  const answer = await editor.person.send('GET', `/api/teams/${String(team.id)}/own-logo`)

  if (answer.status !== 200) {
    throw notMeasured(`GET /api/teams/${String(team.id)}/own-logo answered the editor ${answer.status}: ${answer.text.slice(0, 200)}`)
  }

  const read: unknown = answer.json()
  const photo = (which: string) => {
    const one: unknown = typeof read === 'object' && read !== null && which in read ? Reflect.get(read, which) : null

    return digestIn(typeof one === 'object' && one !== null && 'photo' in one ? one.photo : null)
  }

  return { waiting: photo('waiting'), standing: photo('standing') }
}

/** The row of a team on the screen „Timovi”, on the view of all the teams (phase 3 of it, 21.12.2026: no table of forms any more, a window per action). */
async function theRowOfTheTeam(desk: Visit, name: string) {
  await open(desk, `${state.portal}/sr/administracija/timovi?prikaz=svi`)

  const row = desk.page.getByRole('row').filter({ hasText: name })

  await expect(row, `the table of teams does not hold ${name} once`).toHaveCount(1)

  return row
}

/** The administration's window „Podaci tima” of a team, opened from the name in its row. */
async function opensTheTeamInTheAdministration(desk: Visit, name: string) {
  await press((await theRowOfTheTeam(desk, name)).getByRole('button', { name, exact: true }))

  const form = desk.page.getByRole('dialog', { name: words('teamTable.dataTitle', { team: name }) })

  await shown(form, 'the administration\'s window of the team did not open')

  return form
}

/** The administration's window „Logo tima” of a team, opened from the logo in its row, with the logo panel in it. */
async function opensTheLogoOfTheTeam(desk: Visit, name: string) {
  await press((await theRowOfTheTeam(desk, name)).getByRole('button', { name: new RegExp(`^(${literally(words('teamTable.logo'))}|${literally(words('teamTable.addLogo'))})$`) }))

  const window = desk.page.getByRole('dialog', { name: words('teamTable.logoTitle', { team: name }) })

  await shown(window, 'the administration\'s window of the logo of the team did not open')

  return window
}

/** The administration's logo panel of a team: a picture chosen, its circle open, and „Sačuvaj logo" pressed. */
async function theAdministrationSetsALogo(desk: Visit, team: PublicTeam, bytes: Buffer): Promise<Response> {
  const panel = desk.page.getByRole('region', { name: words('teamLogo.title'), exact: true })

  await panel.getByLabel(words('teamLogo.choose'), { exact: true }).setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: bytes })
  await shown(panel.getByRole('group', { name: words('crop.choosing') }), 'the cropper did not open over the logo the administration chose')

  return writesTo(desk.page, new RegExp(`^/api/teams/${String(team.id)}/logo$`), 'POST', panel.getByRole('button', { name: words('teamLogo.save'), exact: true }))
}

if (!teamMayBeMade) {
  test('T4 on a day no team may be made: the administration\'s „Novi tim" is refused, the screen says why, and no team appears', async ({ browser }) => {
    const organizer = await aPaidMember(state, 'Organizator')
    const name = aTeamName('Zatvoren direktno')
    const desk = await aVisitor(browser, state, 'superadmin')

    await withVisits([desk], async () => {
      await open(desk, `${state.portal}/sr/administracija/timovi?prikaz=svi`)
      await press(desk.page.getByRole('button', { name: words('teamTable.newTeam'), exact: true }))

      const form = desk.page.getByRole('dialog', { name: words('teamTable.newTeam') })

      await form.getByLabel(words('admin.field.teamName'), { exact: true }).fill(name)
      await form.getByLabel(words('admin.field.city'), { exact: true }).fill('Beograd')
      await form.getByLabel(words('admin.field.country'), { exact: true }).selectOption(await aCountry(state))
      await form.getByLabel(words('admin.field.teamOrganizer'), { exact: true }).selectOption(organizer.memberNumber)

      const refused = await writesTo(desk.page, /^\/api\/teams\/direct$/, 'POST', form.getByRole('button', { name: words('form.submit'), exact: true }))

      expect(refused.status(), `what the administration's making of a team answered on a shut day: ${await whatItSaid(refused)}`).toBe(409)
      expect(await whatItSaid(refused), 'the refusal does not name the shut window').toContain('theWindowIsShut')
      await shown(desk.page.getByText(words('teams.proposeShut'), { exact: true }), 'the screen does not say why the team was not made')
    })

    expect(await theTeamNamed(state, name), 'a team was made while the window is shut').toBeUndefined()
    expect(holding(await hisInbox(organizer.person), name), 'the organizer was told about a team that was not made').toEqual([])
  })
}

if (teamMayBeMade) {
  test('T4, making and changing: „Novi tim" stands at once with its organizer told, and „Izmeni" moves the name, the address and the description at once, the third team untouched', async ({ browser }) => {
    test.setTimeout(300_000)

    const thirdsOrganizer = await aPaidMember(state, 'TreciVodja')
    const third = await aTeamOf(state, aTeamName('Treci'), thirdsOrganizer)
    const thirdBefore = await theServedTeam(third.id)
    const organizer = await aPaidMember(state, 'Organizator')
    const bystander = await aPaidMember(state, 'Posmatrac')
    const name = aTeamName('Direktan')
    const renamed = aTeamName('Preimenovan')
    const bio = `Opis direktnog tima ${aMark()}`
    const newBio = `Nov opis direktnog tima ${aMark()}`
    const desk = await aVisitor(browser, state, 'superadmin')
    const visitor = await aVisitor(browser, state)
    const checker = await aModeratorWith(state, 'entity:teams')
    const queued = (await theTeamsQueue(checker.person)).length

    await withVisits([desk, visitor], async () => {
      /* „NOVI TIM", THROUGH THE SCREEN OF THE ADMINISTRATION. */
      await open(desk, `${state.portal}/sr/administracija/timovi?prikaz=svi`)
      await press(desk.page.getByRole('button', { name: words('teamTable.newTeam'), exact: true }))

      const form = desk.page.getByRole('dialog', { name: words('teamTable.newTeam') })

      await form.getByLabel(words('admin.field.teamName'), { exact: true }).fill(name)
      await form.getByLabel(words('admin.field.city'), { exact: true }).fill('Beograd')
      await form.getByLabel(words('admin.field.country'), { exact: true }).selectOption(await aCountry(state))
      await form.getByLabel(words('admin.field.teamOrganizer'), { exact: true }).selectOption(organizer.memberNumber)
      await form.getByLabel(new RegExp(`^${words('admin.field.teamBio')}`)).fill(bio)

      const making = await writesTo(desk.page, /^\/api\/teams\/direct$/, 'POST', form.getByRole('button', { name: words('form.submit'), exact: true }))

      expect(making.status(), `what the administration's making of a team answered: ${await whatItSaid(making)}`).toBe(201)
      expect(new URL(making.url()).origin, 'the making did not go through nginx').toBe(new URL(state.portal).origin)
      await shown(form.getByRole('status', { name: words('admin.form.saved') }), 'the screen did not say the team was saved')
      quiet(desk, 'the administration made a team')

      /* AT ONCE: public with its description, its organizer in it, nothing in the queue, and he alone is told. */
      const team = await theTeamNamed(state, name)

      if (team === undefined) {
        throw new Error(`the team ${name} the administration made is not served to a visitor`)
      }

      expect((await theServedTeam(team.id))?.bio, 'the team the administration made is served without the description it was made with').toBe(bio)
      expect((await theTeamsQueue(checker.person)).length, 'the administration\'s team went into the queue of teams').toBe(queued)
      expect(holding(await hisInbox(organizer.person), name).length, 'the organizer is not told once that the administration made his team').toBe(1)
      expect(holding(await hisInbox(bystander.person), name), 'a member who has nothing to do with the team is told about it').toEqual([])
      expect(holding(await hisInbox(thirdsOrganizer.person), name), 'the organizer of another team is told about this one').toEqual([])

      await open(visitor, `${state.portal}/sr/tim/${team.slug}`)
      await shown(visitor.page.getByRole('heading', { level: 1, name }), 'the page of the team the administration made is not drawn to a visitor')
      await expect(visitor.page.getByRole('main'), 'the page of the team does not carry the description it was made with').toContainText(bio)

      /* „IZMENI", THROUGH THE SAME SCREEN: a new name, so a new address, and a new description, at once. */
      await press(desk.page.getByRole('button', { name: words('admin.form.back'), exact: true }))

      const edit = await opensTheTeamInTheAdministration(desk, name)

      await edit.getByLabel(words('admin.field.teamName'), { exact: true }).fill(renamed)
      await edit.getByLabel(new RegExp(`^${words('admin.field.teamBio')}`)).fill(newBio)

      const changing = await writesTo(desk.page, new RegExp(`^/api/teams/${String(team.id)}$`), 'PUT', edit.getByRole('button', { name: words('form.submit'), exact: true }))

      expect(changing.status(), `what the administration's change of the team answered: ${await whatItSaid(changing)}`).toBeLessThan(300)
      quiet(desk, 'the administration changed a team')

      const after = await theServedTeam(team.id)

      expect(after?.name, 'the new name is not served at once').toBe(renamed)
      expect(after?.bio, 'the new description is not served at once').toBe(newBio)
      expect(after?.slug, 'the team kept the address of its old name').not.toBe(team.slug)
      expect((await theTeamsQueue(checker.person)).length, 'the administration\'s change went into the queue of teams').toBe(queued)
      expect(await theServedTeam(third.id), 'the third team moved when another team was changed').toEqual(thirdBefore)

      await open(visitor, `${state.portal}/sr/tim/${String(after?.slug)}`)
      await shown(visitor.page.getByRole('heading', { level: 1, name: renamed }), 'the page of the renamed team is not drawn at its new address')
      await expect(visitor.page.getByRole('main'), 'the page of the renamed team does not carry its new description').toContainText(newBio)
      quiet(visitor, 'a visitor read the team the administration made and changed')
    })
  })

  test('T4, the members: „Dodaj člana" puts him in at once and tells him alone, and where the transfer window is open „Izbaci" takes him out at once and tells him alone', async ({ browser }) => {
    test.setTimeout(300_000)

    const thirdsOrganizer = await aPaidMember(state, 'TreciVodja')
    const third = await aTeamOf(state, aTeamName('Treci'), thirdsOrganizer)
    const thirdBefore = await theServedTeam(third.id)
    const organizer = await aPaidMember(state, 'Organizator')
    const newcomer = await aPaidMember(state, 'Dodat')
    const bystander = await aPaidMember(state, 'Posmatrac')
    const name = aTeamName('Sastav')
    const team = await aTeamOf(state, name, organizer)
    const desk = await aVisitor(browser, state, 'superadmin')
    /* WHO IS IN THE TEAM, read where a visitor reads it: the members the route names under the team's number. */
    const inTheTeam = async (): Promise<string[]> => {
      const read: unknown = await (await fetch(`${state.portal}/api/competitors`, { signal: AbortSignal.timeout(30_000) })).json()

      return (Array.isArray(read) ? read : []).flatMap((one: unknown) =>
        typeof one === 'object' && one !== null && 'teamId' in one && one.teamId === team.id && 'memberNumber' in one ? [String(one.memberNumber)] : [],
      )
    }
    const inTheThird = async (): Promise<string[]> => {
      const read: unknown = await (await fetch(`${state.portal}/api/competitors`, { signal: AbortSignal.timeout(30_000) })).json()

      return (Array.isArray(read) ? read : []).flatMap((one: unknown) =>
        typeof one === 'object' && one !== null && 'teamId' in one && one.teamId === third.id && 'memberNumber' in one ? [String(one.memberNumber)] : [],
      )
    }
    const thirdsMembers = await inTheThird()

    expect(await inTheTeam(), 'the newcomer is in the team before anybody added him').not.toContain(newcomer.memberNumber)

    await withVisits([desk], async () => {
      /* The members of a team are the window „Članovi tima” over the screen „Timovi”, opened from the count in its row. */
      await press((await theRowOfTheTeam(desk, name)).getByRole('button', { name: /^\d+ (član|člana|članova)$/ }))

      const members = desk.page.getByRole('region', { name: words('admin.teamMembersOf', { team: name }), exact: true })

      await shown(members, 'the members of the team did not open under its row')

      const box = members.getByRole('combobox', { name: words('admin.teamMemberChoose'), exact: true })

      await box.fill(newcomer.name.split(' ')[0] ?? '')
      await press(desk.page.getByRole('listbox', { name: words('form.members') }).getByRole('option', { name: `${newcomer.name} (${newcomer.memberNumber})`, exact: true }))

      const adding = await writesTo(desk.page, new RegExp(`^/api/teams/${String(team.id)}/members$`), 'POST', members.getByRole('button', { name: words('admin.teamMemberAdd'), exact: true }))

      expect(adding.status(), `what „Dodaj člana" answered: ${await whatItSaid(adding)}`).toBeLessThan(300)
      await untilItStopsTalking(desk)
      quiet(desk, 'the administration added a member to a team')

      expect(await inTheTeam(), 'the member the administration added is not in the team at once').toContain(newcomer.memberNumber)
      expect(holding(await hisInbox(newcomer.person), name).length, 'the member who was added is not told once').toBe(1)
      expect(holding(await hisInbox(bystander.person), name), 'a member who was not added is told about it').toEqual([])
      expect(holding(await hisInbox(thirdsOrganizer.person), name), 'the organizer of another team is told about it').toEqual([])

      if (!windowIsOpen) {
        /* THE TRANSFER WINDOW IS SHUT (15.03.2027): a member is let in from 1 January to 31 March, and taking him out is the window's alone (PDL P13, 22.12.2026: „prelazak iz tima u tim i izlazak ostaju samo u prelaznom roku do 31. decembra"). */
        return
      }

      /* „IZBACI", with the question „Da" answers. */
      const told = (await hisInbox(newcomer.person)).length

      await press(members.getByRole('button', { name: words('admin.teamMemberOutNamed', { member: `${newcomer.name} (${newcomer.memberNumber})` }), exact: true }))

      const asking = desk.page.getByRole('dialog', { name: words('admin.teamMemberOutAsk') })
      const removing = await writesTo(desk.page, new RegExp(`^/api/teams/${String(team.id)}/members/${newcomer.memberNumber}$`), 'DELETE', asking.getByRole('button', { name: words('admin.yes'), exact: true }))

      expect(removing.status(), `what „Izbaci" answered: ${await whatItSaid(removing)}`).toBeLessThan(300)
      await untilItStopsTalking(desk)
      quiet(desk, 'the administration took a member out of a team')

      expect(await inTheTeam(), 'the member the administration took out is still in the team').not.toContain(newcomer.memberNumber)
      expect((await hisInbox(newcomer.person)).length, 'the member who was taken out is not told once more').toBe(told + 1)
      expect(holding(await hisInbox(bystander.person), name), 'a member who was not taken out is told about it').toEqual([])
      expect(await inTheThird(), 'the third team\'s members moved').toEqual(thirdsMembers)
      expect(await theServedTeam(third.id), 'the third team moved').toEqual(thirdBefore)
    })
  })

  test('T4, the logo: the administration\'s logo stands at once, served through nginx, with nothing in the queue, and „Ukloni logo" takes it down at once', async ({ browser }) => {
    test.setTimeout(300_000)

    const thirdsOrganizer = await aPaidMember(state, 'TreciVodja')
    const third = await aTeamOf(state, aTeamName('Treci'), thirdsOrganizer)
    const thirdBefore = await theServedTeam(third.id)
    const organizer = await aPaidMember(state, 'Organizator')
    const name = aTeamName('Znak')
    const team = await aTeamOf(state, name, organizer)
    const picture = aPictureOfNoise(400, 400)
    const desk = await aVisitor(browser, state, 'superadmin')
    const checker = await aModeratorWith(state, 'entity:teams')
    const queued = (await theTeamsQueue(checker.person)).length

    expect(await thePublicLogoOf(team.id), 'the team carries a logo before anybody set one').toBe('')

    await withVisits([desk], async () => {
      await opensTheLogoOfTheTeam(desk, name)

      const setting = await theAdministrationSetsALogo(desk, team, picture)

      expect(setting.status(), `what „Sačuvaj logo" answered: ${await whatItSaid(setting)}`).toBeLessThan(300)
      await untilItStopsTalking(desk)
      quiet(desk, 'the administration set a team\'s logo')

      const served = await theServedTeam(team.id)

      expect(digestIn(served?.logo ?? null), 'the logo the administration set is not the one served at once').toBe(theDigestOf(picture))
      expect(await thePrintAt(String(served?.logo)), 'the logo is not served through nginx to a visitor as the file that was set').toEqual({ status: 200, print: theDigestOf(picture) })
      expect((await theTeamsQueue(checker.person)).length, 'the administration\'s logo went into the queue of teams').toBe(queued)
      expect(await theServedTeam(third.id), 'the third team took a logo it was never given').toEqual(thirdBefore)

      /* „UKLONI LOGO", at once. */
      const panel = desk.page.getByRole('region', { name: words('teamLogo.title'), exact: true })

      await press(panel.getByRole('button', { name: words('teamLogo.remove'), exact: true }))

      const sheet = desk.page.getByRole('dialog', { name: words('teamLogo.removeAsks') })
      const taking = await writesTo(desk.page, new RegExp(`^/api/teams/${String(team.id)}/logo$`), 'DELETE', sheet.getByRole('button', { name: words('admin.form.delete'), exact: true }))

      expect(taking.status(), `what „Ukloni logo" answered: ${await whatItSaid(taking)}`).toBeLessThan(300)
      expect(await thePublicLogoOf(team.id), 'the logo the administration took down is still served').toBe('')
    })
  })

  test('T3: the editor\'s change waits while the old words stand, a second one replaces it, and only a moderator over the teams decides it, into this team alone', async ({ browser }) => {
    test.setTimeout(360_000)

    const thirdsEditor = await aPaidMember(state, 'TreciUrednik')
    const third = await aTeamOf(state, aTeamName('Treci'), thirdsEditor)
    const thirdBefore = await theServedTeam(third.id)
    const editor = await aPaidMember(state, 'Urednik')
    const name = aTeamName('Menja se')
    const team = await aTeamOf(state, name, editor)
    const inside = await aPaidMember(state, 'Clan')
    const checker = await aModeratorWith(state, 'entity:teams')
    const withoutTheRight = theModeratorWithoutTheRight(state)
    const first = `Prvi opis ${aMark()}`
    const second = `Drugi opis ${aMark()}`
    const before = await theServedTeam(team.id)

    made('putting a member who does not edit the team in it', await theSuperadmin(state).send('POST', `/api/teams/${String(team.id)}/members`, { memberNumber: inside.memberNumber }))

    const his = await aVisitorWith(browser, state, editor.session)
    const member = await aVisitorWith(browser, state, inside.session)
    /* The one who decides is the superadmin: the screen „Timovi” is his alone (phase 3, 21.12.2026). */
    const moderator = await aVisitor(browser, state, 'superadmin')
    const visitor = await aVisitor(browser, state)

    await withVisits([his, member, moderator, visitor], async () => {
      /* THE WAY IN, from the page of the team, and the change through the form. */
      const sends = async (bio: string) => {
        await open(his, `${state.portal}/sr/tim/${team.slug}`)
        await press(his.page.getByRole('link', { name: words('teams.edit'), exact: true }))
        await shown(his.page.getByRole('heading', { name: words('teams.editTitle'), exact: true }), 'the form of the change did not open')
        await his.page.getByLabel(new RegExp(`^${words('admin.field.teamBio')}`)).fill(bio)

        const sent = await writesTo(his.page, new RegExp(`^/api/teams/${String(team.id)}/changes$`), 'POST', his.page.getByRole('button', { name: words('teams.editSubmit'), exact: true }))

        expect(sent.status(), `what the change answered: ${await whatItSaid(sent)}`).toBe(201)
        expect(new URL(sent.url()).origin, 'the change did not go through nginx').toBe(new URL(state.portal).origin)
        await shown(his.page.getByRole('heading', { name: words('teams.editDoneTitle'), exact: true }), 'the screen did not say the change was sent')
        quiet(his, 'the editor sent a change of his team')
      }

      await sends(first)

      /* WHILE IT WAITS THE OLD WORDS STAND, for a visitor and on the page. */
      expect(await theServedTeam(team.id), 'the team moved before a moderator decided the change').toEqual(before)
      await open(visitor, `${state.portal}/sr/tim/${team.slug}`)
      await shown(visitor.page.getByRole('heading', { level: 1, name }))
      await expect(visitor.page.getByRole('main'), 'the page of the team shows the words that wait').not.toContainText(first)

      /* A SECOND CHANGE REPLACES THE FIRST: one card of this team's change, carrying the second words. */
      await sends(second)

      const cards = ofTheTeam(await theTeamsQueue(checker.person), team, 'teamEdit')

      expect(cards.length, 'the queue does not hold one card of the change of this team').toBe(1)
      expect(cards[0]?.body ?? '', 'the card of the change does not carry the second words').toContain(second)
      expect(cards[0]?.body ?? '', 'the card of the change still carries the first words').not.toContain(first)

      /* NOBODY ELSE MAY: a member of the team who does not edit it is sent to the front page, and the editor of the third
         team, asking the route, is answered as if there were no such team. */
      await member.page.goto(`${state.portal}/sr/tim/${team.slug}/izmena`)
      await member.page.waitForURL(`${state.portal}/sr`, { timeout: 30_000 })
      expect(
        (await thirdsEditor.person.send('POST', `/api/teams/${String(team.id)}/changes`, { name, city: 'Beograd', country: await aCountry(state), bio: 'tudje', link: '' })).status,
        'the editor of another team sent a change of this one',
      ).toBe(404)
      expect(
        (await withoutTheRight.send('POST', `/api/verification/${String(cards[0]?.id)}/decision`, { approved: true, reason: '' })).status,
        'a moderator without entity:teams decided the change of a team',
      ).toBe(404)

      /* THE APPROVAL, IN THE WINDOW OF THE CHANGE OVER THE SCREEN „TIMOVI”, writes into this team and no other. */
      const card = (await theCardOfTheItem(moderator, state.portal, name, 'teamTable.approveEdit')).filter({ hasText: second })

      await expect(card, 'the window of the change does not draw it once').toHaveCount(1)

      const decided = await writesTo(moderator.page, /^\/api\/verification\/\d+\/decision$/, 'POST', card.getByRole('button', { name: words('review.approve'), exact: true }))

      expect(decided.status(), `what the approval answered: ${await whatItSaid(decided)}`).toBeLessThan(300)
      expect(new URL(decided.url()).pathname, 'the screen decided another item than the change').toBe(`/api/verification/${String(cards[0]?.id)}/decision`)
      quiet(moderator, 'a moderator approved a change of a team')

      expect((await theServedTeam(team.id))?.bio, 'the approved change is not what the team carries').toBe(second)
      expect(await theServedTeam(third.id), 'the third team moved when another team\'s change was approved').toEqual(thirdBefore)
      expect(ofTheTeam(await theTeamsQueue(checker.person), team, 'teamEdit'), 'the change decided is still in the queue').toEqual([])
    })
  })

  test('T3, the logo: the editor\'s logo waits where only he and a moderator over the teams see it, the administration\'s stands at once beside it, and the approval puts the editor\'s up with no message', async ({ browser }) => {
    test.setTimeout(360_000)

    const thirdsEditor = await aPaidMember(state, 'TreciUrednik')
    const third = await aTeamOf(state, aTeamName('Treci'), thirdsEditor)
    const thirdBefore = await theServedTeam(third.id)
    const editor = await aPaidMember(state, 'Urednik')
    const name = aTeamName('Logo')
    const team = await aTeamOf(state, name, editor)
    const inside = await aPaidMember(state, 'Clan')
    const checker = await aModeratorWith(state, 'entity:teams')
    const withoutTheRight = theModeratorWithoutTheRight(state)
    /* TWO FILES, TWO PRINTS: the editor's and the administration's are never the same picture. */
    const his = aPictureOfNoise(400, 400)
    const theirs = aPictureOfNoise(400, 400)

    made('putting a member who does not edit the team in it', await theSuperadmin(state).send('POST', `/api/teams/${String(team.id)}/members`, { memberNumber: inside.memberNumber }))

    const editing = await aVisitorWith(browser, state, editor.session)
    const desk = await aVisitor(browser, state, 'superadmin')
    /* The one who decides is the superadmin: the screen „Timovi” is his alone (phase 3, 21.12.2026). */
    const moderator = await aVisitor(browser, state, 'superadmin')

    await withVisits([editing, desk, moderator], async () => {
      /* THE EDITOR SENDS HIS LOGO, ON THE PAGE OF THE CHANGE, IN ITS OWN BOX. */
      await open(editing, `${state.portal}/sr/tim/${team.slug}/izmena`)

      const box = editing.page.getByRole('region', { name: words('teamLogo.title'), exact: true })

      await box.getByLabel(words('teamLogo.choose'), { exact: true }).setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: his })
      await shown(box.getByRole('group', { name: words('crop.choosing') }), 'the cropper did not open over the editor\'s logo')

      const sent = await writesTo(editing.page, new RegExp(`^/api/teams/${String(team.id)}/own-logo$`), 'POST', box.getByRole('button', { name: words('teamLogo.send'), exact: true }))

      expect(sent.status(), `what „Pošalji na odobrenje" answered: ${await whatItSaid(sent)}`).toBeLessThan(300)
      await shown(box.getByText(words('teamLogo.sent'), { exact: true }), 'the box did not say the logo waits')
      quiet(editing, 'the editor sent the logo of his team')

      /* IT WAITS, AND IS NOBODY'S BUT HIS AND THE MODERATOR'S. */
      const waits = await theLogosHeIsServed(editor, team)

      expect(waits.waiting, 'the editor is not served the logo he sent as the one that waits').toBe(theDigestOf(his))
      expect(await thePublicLogoOf(team.id), 'the logo that waits is served to a visitor').toBe('')

      const at = `/api/teams/own-logo/${waits.waiting}`

      expect((await editor.person.send('GET', at)).status, 'the editor is not served his logo that waits').toBe(200)
      expect((await inside.person.send('GET', at)).status, 'a member of the team who does not edit it is served the logo that waits').toBe(404)
      expect((await thirdsEditor.person.send('GET', at)).status, 'the editor of another team is served the logo that waits').toBe(404)
      expect((await fetch(`${state.portal}${at}`, { signal: AbortSignal.timeout(30_000) })).status, 'a visitor is served the logo that waits').toBe(401)
      expect((await thePrintAt(`/api/photos/${waits.waiting}`)).status, 'the logo that waits is public under the address of a public picture').not.toBe(200)

      const cards = ofTheTeam(await theTeamsQueue(checker.person), team, 'teamLogo')

      expect(cards.length, 'the queue of teams does not hold the editor\'s logo once').toBe(1)
      expect((await checker.person.send('GET', `/api/verification/${String(cards[0]?.id)}/photo`)).status, 'the moderator over the teams is not served the logo that waits').toBe(200)
      expect((await withoutTheRight.send('GET', `/api/verification/${String(cards[0]?.id)}/photo`)).status, 'a moderator without entity:teams is served the logo that waits').toBe(404)

      /* WHILE HIS WAITS THE ROW OFFERS ONLY „Odobri logo" (owner, 21.12.2026, PDL „ODLUKE 21.12.2026 … Timovi faza 3 (PR 946)", (b)): the
         administration decides on the editor's logo first, and only then can it set its own, so there are never two logos in play. */
      const row = await theRowOfTheTeam(desk, name)

      await expect(row.getByRole('button', { name: words('teamTable.approveLogo'), exact: true }), 'the row of a team whose editor\'s logo waits does not offer „Odobri logo"').toHaveCount(1)
      await expect(row.getByRole('button', { name: new RegExp(`^(${literally(words('teamTable.logo'))}|${literally(words('teamTable.addLogo'))})$`) }), 'the row of a team whose editor\'s logo waits offers to set another logo').toHaveCount(0)

      /* THE APPROVAL, THROUGH THE QUEUE OF TEAMS: his logo goes up, and he is told nothing. */
      const told = (await hisInbox(editor.person)).length

      const card = (await theCardOfTheItem(moderator, state.portal, name, 'teamTable.approveLogo')).filter({ hasText: words('verification.teamLogo') })

      await expect(card, 'the window of the logo does not draw the editor\'s logo once').toHaveCount(1)

      const decided = await writesTo(moderator.page, /^\/api\/verification\/\d+\/decision$/, 'POST', card.getByRole('button', { name: words('review.approve'), exact: true }))

      expect(decided.status(), `what the approval of the logo answered: ${await whatItSaid(decided)}`).toBeLessThan(300)
      expect(new URL(decided.url()).pathname, 'the screen decided another item than the logo').toBe(`/api/verification/${String(cards[0]?.id)}/decision`)
      quiet(moderator, 'a moderator approved a team\'s logo')

      const served = await theServedTeam(team.id)

      expect(digestIn(served?.logo ?? null), 'the approved logo is not the one the team carries').toBe(theDigestOf(his))
      expect(await thePrintAt(String(served?.logo)), 'the approved logo is not served through nginx as the file the editor sent').toEqual({ status: 200, print: theDigestOf(his) })
      expect((await hisInbox(editor.person)).length, 'the editor was sent a message about an approved logo').toBe(told)
      expect(await theServedTeam(third.id), 'the third team took a logo it was never given').toEqual(thirdBefore)

      /* THE EDITOR TAKES IT DOWN, AT ONCE AND WITH NO APPROVAL. */
      await open(editing, `${state.portal}/sr/tim/${team.slug}/izmena`)
      await press(box.getByRole('button', { name: words('teamLogo.remove'), exact: true }))

      const sheet = editing.page.getByRole('dialog', { name: words('teamLogo.removeAsks') })
      const taking = await writesTo(editing.page, new RegExp(`^/api/teams/${String(team.id)}/own-logo$`), 'DELETE', sheet.getByRole('button', { name: words('admin.form.delete'), exact: true }))

      expect(taking.status(), `what the editor's „Ukloni logo" answered: ${await whatItSaid(taking)}`).toBeLessThan(300)
      expect(await thePublicLogoOf(team.id), 'the logo the editor took down is still served').toBe('')

      /* NOW THE ADMINISTRATION SETS ITS OWN: the editor's is decided and taken down, so the row offers to add a logo again, and the administration's stands at once. */
      await opensTheLogoOfTheTeam(desk, name)

      const set = await theAdministrationSetsALogo(desk, team, theirs)

      expect(set.status(), `what „Sačuvaj logo" answered: ${await whatItSaid(set)}`).toBeLessThan(300)
      expect(await thePublicLogoOf(team.id), 'the administration\'s logo does not stand at once').toBe(theDigestOf(theirs))
    })
  })

  if (!windowIsOpen) {
    test('T4 on a day a team may be made and the transfer window is shut: „Izbaci", leaving a team and deleting one are refused with the reason, and nobody leaves or is told', async () => {
      test.setTimeout(180_000)

      const organizer = await aPaidMember(state, 'Organizator')
      const newcomer = await aPaidMember(state, 'Dodat')
      const bystander = await aPaidMember(state, 'Posmatrac')
      const name = aTeamName('Zatvoren prelaz')
      const team = await aTeamOf(state, name, organizer)
      const admin = theSuperadmin(state)
      const inTheTeam = async (): Promise<string[]> => {
        const read: unknown = await (await fetch(`${state.portal}/api/competitors`, { signal: AbortSignal.timeout(30_000) })).json()

        return (Array.isArray(read) ? read : []).flatMap((one: unknown) =>
          typeof one === 'object' && one !== null && 'teamId' in one && one.teamId === team.id && 'memberNumber' in one ? [String(one.memberNumber)] : [],
        )
      }

      /* A MEMBER IS LET IN on this day (the other half of the decision), so there is somebody to take out. */
      expect((await admin.send('POST', `/api/teams/${String(team.id)}/members`, { memberNumber: newcomer.memberNumber })).status, 'the administration could not add a member with no team to a team from 1 January to 31 March').toBeLessThan(300)
      expect(await inTheTeam(), 'the member the administration added is not in the team').toContain(newcomer.memberNumber)

      const told = (await hisInbox(newcomer.person)).length

      /* THE THREE ARE ONE DECISION, „izlazak": the administration's taking out, the member's own leaving, and the deleting of the team. */
      const refusals = [
        { what: '„Izbaci"', answer: await admin.send('DELETE', `/api/teams/${String(team.id)}/members/${newcomer.memberNumber}`) },
        { what: 'leaving a team', answer: await newcomer.person.send('DELETE', `/api/teams/${String(team.id)}/membership`) },
        { what: 'deleting a team', answer: await admin.send('DELETE', `/api/teams/${String(team.id)}`) },
      ]

      for (const { what, answer } of refusals) {
        expect(answer.status, `what ${what} answered on a day the transfer window is shut: ${answer.text}`).toBe(409)
        expect(answer.text, `${what} was refused without the reason`).toContain('theWindowIsShut')
      }

      expect(await inTheTeam(), 'the member left, or was taken out, on a day the transfer window is shut').toContain(newcomer.memberNumber)
      expect(await theTeamNamed(state, name), 'the team was deleted on a day the transfer window is shut').toBeDefined()
      expect((await hisInbox(newcomer.person)).length, 'the member was told about a leaving that was refused').toBe(told)
      expect(holding(await hisInbox(bystander.person), name), 'a member who is not in the team is told about it').toEqual([])
    })
  }
}
