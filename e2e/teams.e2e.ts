/**
 * T1 AND T2: A TEAM PROPOSED THROUGH THE QUEUE OF TEAMS TO ITS PUBLIC PAGE, AND JOINING IT BY BOTH DOORS (predlog e2e,
 * phase 2, „timovi, poruke i privatnost").
 *
 * <p><b>The day decides what can be measured, and the server is the source of truth for it.</b> PDL: „Prelazni rok traje
 * od 15. oktobra do 31. decembra i drži sve što menja sastav tima: ulazak u tim, izlazak, osnivanje i brisanje tima."
 * (29.09.2026), „Sve što se otvaralo 11.11. pomera se na 21.11." (10.11.2026, the window of the teams from 21 November),
 * and for 2026 „prelazni rok za timove ostaje otvoren od 15.10.2026". And since 22.12.2026 (P13): „Član bez tima od 1.
 * januara do 31. marta sme i da osnuje nov tim („Prijavi tim”); nov tim dobija bodove svojih članova iz cele godine." and
 * „Od 1. januara do 31. marta član koji nema tim sme da uđe u tim; prelazak iz tima u tim i izlazak ostaju samo u
 * prelaznom roku do 31. decembra." So a team may be made on 15.03.2027 and on 22.11.2027 and not on 30.09.2026, which is
 * `A_TEAM_MAY_BE_MADE_ON`, held to the server by `public.e2e.ts`. On a day none may be made T1 measures the shut half (no
 * „Prijavi tim", the sentence in its place, and the route refusing), and T2 does not exist: no team can be made, by
 * anybody (PDL 26.09.2026, „Prozor za osnivanje tima vezuje oba pozivaoca"). On 15.03.2027 the founder is counted from
 * the season being run, and on 22.11.2027 from the one after it.
 *
 * <p><b>The decisions these cases hold</b>, by the words they are found with in PDL:
 * <ul>
 *   <li>„Naziv tima je slobodan tekst, ne sme biti zauzet, a svaki novi tim se odobrava pre nego što postane vidljiv.";</li>
 *   <li>„Osnivač odmah ulazi u svoj tim i dok je u njemu ne može da osnuje nov, a obračun bodova tima počinje tek 1.
 *       januara naredne sezone." (05.09.2026), and so the founder is counted in the season after the day and not in the
 *       running one;</li>
 *   <li>03.08.2026, the approval: „članu odmah treba da stigne obaveštenje u portal inboks da je njihov tim prihvaćen";</li>
 *   <li>„Učlanjenje ide u oba smera kroz portal: takmičar šalje administratoru tima zahtev na odobrenje, ili administrator
 *       šalje takmičaru poziv."; „Poziv u tim šalje samo administrator tog tima." (27.09.2026), and with it, derived:
 *       „Povlačenje poziva takođe sme samo administrator";</li>
 *   <li>„Odlučuje onaj koga se tiče: prijavu odobrava administrator tima, a poziv prihvata pozvani član." (05.09.2026);</li>
 *   <li>„Poslužen poziv u tim i u par se odgovara dugmetom, prihvati ili odbij." (27.09.2026).</li>
 * </ul>
 *
 * <p><b>Not asserted, and why:</b> a message to the team about the answer to its own invitation. PDL 06.09.2026 asks for
 * one („Ishod poziva se vraća timu kao poruka onome ko vodi tim"), and `TeamJoiningWriteApi` names its absence as „A HOLE
 * RATHER THAN A DECISION" for want of a sentence the owner has given; it is in PENDING (S3, „Granica „timu se vraca ishod
 * njegovog poziva""). What the team does have is measured instead: the invitation leaves the team's list of the sent ones.
 */
import { expect, test, type Page } from '@playwright/test'
import { whatItSaid } from './support/answers.ts'
import { holding, hisInbox } from './support/inbox.ts'
import { aMark, aPaidMember, type Member } from './support/league.ts'
import { aVisitor, aVisitorWith, open, type Visit } from './support/opening.ts'
import { aModeratorWith, theModeratorWithoutTheRight } from './support/profile.ts'
import { literally, theCellUnder, theRowWith } from './support/reading.ts'
import { A_TEAM_MAY_BE_MADE_ON, THE_WINDOW_IS_OPEN_ON } from './support/seed.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { aCountry, aTeamOf, theCardOfTheItem, theTeamNamed } from './support/teams.ts'
import { press, quiet, shown, withVisits } from './support/visits.ts'
import { words } from './support/words.ts'

const day = theDay()
const teamMayBeMade = A_TEAM_MAY_BE_MADE_ON[day]
const windowIsOpen = THE_WINDOW_IS_OPEN_ON[day]

if (teamMayBeMade === undefined || windowIsOpen === undefined) {
  throw notMeasured(`${day} is a day of the suite and a table of the days does not say whether teams can be made on it`)
}

/**
 * THE SEASON A CHANGE OF TEAM TAKES EFFECT IN. Inside the transfer window it is the season after the day's („Sezona od koje
 * član trči za tim je prva koja nije počela, dakle naredna godina, kog god dana da je upis.", 06.09.2026); from 1 January to
 * 31 March it is the season being run (PDL P13, 22.12.2026: „nov tim dobija bodove svojih članova iz cele godine"), which is
 * `SeasonClock.seasonATeamIsEnteredFor`. The running season is the day's year.
 */
const running = Number(day.slice(0, 4))
const takesEffect = windowIsOpen ? running + 1 : running

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

function expectMade(what: string, answer: { status: number; text: string }) {
  if (answer.status < 200 || answer.status > 299) {
    throw notMeasured(`${what} answered ${answer.status}: ${answer.text.slice(0, 300)}`)
  }
}

/** A name of a team nobody else in the run is given, with a capital so it reads as one. */
const aTeamName = (what: string) => {
  const mark = aMark()

  return `${what} ${mark.charAt(0).toUpperCase()}${mark.slice(1)}`
}

/** The link „Prijavi tim" under the table of the teams. */
const theWayToPropose = (page: Page) => page.getByRole('link', { name: words('teams.registerTeam'), exact: true })

/** The table of the teams on „Timovi", and the table of the members on the page of a team. */
const theTableOfTeams = (page: Page) => page.getByRole('table', { name: words('teams.title'), exact: true })
const theMembers = (page: Page) => page.getByRole('table', { name: words('teams.members'), exact: true })

/** The names the table of the members of a team draws, each as its cell says it. */
async function theNamesIn(page: Page): Promise<string> {
  const table = theMembers(page)

  return (await table.count()) === 0 ? '' : ((await table.textContent()) ?? '')
}

/** The application a member made to a team, as the team's administrator is served it. */
async function hisApplication(administrator: Member, team: number, member: Member): Promise<number | undefined> {
  const read: unknown = (await administrator.person.send('GET', `/api/teams/${String(team)}/applications`)).json()
  const found: unknown = (Array.isArray(read) ? read : []).find((one: unknown) => typeof one === 'object' && one !== null && 'memberNumber' in one && one.memberNumber === member.memberNumber)

  return typeof found === 'object' && found !== null && 'id' in found && typeof found.id === 'number' ? found.id : undefined
}

/** The invitation a team sent a member, as the team's administrator is served it. */
async function hisInvitation(administrator: Member, team: number, member: Member): Promise<number | undefined> {
  const read: unknown = (await administrator.person.send('GET', `/api/teams/${String(team)}/invitations`)).json()
  const found: unknown = (Array.isArray(read) ? read : []).find((one: unknown) => typeof one === 'object' && one !== null && 'memberNumber' in one && one.memberNumber === member.memberNumber)

  return typeof found === 'object' && found !== null && 'id' in found && typeof found.id === 'number' ? found.id : undefined
}

/** Presses a control and hands back the answer of the route it writes to, by the shape of the path. */
async function writesTo(page: Page, path: RegExp, method: string, control: ReturnType<Page['getByRole']>) {
  const [answered] = await Promise.all([
    page.waitForResponse((one) => path.test(new URL(one.url()).pathname) && one.request().method() === method, { timeout: 60_000 }),
    press(control),
  ])

  return answered
}

if (!teamMayBeMade) {
  test('T1 on a day no team may be made: no „Prijavi tim", the sentence in its place, and the route refuses the proposal', async ({ browser }) => {
    test.setTimeout(180_000)

    const member = await aPaidMember(state, 'Predlagac')
    const visit = await aVisitorWith(browser, state, member.session)

    await withVisits([visit], async () => {
      await open(visit, `${state.portal}/sr/timovi`)
      await shown(visit.page.getByText(words('teams.proposeShut'), { exact: true }), 'the sentence of the shut window is not where „Prijavi tim" would be')
      await expect(theWayToPropose(visit.page), '„Prijavi tim" is drawn while the window is shut').toHaveCount(0)
      quiet(visit, 'a member opening the teams with the window shut')
    })

    const name = aTeamName('Zatvoren')
    const proposed = await member.person.send('POST', '/api/teams', { name, city: 'Beograd', country: await aCountry(state), bio: '', link: '' })

    expect(proposed.status, `a team was proposed while the window is shut: ${proposed.text}`).not.toBe(201)
    expect(proposed.status, `the route refused the proposal with another answer than the one it gives a member it does not take: ${proposed.text}`).toBe(404)
  })
}

if (teamMayBeMade) {
  test('T1: a member proposes a team, it is nowhere until a moderator approves it, then it is public with its founder counted from the season he enters it for, and he alone is told', async ({ browser }) => {
    test.setTimeout(300_000)

    const founder = await aPaidMember(state, 'Osnivac')
    const third = await aPaidMember(state, 'Neupucen')
    const earlier = await aPaidMember(state, 'Raniji')
    const later = await aPaidMember(state, 'Kasniji')
    const checker = await aModeratorWith(state, 'entity:teams')
    const withoutTheRight = theModeratorWithoutTheRight(state)
    const name = aTeamName('Predlog')
    const bio = `Opis tima ${aMark()}`
    const earlierName = aTeamName('Raniji predlog')
    const laterName = aTeamName('Kasniji predlog')

    const his = await aVisitorWith(browser, state, founder.session)
    /* The one who decides is the superadmin: the screen „Timovi” is his alone (phase 3, 21.12.2026), and the route's own answers to a moderator are asked below through `checker`. */
    const moderator = await aVisitor(browser, state, 'superadmin')
    const visitor = await aVisitor(browser, state)

    await withVisits([his, moderator, visitor], async () => {
      /* TWO PROPOSALS OF OTHER MEMBERS, one made before the one measured and one after it, and neither is decided: whichever
         end of the queue the screen takes its card from, the card measured is not that one, and the queue holds a card
         that a decision of the wrong one would take away. A queue of one card cannot tell the card measured from the first. */
      expectMade('proposing the team that was proposed before', await earlier.person.send('POST', '/api/teams', { name: earlierName, city: 'Beograd', country: await aCountry(state), bio: '', link: '' }))

      /* THE PROPOSAL, THROUGH THE SCREEN: „Prijavi tim" under the table, the form, „Pošalji predlog". */
      await open(his, `${state.portal}/sr/timovi`)
      await press(theWayToPropose(his.page))
      await shown(his.page.getByRole('heading', { name: words('teams.proposeTitle'), exact: true }))
      await his.page.getByLabel(words('admin.field.teamName'), { exact: true }).fill(name)
      await his.page.getByLabel(words('admin.field.city'), { exact: true }).fill('Beograd')
      await press(his.page.getByRole('listbox', { name: words('form.places') }).getByRole('option', { name: /^Beograd/ }).first())
      await his.page.getByLabel(new RegExp(`^${literally(words('admin.field.teamBio'))}`)).fill(bio)

      const sent = await writesTo(his.page, /^\/api\/teams$/, 'POST', his.page.getByRole('button', { name: words('teams.proposeSubmit'), exact: true }))

      expect(sent.status(), `what POST /api/teams answered: ${await whatItSaid(sent)}`).toBe(201)
      expect(new URL(sent.url()).origin, 'the proposal did not go through nginx').toBe(new URL(state.portal).origin)

      const body: unknown = sent.request().postDataJSON()

      expect(typeof body === 'object' && body !== null ? Reflect.get(body, 'name') : undefined, 'the screen proposed another name than the one typed').toBe(name)
      await shown(his.page.getByRole('heading', { name: words('teams.proposeDoneTitle'), exact: true }), 'the screen did not say the proposal was sent')
      quiet(his, 'proposing a team')
      expectMade('proposing the team that was proposed after', await later.person.send('POST', '/api/teams', { name: laterName, city: 'Beograd', country: await aCountry(state), bio: '', link: '' }))

      /* NOWHERE BEFORE IT IS APPROVED: not in the public list, and nobody is told anything. */
      expect(await theTeamNamed(state, name), 'the proposed team is public before a moderator approved it').toBeUndefined()
      expect(holding(await hisInbox(founder.person), name), 'the founder is told about a team nobody approved').toEqual([])

      /* THE READER WITHOUT THE RIGHT is answered as if the item were not there. */
      const rows: unknown = (await checker.person.send('GET', '/api/verification')).json()
      const item: unknown = (Array.isArray(rows) ? rows : []).find((one: unknown) => typeof one === 'object' && one !== null && 'queue' in one && one.queue === 'teams' && JSON.stringify(one).includes(name))
      const itemId = typeof item === 'object' && item !== null && 'id' in item && typeof item.id === 'number' ? item.id : undefined

      if (itemId === undefined) {
        throw notMeasured(`the moderator over the teams is not served the proposal ${name} in GET /api/verification`)
      }

      /* WHERE THE PROPOSAL STANDS AMONG THE ONES THE ROUTE SERVES: the ids of the items of the queue of teams, and the card measured is neither the lowest nor the highest. */
      const served = async (): Promise<number[]> => {
        const all: unknown = (await checker.person.send('GET', '/api/verification')).json()

        return (Array.isArray(all) ? all : [])
          .filter((one: unknown) => typeof one === 'object' && one !== null && 'queue' in one && one.queue === 'teams')
          .map((one: unknown) => (typeof one === 'object' && one !== null && 'id' in one && typeof one.id === 'number' ? one.id : -1))
      }
      const ids = await served()

      expect(Math.min(...ids), 'the proposal measured is the first one of the queue of teams, so deciding the first one would pass').toBeLessThan(itemId)
      expect(Math.max(...ids), 'the proposal measured is the last one of the queue of teams, so deciding the last one would pass').toBeGreaterThan(itemId)

      expect(
        (await withoutTheRight.send('POST', `/api/verification/${String(itemId)}/decision`, { approved: true, reason: '' })).status,
        'a moderator without entity:teams decided a proposal of a team',
      ).toBe(404)

      /* THE APPROVAL, IN THE WINDOW OF THE PROPOSAL OVER THE SCREEN „TIMOVI”. */
      const card = await theCardOfTheItem(moderator, state.portal, name, 'teamTable.approveProposal')

      await expect(card, 'the window of the proposal does not hold its card once').toHaveCount(1)
      await expect(card, 'the card of the proposal does not name the member who proposed it').toContainText(founder.name)

      const decided = await writesTo(moderator.page, /^\/api\/verification\/\d+\/decision$/, 'POST', card.getByRole('button', { name: words('review.approve'), exact: true }))

      expect(decided.status(), `what the approval answered: ${await whatItSaid(decided)}`).toBeLessThan(300)
      expect(new URL(decided.url()).pathname, 'the screen decided another item than the proposal').toBe(`/api/verification/${String(itemId)}/decision`)
      quiet(moderator, 'approving a team')

      /* THE OTHER TWO STILL WAIT: not public, nobody told, and each card still in the queue once while the one decided is gone. */
      expect(await theTeamNamed(state, earlierName), 'a proposal that was not decided is public').toBeUndefined()
      expect(await theTeamNamed(state, laterName), 'a proposal that was not decided is public').toBeUndefined()
      expect(holding(await hisInbox(earlier.person), earlierName), 'a member whose proposal waits is told about it').toEqual([])
      expect(holding(await hisInbox(later.person), laterName), 'a member whose proposal waits is told about it').toEqual([])
      expect((await served()).length, 'deciding the proposal measured decided another item of the queue of teams too, or none').toBe(ids.length - 1)
      expect(await served(), 'the item decided is still in the queue of teams').not.toContain(itemId)
      await open(moderator, `${state.portal}/sr/administracija/timovi`)
      await expect(moderator.page.getByRole('row').filter({ hasText: earlierName }), 'the proposal made before is not in the table once').toHaveCount(1)
      await expect(moderator.page.getByRole('row').filter({ hasText: laterName }), 'the proposal made after is not in the table once').toHaveCount(1)
      /* The one decided is a team now, so its row says no proposal waits in it. */
      await expect(moderator.page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: new RegExp(`^${literally(words('teamTable.approveProposal'))}`) }), 'the proposal decided still waits in the table').toHaveCount(0)

      /* PUBLIC, WITH ITS FOUNDER, COUNTED FROM THE SEASON HE ENTERS IT FOR (the one after the day inside the window, the running one from 1 January to 31 March). */
      const team = await theTeamNamed(state, name)

      if (team === undefined) {
        throw new Error(`the approved team ${name} is not in GET /api/teams`)
      }

      await open(visitor, `${state.portal}/sr/tim/${team.slug}?sezona=${String(takesEffect)}`)
      await shown(visitor.page.getByRole('heading', { level: 1, name }), 'the page of the approved team is not drawn to a visitor')
      expect(await theNamesIn(visitor.page), `the founder is not among the members of ${String(takesEffect)}`).toContain(founder.name)

      await open(visitor, `${state.portal}/sr/timovi?sezona=${String(takesEffect)}`)

      const next = theRowWith(theTableOfTeams(visitor.page), name)

      expect(await theCellUnder(theTableOfTeams(visitor.page), next, words('teams.columns.members')), `the team does not count its founder in ${String(takesEffect)}`).toBe('1')

      await open(visitor, `${state.portal}/sr/timovi?sezona=${String(running)}`)

      const now = theRowWith(theTableOfTeams(visitor.page), name)

      /* Counted from the season after the day inside the window (so 0 in the running one), and from the running season where the founder enters it (so 1). */
      expect(await theCellUnder(theTableOfTeams(visitor.page), now, words('teams.columns.members')), `the team counts its founder in the running season ${String(running)} as the day says it should not or should`).toBe(takesEffect === running ? '1' : '0')
      quiet(visitor, 'a visitor reading the approved team')

      /* HE ALONE IS TOLD. */
      const told = holding(await hisInbox(founder.person), name)

      expect(told.length, 'the founder is not told once that his team was approved').toBe(1)
      expect(holding(await hisInbox(third.person), name), 'a member who proposed nothing is told about somebody else\'s team').toEqual([])

      /* AND WHILE HE IS IN IT, HE DOES NOT FOUND A SECOND ONE. */
      await open(his, `${state.portal}/sr/timovi`)
      await expect(theWayToPropose(his.page), '„Prijavi tim" is offered to a member who is in a team').toHaveCount(0)

      const again = await founder.person.send('POST', '/api/teams', { name: aTeamName('Drugi'), city: 'Beograd', country: await aCountry(state), bio: '', link: '' })

      expect(again.status, `a member in a team proposed a second one: ${again.text}`).toBe(404)
    })
  })

  test('T2: an application and an invitation, each answered by the one it concerns, each withdrawn by the one who made it, and nobody else may do any of it', async ({ browser }) => {
    test.setTimeout(360_000)

    const founder = await aPaidMember(state, 'Vodja')
    const first = await aPaidMember(state, 'Prvi')
    const applicant = await aPaidMember(state, 'Prijavljen')
    const invited = await aPaidMember(state, 'Pozvan')
    const stranger = await aPaidMember(state, 'Stranac')
    const takenBack = await aPaidMember(state, 'Povucen')
    const earlier = await aPaidMember(state, 'Raniji')
    const name = aTeamName('Tim')
    const team = await aTeamOf(state, name, founder)
    const teamPage = `${state.portal}/sr/tim/${team.slug}`

    const lead = await aVisitorWith(browser, state, founder.session)
    const asksFirst = await aVisitorWith(browser, state, first.session)
    const asks = await aVisitorWith(browser, state, applicant.session)
    const isAsked = await aVisitorWith(browser, state, invited.session)
    const takenBackVisit = await aVisitorWith(browser, state, takenBack.session)

    await withVisits([lead, asksFirst, asks, isAsked, takenBackVisit], async () => {
      /* TWO APPLICATIONS, THROUGH THE SCREEN, the first member's before the applicant's. */
      const inTurn: [Visit, Member][] = [
        [asksFirst, first],
        [asks, applicant],
      ]

      for (const [visit, who] of inTurn) {
        await open(visit, teamPage)

        const applied = await writesTo(visit.page, /^\/api\/teams\/\d+\/applications$/, 'POST', visit.page.getByRole('button', { name: words('teams.join'), exact: true }))

        expect(applied.status(), `what ${who.name}'s application answered: ${await whatItSaid(applied)}`).toBe(201)
        await shown(visit.page.getByRole('button', { name: words('teams.joinWithdraw'), exact: true }), `${who.name} is not offered to withdraw the application he made`)
        quiet(visit, `${who.name} applying to a team`)
      }

      const applicationOfTheApplicant = await hisApplication(founder, team.id, applicant)
      const applicationOfTheFirst = await hisApplication(founder, team.id, first)

      if (applicationOfTheApplicant === undefined || applicationOfTheFirst === undefined) {
        throw notMeasured(`the administrator of ${name} is not served both applications`)
      }

      /* NOBODY BUT THE ONE WHO APPLIED WITHDRAWS AN APPLICATION. */
      expect(
        (await stranger.person.send('DELETE', `/api/teams/${String(team.id)}/applications/${String(applicationOfTheFirst)}`)).status,
        'a member withdrew somebody else\'s application',
      ).toBe(404)

      /* THE ADMINISTRATOR TAKES THE SECOND ONE IN, FROM THE PAGE OF HIS TEAM: not the first row of the list. */
      await open(lead, teamPage)

      const waiting = lead.page.getByRole('listitem').filter({ has: lead.page.getByRole('button', { name: new RegExp(`^${literally(words('teams.joinTaken'))}`) }) })

      await expect(waiting, 'the page of the team does not list the two applications').toHaveCount(2)
      await expect(waiting.first(), 'the applicant is the first row of the list, so taking the first row in would pass').not.toContainText(applicant.name)

      const decided = await writesTo(lead.page, /^\/api\/teams\/\d+\/applications\/\d+$/, 'PUT', lead.page.getByRole('button', { name: words('teams.joinTakenNamed', { name: applicant.name }), exact: true }))

      expect(decided.status(), `what taking the applicant in answered: ${await whatItSaid(decided)}`).toBe(204)
      expect(new URL(decided.url()).pathname, 'the screen decided another application than the applicant\'s').toBe(`/api/teams/${String(team.id)}/applications/${String(applicationOfTheApplicant)}`)
      quiet(lead, 'the administrator taking a member in')

      /* HE IS IN, THE FIRST ONE IS NOT, AND HE ALONE IS TOLD. */
      await open(lead, `${teamPage}?sezona=${String(takesEffect)}`)
      expect(await theNamesIn(lead.page), 'the member taken in is not among the members').toContain(applicant.name)
      expect(await theNamesIn(lead.page), 'the member whose application waits is among the members').not.toContain(first.name)
      expect(holding(await hisInbox(applicant.person), `Primljen si u tim "${name}"`).length, 'the member taken in is not told once').toBe(1)
      expect(holding(await hisInbox(first.person), name), 'the member whose application waits is told something about the team').toEqual([])
      expect(holding(await hisInbox(stranger.person), name), 'a member who asked nothing is told about the team').toEqual([])

      /* THE FIRST ONE WITHDRAWS HIS OWN, THROUGH THE SCREEN, and may ask again. */
      await open(asksFirst, teamPage)

      const withdrawn = await writesTo(asksFirst.page, /^\/api\/teams\/\d+\/applications\/\d+$/, 'DELETE', asksFirst.page.getByRole('button', { name: words('teams.joinWithdraw'), exact: true }))

      expect(withdrawn.status(), `what withdrawing the application answered: ${await whatItSaid(withdrawn)}`).toBe(204)
      expect(new URL(withdrawn.url()).pathname, 'the screen withdrew another application').toBe(`/api/teams/${String(team.id)}/applications/${String(applicationOfTheFirst)}`)
      await shown(asksFirst.page.getByRole('button', { name: words('teams.join'), exact: true }), 'a member who withdrew his application is not offered to apply again')
      expect(await hisApplication(founder, team.id, first), 'the withdrawn application is still served to the team').toBeUndefined()
      quiet(asksFirst, 'withdrawing an application')

      /* THE INVITATION: ONLY THE ADMINISTRATOR SENDS ONE. A member of the team has no „Pozovi u tim", and the route answers
         him as if it were not there. */
      await open(asks, `${state.portal}/sr/takmicar/${invited.memberNumber}`)
      await expect(asks.page.getByRole('button', { name: words('teams.invite'), exact: true }), 'a member of the team who does not lead it is offered „Pozovi u tim"').toHaveCount(0)
      expect(
        (await applicant.person.send('POST', `/api/teams/${String(team.id)}/invitations`, { memberNumber: stranger.memberNumber })).status,
        'a member of the team who does not lead it invited somebody',
      ).toBe(404)

      /* AN INVITATION THAT WAS SENT BEFORE THE ONE MEASURED, and is never answered: while the case answers the two that
         follow, the team holds at least two open ones and the one measured is never the first of its list nor the oldest. A
         list of one row cannot tell the invitation measured from the first one. */
      expectMade('inviting the member whose invitation stays open to the end', await founder.person.send('POST', `/api/teams/${String(team.id)}/invitations`, { memberNumber: earlier.memberNumber }))

      const theEarlier = await hisInvitation(founder, team.id, earlier)

      if (theEarlier === undefined) {
        throw notMeasured(`the administrator of ${name} is not served the first invitation he sent`)
      }

      await open(lead, `${state.portal}/sr/takmicar/${invited.memberNumber}`)

      const sent = await writesTo(lead.page, /^\/api\/teams\/\d+\/invitations$/, 'POST', lead.page.getByRole('button', { name: words('teams.invite'), exact: true }))

      expect(sent.status(), `what the invitation answered: ${await whatItSaid(sent)}`).toBe(201)

      const asked: unknown = sent.request().postDataJSON()

      expect(typeof asked === 'object' && asked !== null ? Reflect.get(asked, 'memberNumber') : undefined, 'the screen invited somebody other than the member whose profile it is').toBe(invited.memberNumber)
      await shown(lead.page.getByText(words('teams.invited', { team: name }), { exact: true }), 'the profile does not say the invitation was sent')
      quiet(lead, 'the administrator inviting a member')

      /* IT STANDS IN HIS INBOX AND IN NOBODY ELSE'S. */
      const theInvitation = holding(await hisInbox(invited.person), `Poziv u tim "${name}"`)

      expect(theInvitation.length, 'the invited member is not served the invitation once').toBe(1)
      expect(holding(await hisInbox(stranger.person), name), 'a third member is served the invitation of somebody else').toEqual([])
      expect(holding(await hisInbox(founder.person), `Poziv u tim "${name}"`), 'the administrator is served the invitation he sent').toEqual([])

      const invitation = await hisInvitation(founder, team.id, invited)

      if (invitation === undefined) {
        throw notMeasured(`the administrator of ${name} is not served the invitation he sent`)
      }

      expect(invitation, 'the invitation measured is the first one of the team, so answering the first one would pass').toBeGreaterThan(theEarlier)

      /* NOBODY BUT THE ONE INVITED ANSWERS IT. */
      expect(
        (await stranger.person.send('PUT', `/api/teams/${String(team.id)}/invitations/${String(invitation)}`, { accepted: true })).status,
        'a member answered an invitation sent to somebody else',
      ).toBe(404)
      expect(await hisInvitation(founder, team.id, invited), 'an answer of somebody else closed the invitation').toBe(invitation)

      /* HE ACCEPTS IT, WITH THE BUTTON OF THE MESSAGE. */
      await open(isAsked, `${state.portal}/sr/poruke/${String(theInvitation[0]?.id)}`)

      const accepted = await writesTo(isAsked.page, /^\/api\/teams\/\d+\/invitations\/\d+$/, 'PUT', isAsked.page.getByRole('button', { name: words('teams.inviteAccept'), exact: true }))

      expect(accepted.status(), `what accepting the invitation answered: ${await whatItSaid(accepted)}`).toBe(204)
      expect(new URL(accepted.url()).pathname, 'the button answered another invitation').toBe(`/api/teams/${String(team.id)}/invitations/${String(invitation)}`)
      quiet(isAsked, 'a member accepting an invitation')

      await open(lead, `${teamPage}?sezona=${String(takesEffect)}`)
      expect(await theNamesIn(lead.page), 'the member who accepted is not among the members').toContain(invited.name)
      expect(await hisInvitation(founder, team.id, invited), 'the accepted invitation is still on the team\'s list of the sent ones').toBeUndefined()
      expect(await hisInvitation(founder, team.id, earlier), 'accepting an invitation answered another one of the team: the one sent before is no longer open').toBe(theEarlier)
      expect(await theNamesIn(lead.page), 'the member whose invitation is still open is among the members').not.toContain(earlier.name)

      /* AN INVITATION TAKEN BACK: only by the administrator, and then the member cannot accept it. */
      expectMade('inviting the member whose invitation is taken back', await founder.person.send('POST', `/api/teams/${String(team.id)}/invitations`, { memberNumber: takenBack.memberNumber }))

      const second = await hisInvitation(founder, team.id, takenBack)

      if (second === undefined) {
        throw notMeasured(`the administrator of ${name} is not served the second invitation he sent`)
      }

      expect(second, 'the invitation taken back is the first one of the team, so taking back the first one would pass').toBeGreaterThan(theEarlier)

      expect(
        (await applicant.person.send('DELETE', `/api/teams/${String(team.id)}/invitations/${String(second)}`)).status,
        'a member of the team who does not lead it took an invitation back',
      ).toBe(404)
      expect(await hisInvitation(founder, team.id, takenBack), 'an invitation was taken back by somebody who does not lead the team').toBe(second)

      await open(lead, teamPage)

      const back = await writesTo(lead.page, /^\/api\/teams\/\d+\/invitations\/\d+$/, 'DELETE', lead.page.getByRole('button', { name: words('teams.inviteWithdrawNamed', { name: takenBack.name }), exact: true }))

      expect(back.status(), `what taking the invitation back answered: ${await whatItSaid(back)}`).toBe(204)
      expect(new URL(back.url()).pathname, 'the screen took back another invitation').toBe(`/api/teams/${String(team.id)}/invitations/${String(second)}`)
      quiet(lead, 'the administrator taking an invitation back')
      expect(await hisInvitation(founder, team.id, takenBack), 'the invitation taken back is still on the team\'s list of the sent ones').toBeUndefined()
      expect(await hisInvitation(founder, team.id, earlier), 'taking an invitation back took back another one of the team: the one sent before is no longer open').toBe(theEarlier)
      expect(holding(await hisInbox(earlier.person), `Poziv u tim "${name}"`).length, 'the member whose invitation stays open lost the message of it').toBe(1)

      const hisMessage = holding(await hisInbox(takenBack.person), `Poziv u tim "${name}"`)

      expect(hisMessage.length, 'the member whose invitation was taken back lost the message of it').toBe(1)
      /* WHAT THE MESSAGE SAYS ONCE THE INVITATION IS GONE is not decided anywhere (`TeamJoiningWriteApi`: „Any message to
         the invited member when a team takes its invitation back... no sentence exists anywhere for it"), so the case asks
         only what follows from the invitation being gone: the message stays, and nothing on it answers an invitation. */
      await open(takenBackVisit, `${state.portal}/sr/poruke/${String(hisMessage[0]?.id)}`)
      await shown(takenBackVisit.page.getByRole('heading', { level: 1, name: `Poziv u tim "${name}"` }), 'the message of an invitation taken back is not drawn')
      await expect(takenBackVisit.page.getByRole('button', { name: words('teams.inviteAccept'), exact: true }), 'an invitation taken back can still be accepted').toHaveCount(0)
      await expect(takenBackVisit.page.getByRole('button', { name: words('teams.inviteRefuse'), exact: true }), 'an invitation taken back can still be refused').toHaveCount(0)
      quiet(takenBackVisit, 'reading an invitation that was taken back')
    })
  })
}
