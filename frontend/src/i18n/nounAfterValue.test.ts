import sr from './sr.json'
import { WHOLE_PORTAL } from '../test/sources'

/**
 * A WORD AFTER A VALUE, AND WHY IT DOES NOT CHANGE WITH IT (owner, 27.12.2026: „Obrati pažnju na gramatiku. Ovo vazi
 * za sva mesta na sajtu.").
 *
 * In Serbian a noun after a number takes its form from the number, so a sentence that puts a number before a noun has
 * to hold its three forms (`translate.ts`). Which word is a noun and which value is a number cannot be read off the
 * dictionary, so the question asked is wider and needs neither: **every sentence without forms in which a word follows
 * a value stands here, under the reason its word is the same whatever the value.** A new one fails until somebody says
 * which reason is its own, or gives it forms.
 *
 * **What this does not see.** A word drawn in an element of its own beside a figure (`MyDay.tsx`, `PlanCard.tsx`: the
 * word for points is for that reason one key with forms, `units.pointsWord`, which without a number answers its own
 * name); a word put together in code; a sentence that already has forms, about a second value inside one of them; and
 * a noun that stands BEFORE the value.
 */
const AFTER_A_VALUE = /\{\w+\}[”“")]?\s+\p{L}/u

/** A name, a text or a phrase already declined where it was made: the word after it does not count it. */
const A_NAME_OR_A_PHRASE = `
  seo.competitor.shareTitle seo.event.andLast seo.event.upTo editor.tableUnknown editor.tableMiswritten editor.tableMiswrittenSection
  registration.healthStatement registration.doneText pair.inviteBody pair.endedBody pair.endedBodyFemale
  event.goingTo event.route.nextNamedAid teams.proposeDone teams.editDone teams.joinNoSubject teams.joinNoBody teams.invited
  teams.inviteMissedBody teams.inviteMissedBodyFemale admin.dropRaceNamed admin.eventSaveTakes admin.eventDeleteTakes
  admin.teamMemberOutWhom ducats.sentence ducats.stepUp verification.refusedCardNamed verification.changedCardNamed
  verification.decidedProposalNamed
  leagueTable.highlighted leagueTable.highlightedLater leagueTable.notHighlighted leagueTable.viewNamed
  leagueTable.dataSaved account.emailSent rosterScreen.viberOn rosterScreen.viberOff eventTable.raceGone
  rosterScreen.shirt.said.given rosterScreen.shirt.said.notGiven rosterScreen.shirt.said.ordered rosterScreen.shirt.said.notOrdered
  teamTable.nextLeads sponsorTable.unseenBox sponsorTable.unseenStrip sponsorTable.unseenBoth sponsorTable.inTheBox
  sponsorTable.outOfTheBox sponsorTable.inTheStrip sponsorTable.outOfTheStrip sponsorTable.onWithoutALogo
  sponsorTable.mainTakesOver sponsorTable.saved sponsorTable.savedLogoNot pageEditor.typedByHand
  pageFinding.theDrawingIsThereTwice pageFinding.theLinkIsNotAllowed pageFinding.thePortalHasNoSuchAddress
  pageFinding.theDirectionOfTheTextIsTurned pageFinding.theNumberIsTyped pageFinding.theSignatureIsTyped
`

/** A year, a day, a period or a length of time written out. */
const A_DATE_OR_A_TIME = `
  pair.brokenBody calendar.kindAt calendar.spanDays event.head.at event.head.twoDays event.head.moreDays event.head.twoWeekdays
  event.after.worth.record event.after.worth.fasterHere event.after.worth.fartherHere event.after.worth.timeHere
  newResult.timeAndPace newResult.tooFast newResult.tooLong
  profile.inTeam teams.joinDoneBody teams.joinWhenPaid teams.inviteBody teams.inviteAccepted
  teams.inviteAcceptedFemale membership.categoryYouRunIn membership.feeExemptNoRenewal membership.paidFor
  membership.paidFromBalance membership.letIn membership.alreadyPaid admin.race.notDeleted admin.referralSettled
  admin.race.endsNextDay admin.race.endsLater
  leagueTable.frozenSince memberData.categoryHeRunsIn rosterScreen.historyReactivated
  rosterScreen.bookSays.membership eventTable.season.frozen eventTable.season.frozenDelete pageText.announced
  pageText.replacedSince pageText.isAnnounced pagePublish.doneLater priceTable.next priceWindow.startsOn
  priceWindow.referralLocks priceWindow.referralOpens visits.lead visits.leadSeason
`

/** A number that names or orders, or one side of „at of so many": the word after it does not count it. */
const A_NUMBER_THAT_COUNTS_NOTHING_AFTER_IT = `
  shell.waiting panel.season.held event.rating.stars profile.showingDucats profile.showingResults review.statement.taken
  event.route.fromTo review.statement.onTheStatement admin.race.wrong.outOfBounds pager.showing pager.page rosterScreen.panel.shown
  eventTable.work.position groupReview.stepOf groupReview.where groupReview.sending pageTable.next
  pageVersions.compareNamed pageVersions.withdrawSays pageVersions.withdrawnSaid pageVersions.restoreSays
  pageEditor.withoutVersion pagePublish.kept pagePublish.done pageNumbers.article.one.are
  pageNumbers.article.one.will pageNumbers.article.many.are pageNumbers.article.many.will
  pageNumbers.section.one.are pageNumbers.section.one.will pageNumbers.section.many.are
  pageNumbers.section.many.will visits.tiles.perDay visits.tiles.perVisit visits.tiles.phoneOrNot visits.tiles.perHundred panelMail.meter panelMail.spent
`

/** An abbreviation of a unit or of a currency, „odsto", or an amount that already carries its own. */
const AN_ABBREVIATION_OR_AN_AMOUNT = `
  units.kilometers units.meters event.lanes.climb event.after.finish.climb event.course.scale membership.junior
  event.route.apart event.route.climb event.route.climbFromTheStart event.route.fromTheStart event.route.gone
  raceCourse.upAndDown
  membership.priceNow membership.costs membership.referralNote review.ascentLine review.descentLine
  rosterScreen.creditCancelledPartly rosterScreen.creditAlreadySpent rosterScreen.creditTakenBack
  rosterScreen.creditStays rosterScreen.reactivateSays rosterScreen.historyBasisChanged rosterScreen.creditProposal
  sponsorTable.now sponsorTable.nowBoxOnly sponsorTable.nowStripOnly priceWindow.fixed priceWindow.rate
  panelHealth.copy.size panelHealth.disk.free
`

/** A number the portal fixes, whose form is the one written: 12 points, 12 characters, 240 pixels, and the longest
 *  a box of a form takes, every one of which ends in a nought. A number that changes brings its sentence here. */
const A_FIXED_NUMBER = `
  form.errors.minLength form.errors.maxLength newPassword.passwordHint newPassword.formIsNotComplete
  account.passwordFormIsNotComplete membership.firstSeasonClosed memberData.categoryClosed crop.tooSmall
  visits.posts.hint visits.tiles.more visits.tiles.less visits.tiles.same
`

/** Whether a branch is one sentence in its forms: „other" beside nothing but the names of forms. `rosterScreen.reason`
 *  has an „other" among its reasons and is a branch like any. */
const isForms = (node: object) =>
  'other' in node && Object.keys(node).every((name) => ['one', 'few', 'other'].includes(name))

/** Every sentence without forms. */
function sentences(node: object, stem: string): [string, string][] {
  return Object.entries(node).flatMap(([key, value]): [string, string][] => {
    const full = stem === '' ? key : `${stem}.${key}`

    if (typeof value === 'string') {
      return [[full, value]]
    }

    return typeof value === 'object' && value !== null && !isForms(value) ? sentences(value, full) : []
  })
}

describe('a word after a value', () => {
  it('stands under a reason, or its sentence has forms', () => {
    const every = sentences(sr, '')
    const excused = [
      A_NAME_OR_A_PHRASE,
      A_DATE_OR_A_TIME,
      A_NUMBER_THAT_COUNTS_NOTHING_AFTER_IT,
      AN_ABBREVIATION_OR_AN_AMOUNT,
      A_FIXED_NUMBER,
    ].flatMap((group) => group.trim().split(/\s+/))

    expect(every.length, 'the dictionary still has sentences in it').toBeGreaterThan(WHOLE_PORTAL)
    expect(
      every.filter(([, text]) => AFTER_A_VALUE.test(text)).map(([key]) => key).sort(),
    ).toEqual([...excused].sort())
  })

  it('has all three forms in every sentence that has forms at all', () => {
    const forms = (node: object, stem: string): [string, string[]][] =>
      Object.entries(node).flatMap(([key, value]): [string, string[]][] => {
        const full = stem === '' ? key : `${stem}.${key}`

        if (typeof value !== 'object' || value === null) {
          return []
        }

        return isForms(value) || 'few' in value ? [[full, Object.keys(value).sort()]] : forms(value, full)
      })
    const every = forms(sr, '')

    expect(every.map(([key]) => key)).toContain('units.pointsWord')
    expect(every.filter(([, names]) => names.join() !== 'few,one,other')).toEqual([])
  })
})
