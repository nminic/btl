/**
 * EVERY STYLESHEET THE PORTAL'S CODE IMPORTS, IN THE ORDER THE CASCADE HAS ALWAYS READ THEM, loaded with the
 * portal itself (inkrement „Poboljšanje performansi”, korak 2).
 *
 * <p><b>Why the order is written down.</b> Until 22.11.2026 the portal was one piece, and the order of its
 * rules was whatever order the bundler met their stylesheets in while walking the one piece; at equal
 * specificity the later rule wins, so that order was a fact every screen was tuned against without anybody
 * having written it (ADL A7, 13.08.2026: „kod istog stepena specifičnosti odlučuje redosled”). Cut into a
 * piece per screen, the bundler meets them in another order. Measured on the change, with every element's
 * computed style compared in Chrome on 49 addresses at 360, 768 and 1280 against the build before it: the
 * moved order changed what two screens of the administration draw (a refused button lost its
 * `not-allowed` cursor on the queue of teams, and a row of the moderators grew by 3 px). So the order is
 * no longer left to the cut: it is this list, read off the last build that was one piece (the bundler's own
 * module order, per piece, in the order the page loaded the pieces), and the built stylesheet is the
 * same rules in the same order as before.
 *
 * <p><b>Each screen still imports its own stylesheet</b> (ADL A7, „Komponenta traži stilove koje nosi
 * sopstvenim listom”), and `styles/tableScroll.test.ts` still reads those imports; a stylesheet a screen
 * imports and this list already carries is the same module, loaded once.
 *
 * <p><b>A new stylesheet has to be placed here, and where is a decision.</b> `app/stylesheets.test.ts` fails
 * for a stylesheet the code imports and this list does not name, and for one this list names that nothing
 * imports any more. Placed last it can only win the ties it is in, which is what a new screen usually means.
 */
import '../components/Prompt.css'
import '../index.css'
import '../pages/admin/Entity.css'
import '../components/Loader.css'
import '../components/Unreadable.css'
import '../styles/table.css'
import '../pages/Calendar.css'
import '../components/Crop.css'
import '../components/Portrait.css'
import '../pages/Rankings.css'
import '../pages/Competitors.css'
import '../components/DucatArt.css'
import '../components/LoadMore.css'
import '../components/PartsNav.css'
import '../pages/Profile.css'
import '../forms/FormRenderer.css'
import '../forms/FieldHint.css'
import '../forms/DatePicker.css'
import '../forms/PlaceField.css'
import '../forms/Suggesting.css'
import '../forms/TimeField.css'
import '../forms/timeParts.css'
import '../components/ActionButton.css'
import '../pages/member/Member.css'
import '../components/CategoryDonut.css'
import '../components/Segmented.css'
import '../components/LengthFilter.css'
import '../components/Markdown.css'
import '../pages/event/GoingToEvent.css'
import '../pages/event/EventPage.css'
/* After the race and the runnings before this one (26.12.2026): every selector its own, after the measures it reads. */
import '../pages/event/AfterRace.css'
import '../components/Stars.css'
import '../pages/event/EventComments.css'
import '../components/NamePlate.css'
import '../components/Pager.css'
import '../pages/league/League.css'
import '../components/ColumnChart.css'
import '../components/DucatGallery.css'
import '../components/PageSectionBody.css'
import '../pages/Home.css'
import '../pages/Leagues.css'
import '../styles/counter.css'
import '../pages/Rulebook.css'
import '../pages/TopBoards.css'
import '../components/TeamMark.css'
import '../pages/StaticPage.css'
import '../pages/WhenItChanges.css'
/* The golden trail (27.12.2026): before the two sheets that say where it stands, so they win. */
import '../styles/goldenTrail.css'
import '../pages/admin/SectionNav.css'
import '../pages/admin/Activation.css'
import '../pages/admin/Rights.css'
import '../pages/admin/Verification.css'
import '../styles/outsideLink.css'
import '../components/QrCode.css'
import '../app/NoticeBar.css'
import '../app/RaceInMotion.css'
import '../app/Shell.css'
import 'prosemirror-view/style/prosemirror.css'
import '../components/markdownEditor/MarkdownEditor.css'
import '../pages/event/MemberChoice.css'
/* The sponsors' screen (24.11.2026): placed last, so it wins only the ties it is in, and it has none: every
   selector in it is its own (`sponsor-logo__`, `sponsor-row__`). */
import '../pages/admin/Sponsors.css'
/* The note to a member from his profile (28.11.2026): placed last, so it wins only the ties it is in, and it has
   none: every selector in it is its own (`write-to`). */
import '../pages/profile/WriteToMember.css'
/* The queue of results (29.11.2026): placed last, so it wins only the ties it is in. Its rules about a cell name
   three classes, one more than the compact table's (`styles/table.css`), so they win wherever this stands. */
import '../pages/admin/ReviewQueue.css'
/* The entry of results by the league (04.12.2026): placed last, so it wins only the ties it is in. Every selector in it
   is its own (`league-`), and its table wears no `.table`, so nothing of `styles/table.css` argues with it. */
import '../pages/event/EnterResults.css'
import '../components/TwoLines.css'
import '../components/FilterRow.css'
import '../pages/admin/Roster.css'
/* The panel „Filteri” and the row of the choice of the screen „Takmičari”, phase 5a (21.12.2026): beside the sheet of its
   screen; every selector its own (`roster-panel`, `roster-choice`) but the one about a disabled `.roster__action` in its
   foot, which is two classes and wins over the one of `Roster.css`. */
import '../pages/admin/RosterPanel.css'
/* The windows „Preporuke” and „Istorija balansa” of the screen „Takmičari”, phase 5b (21.12.2026): every selector its own. */
import '../pages/admin/RosterBookWindows.css'
import '../pages/admin/RosterShirtParts.css'
/* The window „Beleške” of the same screen (27.12.2026): every selector its own (`roster-notes`). */
import '../pages/admin/RosterNotesWindow.css'
/* The screen „Događaji” of the administration, phase 1 (20.12.2026): every selector its own (`event-table`). */
import '../pages/admin/EventTable.css'
/* The screen „Timovi” of the administration, phase 1 (20.12.2026): every selector its own (`team-table`). */
import '../pages/admin/TeamTable.css'
/* The screen „Lige” of the administration (21.12.2026): every selector its own (`league-table`, `league-window`). */
import '../pages/admin/LeagueTable.css'
/* The window of the group review of „Događaji” (22.12.2026): every selector its own (`group-review`) but the width of the
   sheet it stands in, which it asks of `.prompt__sheet` by what the sheet holds. */
import '../pages/admin/GroupReview.css'
/* The screen „Statične strane” of the administration (23.12.2026): every selector its own (`page-table`, `page-window`,
   `page-editor`, `page-versions`, `page-diff`) but the width of its sheets, asked the same way. */
import '../pages/admin/Pages.css'
/* The screen „Cenovnik” of the administration (23.12.2026): every selector its own (`price-table`, `price-window`). */
import '../pages/admin/Pricing.css'
/* The screen „Posete” of the administration (27.12.2026): every selector its own (`visit-count`, `visits-chart`). */
import '../pages/admin/Visits.css'
/* „Kalendar u telefonu” (26.12.2026): every selector its own (`phone__`). It stands after `Member.css`, whose pair it gives
   two rows. */
import '../pages/member/PhoneCalendar.css'
/* The box „Google kalendar” of the settings (26.12.2026): every selector its own (`google__`). */
import '../pages/member/GoogleCalendar.css'
import '../components/Toast.css'
/* The records, the standing and the bars of a profile (25.12.2026): placed last, so it wins the one tie it is in, the
   space under `.seg` in a title of its cards; every other selector is its own (`progress`, `records`, `places`, `bars`,
   `record-mark`). */
import '../pages/profile/Progress.css'
/* The map of the races of a profile (28.12.2026): every selector its own (`racemap`). */
import '../pages/profile/raceMap/RaceMap.css'
/* The running passport (26.12.2026): every selector its own (`passport`, `passport-open`) but the grid of the head of a profile
   and the sheet of the window, each asked for by what it holds, and the choice and the buttons inside its own window. */
import '../pages/profile/Passport.css'
/* The month of the calendar (27.12.2026): after `Calendar.css`, whose legend and bar it lays out for the month; every other
   selector is its own (`month`, `day`, `tile`, `agenda`, `timetable`). */
import '../pages/calendar/Month.css'
/* The countdown in the head of an event (27.12.2026): every selector its own (`countdown`), after `EventPage.css`, whose figure
   it stands in place of. */
import '../pages/event/Countdown.css'
/* The panel of the administration (27.12.2026): every selector its own (`panel`, `panel-card`, `panel-tally`, `panel-waiting`,
   `panel-season`, `panel-notes`, `health`). */
import '../pages/admin/panel/Panel.css'
import '../pages/admin/panel/PanelCard.css'
import '../pages/admin/panel/WaitingBlock.css'
import '../pages/admin/panel/SeasonBlock.css'
import '../pages/admin/panel/MailBlock.css'
import '../pages/admin/panel/HealthBlock.css'
import '../pages/admin/panel/NotesBlock.css'
/* The course of a race on the page of its event, and the course of one race in the window of its event (27.12.2026):
   placed last, so each wins only the ties it is in; every selector is its own (`route`, `race-course`) but the name under
   `.event-course__what`, which `EventPage.css` stands before. */
import '../pages/event/route/Route.css'
import '../pages/admin/RaceCourse.css'
/* The easier entry of a result (30.12.2026): after `FormRenderer.css`, `DatePicker.css`, `PlaceField.css`, `timeParts.css` and
   `ActionButton.css`, whose fields they set side by side and whose buttons they size; every selector is their own (`form__row--together`,
   `timerow`, `proof`, `race-line`, `time-said`) but the parts of a field and the title of a form inside them. */
import '../forms/togetherRow.css'
import '../forms/TimeRow.css'
import '../forms/ProofFields.css'
import '../pages/event/RaceLine.css'
import '../pages/event/TimeSaid.css'
