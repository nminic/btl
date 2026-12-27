package com.btl.portal.web;

import com.btl.portal.domain.event.EventAddress;
import com.btl.portal.domain.event.WhatAnEventCarries;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.team.JoiningATeam;
import com.btl.portal.domain.team.Membership;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Optional;

/**
 * A MEMBER PUTTING A TEAM FORWARD, WHICH IS THE FIRST WRITE ON THIS PORTAL THAT ENDS IN
 * THE MODERATOR'S QUEUE RATHER THAN IN THE THING IT IS ABOUT.
 *
 * <p>Owner, PDL P13, 11.08.2026: „Upis tima prolazi kroz moderaciju. Unosi ga bilo koji
 * clan koji to zeli, ali taj tim je u tekucoj sezoni vidljiv u tabeli Novih timova ispod
 * obracunske tabele." So this route makes no team. It makes a {@code team_proposal} and
 * the {@code verification} row that carries it to whoever decides, and until that decision
 * nothing about it is visible anywhere - PDL P13: „svaki novi tim se odobrava pre nego sto
 * postane vidljiv."
 *
 * <p><b>AND SINCE 24.09.2026 THIS CLASS ALSO HOLDS THE WAY OUT</b> ({@link #leave}), which
 * is the opposite direction through the same door: the owner put leaving in the same
 * transfer window joining is in, so the two belong beside each other rather than in two
 * files that would each have to hold half of one window. The two are not symmetrical and
 * neither pretends to be - joining ends in a moderator's queue and leaving ends in the
 * table itself, because there is nobody to approve a member walking out.
 *
 * <p><b>AND IT IS WRITTEN BY A MEMBER, WHICH IS WHY IT CARRIES NO {@link RightIsNeeded}.</b>
 * That annotation names a box the superadmin ticks for a moderator, and there is no box
 * anybody could tick that would let a member found a team: founding one is what every
 * member may do (PDL P13, „Tim registruje bilo koji registrovani clan"). The shape is
 * {@link RegistrationApi}'s and {@link MyApplicationsApi}'s - a route the portal's own
 * people use - and not {@link EventWriteApi}'s, which is the administration writing the
 * calendar.
 *
 * <p><b>Both routes are named in {@code RightsAtTheDoorTest.ANSWERS_WITHOUT_A_RIGHT}, and
 * the reason is one correction this class has already paid for.</b> That snapshot is
 * compared exactly, so a name too many fails as loudly as a name too few; and until
 * 19.09.2026 the floor under it dropped a route whose PATH was in
 * {@link ApiSecurity#READ_BY_ANYBODY}, which {@code /api/teams} has been on since before
 * either method existed. Read by the path alone, {@code POST /api/teams} was excused by an
 * address opened for reading and nobody was asked anything. Keyed by the pair, each verb
 * arrives as its own name, and {@code DELETE /api/teams/{id}/membership} arrives that way
 * too - at a path the open list does not carry at all.
 *
 * <p>What the list grants is reading - since 18.09.2026 {@code ApiSecurity} opens those
 * paths for {@code GET}, {@code HEAD} and {@code OPTIONS} by method and for nothing else -
 * so a write arriving here falls through to {@code anyRequest().authenticated()} and
 * somebody who is not signed in is answered 401 by the chain before this class runs. There
 * is no condition in this class about whether anybody is signed in, and there must not be
 * one.
 *
 * <p><b>THREE ANSWERS ARE 404 WITH NO BODY, AND THAT IS A DECISION TAKEN BEFORE THE CODE
 * RATHER THAN A NUMBER PICKED WHILE WRITING IT.</b> An account with no member behind it,
 * a member who is already in a team, and a request on a day no team may be entered are all
 * told the same nothing.
 *
 * <ul>
 * <li><b>The owner's own words for the second of them.</b> PDL P13, 05.09.2026, after a
 * round proposed a screen explaining the refusal: „Ukoliko neko vec ima tim, dugme za
 * dodavanje tima ne treba da se prikazuje! Ako neko proba deeplink za pravljenje tima iako
 * ima tim, treba da se preusmeri na homepage", and the journal draws the conclusion in as
 * many words - „adresa koju clan ne sme da otvori nije strana sa objasnjenjem nego adresa
 * koje za njega nema." The sentence that used to explain it ({@code teams.proposeHasTeam})
 * was deleted by that same decision. A reason code here would be that sentence coming back
 * through the server.
 * <li><b>The portal already treats the first two of the three as one rule.</b>
 * {@code pages/member/ProposeTeam.tsx} sends a member away for a team he has OR a shut
 * window, in one condition, with its own note saying they „are the same rule read twice".
 * A server that told them apart would be a third opinion about one thing.
 * <li><b>And an account with no member is the shape {@link InboxApi} and
 * {@link InboxWriteApi} already answer.</b> V23 lets {@code account.competitor_id} be
 * null for „a moderator who does not race, which is the ordinary case and not a fault",
 * and {@code team_proposal.competitor_id} is NOT NULL because „only a member can propose a
 * team" (V11). There is nobody to file the proposal under.
 * </ul>
 *
 * <p><b>AND THE MAPPING SAYS WHAT IT CONSUMES, WHICH IS THE FOURTH BRANCH OF THE SAME
 * DECISION AND WAS MEASURED RATHER THAN FORESEEN.</b> Without {@code consumes}, a
 * {@code POST} arriving with no {@code Content-Type} reaches the argument resolver and is
 * answered 415 - a number that says „this address is here and wants a different type",
 * while an address mapping nothing goes on saying 404. That is the leak
 * {@link NothingIsHereRatherThanAlmost} was written for, arriving through the one door it
 * says it cannot close: a media type refused while a handler is already running is raised
 * far from {@code handleNoMatch} and is not turned into „no handler". Declared on the
 * mapping, the same request never matches at all, the dispatcher raises it FROM
 * {@code handleNoMatch}, and the portal's existing rule turns it into the 404 every
 * unmapped address answers. {@code RightsOverRealHttpTest} is what found this, off a
 * socket, on the day this route became the first write to share a path with a read.
 *
 * <p><b>The other two writes on open paths do not do this, and the difference is measured
 * rather than asserted.</b> A {@code POST} carrying no {@code Content-Type}, 19.09.2026:
 * {@code /api/teams} answers 404 to a superadmin and 404 to a moderator with no tick, the
 * same as {@code /api/zzzzzz}; {@code /api/events} and {@code /api/races} answer 404 to
 * the moderator - their door refuses him before any argument is resolved - and <b>400</b>
 * to the superadmin, because {@code @RequestBody} finds no body at all. So the sentence
 * „this address takes a POST" is still there to be read on those two, by somebody who
 * already holds the right. It is not fixed here: those are other files, one of them merged
 * the same day, and a route reaching into them would be this increment deciding for them.
 *
 * <p><b>The boundary in the other direction, said out loud because a route that refused
 * everybody would satisfy every sentence above.</b> A signed in member with a competitor
 * record, in no team, on a day a team may be entered, is answered 201 and his proposal is
 * standing in the queue; that is the ordinary use of this route and the case that measures
 * it sits beside the three refusals in the same fixture.
 *
 * <p><b>WHAT IS NOT HERE, EACH NAMED RATHER THAN DISCOVERED.</b>
 *
 * <ul>
 * <li><b>The decision.</b> Approving or refusing a proposal is the moderator's
 * ({@code entity:teams} since V138, PDL P13, 03.08.2026: „superadministrator ili moderator kome je dato
 * pravo nad redom „Novi timovi""), and it is its own increment. Nothing here writes
 * {@code team}, {@code team_membership} or a {@code message}.
 * <li><b>{@code first_season}, AND THE SCHEMA IS WHY RATHER THAN THIS CLASS.</b> The owner
 * decided on 05.09.2026 that „Obracun bodova tima pocinje 1. januara naredne sezone", and
 * V11 turned that into a column ON THE TEAM, so a proposal carries no {@code first_season}.
 * The number is still the approval's to write, <b>but since 22.12.2026 it is worked out of the
 * day the proposal was SENT</b> (PDL P13, (e): „računa se dan kad je predlog poslat, da član ne
 * trpi zbog čekanja”), which reverses V11's „decided by when it is APPROVED and not by when it
 * was asked for" - named here because a merged migration is immutable (ADL A2). What this route
 * owes it is therefore the moment, {@code verification.raised_at}, written off the same clock
 * reading that opened the door; the season itself has one home, the approval.
 * <li><b>A change to a team that already exists.</b> V11 puts it in this same table, told
 * apart by {@code team_id} being filled („Izmena tima ide u isti red za verifikaciju kao i
 * predlog novog tima, uz oznaku sta je sta", owner, 04.09.2026). This route writes new
 * teams only, so {@code team_id} is null on every row it writes, and that is the mark
 * rather than an omission. The edit is sent from a different screen by a different person
 * - the team's own administrator (PDL P13, 04.09.2026) - and is its own increment.
 * <li><b>The mark.</b> {@code team_proposal.logo_id} points at {@code photo}, and what
 * this route has nowhere to send a picture TO is the half that RECEIVES a file: no
 * signature under {@code backend/src/main/java} carries a {@code MultipartFile} or a
 * {@code @RequestPart}, so nothing here is written to be handed one. That is read off the
 * signatures and is not a claim that no file could arrive by any road at all;
 * {@link RegistrationApi} carries that boundary in full, with the three routes that read
 * the raw body named. <b>The rest of this sentence is
 * REVERSED rather than extended, and in the same commit that found it.</b> It used to
 * name a digest, a crop and a name the database issues beside multipart and say that none
 * of the four existed anywhere under {@code backend/src/main}; three of the four have
 * existed since {@link PhotoApi} was written (20.09.2026, ADL A60), which looks a row up
 * by {@code photo.digest} and opens its file under {@code String.valueOf} of that row's
 * key, and since {@link TeamApi} began answering a team's digest beside the three
 * fractions of its crop (21.09.2026). Left standing it would read as an instruction to
 * the next reader to take those back out. What is unchanged is the decision this entry
 * exists for: a proposal of a new team carries no logo (owner, 22.09.2026, „znak tima izlazi
 * sa ekrana dok ruta ne ume da ga primi”, kept on 25.11.2026: „Predlog novog tima i dalje nema
 * polje za logo; osnivač ga postavlja posle odobrenja, kao urednik”). Since that day the logo
 * is sent by the team's editor once the team exists ({@link TeamLogoApi}), which takes a file. The column is nullable, so a proposal without one is a whole
 * row and not a half filled one, and the screen draws initials for a team with no mark
 * ({@link TeamApi}).
 * <li><b>A town out of the world codebook.</b> V11 lets a team's town be either a row of
 * {@code place} or a name typed with its country, and this route collects only the second.
 * Both team forms the portal has send a town by NAME and country code and never by the
 * codebook's mark. {@code predlog-tima.form.json} has offered the codebook's picker since
 * 03.10.2026 (owner: „Na strani Predlog tima, potrebno je da se Drzava automatski
 * popunjava kucanjem u mestu, kao sto radi na drugim mestima"), and the picker writes the
 * town's name and its country, which is what the registration already sends from the same
 * control; {@code admin-tim.form.json} carries {@code city} as text and {@code country} as
 * the two letter code. So this route cannot tell a town that was chosen from the list from
 * one that was typed, and does not need to: {@code place_id} is null on every row this
 * writes, which is a shape the schema's pair of checks calls a town, and PDL, 02.10.2026,
 * says a mark is not sent from the screen („Slanje oznake mesta sa ekrana time nije
 * potrebno i ne radi se"). The day one is, it is this record that gains the field.
 * <li><b>A second proposal from the same member.</b> Nothing here refuses one, because
 * nothing decided that it should be refused: PDL P13 says a member may not FOUND a second
 * team while he is in one, and a proposal is not a team. Two of his waiting at once is a
 * state the queue already knows what to do with - approving the first puts him in a team,
 * and the second is then refused by whoever decides ({@code pages/admin/teamProposal.ts},
 * {@code teamMemberHasTeam}), which is where that rule was written and measured.
 * <li><b>A length for the name and the description.</b> PDL P13 calls the description
 * „ogranicen unos" and the forms cap the three fields at 60, 80 and 600; the schema names
 * no length at all and neither does any other writing route on this server. Left out here
 * rather than invented, so that the day it is enforced it is enforced in one place with a
 * number somebody decided.
 * </ul>
 *
 * <p><b>THE WINDOW AND THE TEAM HE MAY ALREADY BE IN ARE ONE QUESTION AND IT IS ASKED OF
 * {@link JoiningATeam}, WHICH ALREADY ANSWERS IT.</b> That class carries both halves -
 * {@code THE_WINDOW_IS_SHUT} off {@link SeasonClock#aTeamMayBeEntered} and
 * {@code ALREADY_IN_A_TEAM} off the memberships - and it is the portal's home for them.
 *
 * <ul>
 * <li><b>The window is not written again here, and that is the point.</b> The owner,
 * 05.09.2026: „Tim se osniva samo u prelaznom roku, 1. oktobra do 31. decembra... Isti
 * prozor u kom promena tima stupa na snagu 1. januara, pa se sve sto menja sastav desava u
 * jednom roku umesto u dva pravila. Portal taj rok vec ima i vec ga izgovara na strani
 * Clanarine ({@code membership.transferOpen}, {@code membership.transferShut})." Since 22.12.2026
 * a team is founded from 1 January to 31 March too (PDL P13, (a)), and leaving one is still the
 * transfer window alone. A date
 * spelled out in this file would be that one window with a second home, free to drift the
 * day either moves.
 * <li><b>And it is measured in Belgrade, which is neither the server's zone nor the
 * database's.</b> {@link SeasonClock#aTeamMayBeEntered} reads the moment in
 * {@link SeasonClock#ZONE} before it looks at the month, which is ADL A36 O2's sentence
 * that a season is counted in {@code Europe/Belgrade}; read off the machine it would be
 * right in Belgrade and wrong on a server kept in UTC, which is every server this portal
 * runs on. The moment itself comes from the {@link Clock} bean rather than from
 * {@code Instant.now()}, so both edges of the window are one fixture and two assertions
 * ({@code WhatTimeItIs} says why that bean exists).
 * <li><b>„Nema tim" IS READ OFF THE RECORD AND NOT OFF THE SEASON</b>, which is the
 * owner's decision of 05.09.2026 and the one thing here that is easy to get green and
 * wrong. His own case: member {@code 000031} „je upisan u Dunav sa {@code teamSince:
 * 2027}, pa ga portal na dan u 2026. ne broji u timu... a dugme i vrata mu svejedno ne
 * daju da osnuje tim", his reason being that founding one today would leave him in two on
 * 1 January. {@link Membership#standsInTheWayOfJoiningIn} asks exactly that - a membership
 * with no end stands in the way whatever season it began in - so a member whose team
 * starts next year is refused here, and a condition comparing {@code season_from} with the
 * running season would let him through while every case in a fixture where nobody has a
 * team stayed green.
 * <li><b>Where the two readings could still differ, named rather than left to be found -
 * and since {@link #leave} they DIFFER over rows that really exist.</b>
 * {@code standsInTheWayOfJoiningIn} also refuses a membership that has been ENDED for a
 * season at or after the one he would join, which reading {@code team_id} off the open
 * membership alone would not. <b>This paragraph used to say that nothing on this portal
 * could produce such a row, and that stopped being true in this very file:</b> leaving
 * writes {@code season_to}, so a member who left in October has an ended membership
 * covering the season being run and an open one nowhere. Read as „the open one", he would
 * be free to found a second team for the season he is still in a team for; read the way
 * this class reads it, he is refused for that season and allowed for the next - which is
 * the whole of what leaving inside the window buys him, and what
 * {@code team_membership_one_team_at_a_time} would enforce anyway, being an exclusion
 * constraint over the same ranges.
 * </ul>
 *
 * <p><b>THE NAME IS COMPARED AS THE ADDRESS IT MAKES, AND ONLY AGAINST TEAMS THAT REALLY
 * EXIST.</b> PDL P13: „Naziv ne sme biti zauzet nekim vec odobrenim timom", and ADL,
 * 03.08.2026, says how that is measured: „Naziv tima se proverava po adresi koju pravi, ne
 * po slovima... Preslikavanje nije jedan na jedan: „Dunavski trkaci" i „Dunavski Trkaci"
 * su dva naziva i jedna adresa", with Cyrillic and Latin one script for this purpose. So
 * the comparison is against {@code team.slug}, which is what {@code team_slug_unique}
 * really protects, and {@link EventAddress#written} is the rule - the same one the portal
 * runs on its own side and the one {@code EventAddressTest} holds against all 1167 shipped
 * names. A second spelling of it here would be a rule free to disagree with the addresses
 * the portal already answers at.
 *
 * <p><b>Which settles what happens when two members propose one name on one day: both
 * proposals are written and both wait.</b> The boundary is „approved" and the owner put it
 * in the sentence: a proposal standing in the queue is not a team, it has no address, and
 * V11 gives {@code team_proposal} no {@code slug} for exactly that reason. The other side
 * of the boundary is the moment one of them is approved - from then on the address belongs
 * to a team and the next proposal of that name is refused here, and the one still waiting
 * is refused by whoever decides it ({@code pages/admin/teamProposal.ts}, {@code teamTaken}).
 * Both sides have a case. Refusing the second proposal instead would mean the portal
 * holding a name for somebody a moderator may yet turn down, which is not a decision
 * anybody took.
 *
 * <p><b>A NAME THAT MAKES NO ADDRESS IS REFUSED, AND IT IS NOT A CURIOSITY.</b> PDL P13:
 * „naziv mora da sadrzi bar jedno slovo nase abecede ili cirilice ili cifru, jer se od
 * njega pravi adresa strane. Naziv od samih znakova, ili napisan pismom koje portal ne
 * prepisuje, nema stranu, pa se odbija na formi umesto da tiho napravi tim koji se ne moze
 * otvoriti." Empty, the first such team would answer at {@code /tim/} and every one after
 * it would be told its name is taken though the two share nothing.
 *
 * <p><b>THE QUEUE ROW CARRIES THE NAME AND THE NOTE, AND THE NOTE IS NOT THE
 * DESCRIPTION.</b> V9 makes {@code subject} NOT NULL because it „carries the name in
 * every case" and {@code body} NOT NULL and blankable because it is „what was written or
 * proposed". What is written to a MODERATOR is {@code teams.proposeNote}, „Zasto ovaj
 * tim", which the portal draws as the one piece of text on a queue card
 * ({@code teams.proposeBody}); the description belongs to the team and stays on the
 * proposal, for an approval to copy across. A round on 19.09.2026 measured the cost of
 * having those two the wrong way round: a member sending what his own form defines was
 * answered 201 and the moderator was shown a card with nothing on it.
 *
 * <p>The name goes into both tables from one set of arguments inside one transaction, so
 * there is no moment at which the two could be made to disagree - nothing on this portal
 * edits a proposal, and the increment that does will write both. The town does NOT go
 * into {@code body}: it has columns of its own on the proposal, and a sentence built out
 * of it here would be the server writing the portal's Serbian.
 *
 * <p><b>Everything else about that row is the schema's and is not written here.</b>
 * {@code state} is {@code waiting} by V9's default and {@code right_code} is generated from
 * the queue - so a row cannot stand in a tab nobody has the right to moderate. (The one thing
 * that is written, since 22.12.2026, is {@code raised_at}: see {@code first_season} above.) The queue is {@code teams}, which is
 * the only value {@code verification_only_the_teams_queue_carries_a_proposal} lets a row
 * with a proposal carry.
 *
 * <p><b>AND THE ANSWER IS READ BACK OUT OF THE ROW.</b> The name is stripped on the way in
 * ({@code team_proposal_name_not_blank} refuses a blank one), so what was typed and what
 * was stored are two values on purpose; handed back off the request, this answer would
 * agree with the table on every request that worked and would be a claim about nothing.
 * That is {@link RegistrationApi}'s own reason for reading the address back off the
 * account it has just written, and {@link ModeratorWriteApi}'s for answering with the ticks
 * the table holds.
 */
@RestController
class TeamWriteApi {

	/** A required field nobody filled in, and a town that is not one. */
	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	/** A country code {@code /api/countries} does not serve. */
	static final String THE_COUNTRY_IS_NOT_KNOWN = "theCountryIsNotKnown";

	/** A name no page could be opened at, which is PDL P13's one rule about free text. */
	static final String THE_NAME_MAKES_NO_ADDRESS = "theNameMakesNoAddress";

	/** A link that is not one, which is {@code team_proposal_link_shape}. */
	static final String THE_LINK_IS_NOT_SHAPED = "theLinkIsNotShaped";

	/**
	 * A team already answers at the address this name makes.
	 *
	 * <p>Spelt the same as {@link EventWriteApi}'s and {@link RegistrationApi}'s, because
	 * it is the same sentence about a different thing: what was asked for is taken.
	 */
	static final String THE_ADDRESS_IS_TAKEN = "theAddressIsTaken";

	/**
	 * A MEMBER ASKING TO LEAVE HIS TEAM ON A DAY THE WINDOW IS SHUT.
	 *
	 * <p>Spelt the same as {@link JoiningATeam.Answer#THE_WINDOW_IS_SHUT}, because it is
	 * the same window read for the other direction - owner, 24.09.2026: „Iz tima se izlazi u
	 * istom prozoru u kom se i ulazi (1.10-31.12)."
	 *
	 * <p><b>IT CARRIES A REASON WHILE {@link #propose} ANSWERS THE SAME WINDOW WITH AN EMPTY
	 * 404, AND THE DIFFERENCE IS WHAT THE ANSWER WOULD GIVE AWAY.</b> There the window is
	 * one of two refusals told apart and a member is not to learn which of them stopped
	 * him. Here there is nothing to hide: the only caller who reaches this line is somebody
	 * the portal has already agreed is in this team, asking about his own membership, and
	 * the one fact the answer carries - that the transfer window is shut today - is one the
	 * portal says out loud on the membership page to anybody who opens it
	 * ({@code membership.transferShut}). Refusing him without a word would leave a member
	 * pressing a button nothing explains, which is the line {@link PairWriteApi} draws
	 * between its own 404s and its 409s.
	 */
	static final String THE_WINDOW_IS_SHUT = "theWindowIsShut";

	/**
	 * THE MEMBER HAS NOT PAID THE SEASON THE TEAM WOULD TAKE HIM IN FOR, AND {@link #propose} SAYS SO.
	 *
	 * <p>PDL, ODLUKA 30.10.2026, „U prelaznom roku svaki ulaz u tim traži plaćenu narednu sezonu":
	 * „Prijava u tim, prihvatanje poziva i predlog novog tima traže članstvo za sezonu za koju se
	 * plaća". A proposal is such an entry because the founder is written into his team the day it
	 * is approved (PDL 05.09.2026, „Odobrenje novog tima upisuje osnivača u taj tim"); the
	 * decision rejected a proposal that stays free while the application and the invitation ask.
	 * It carries a reason where the window and a team he is already in answer an empty 404 on the
	 * same route, for the reason {@link TeamJoiningWriteApi#THE_SEASON_IS_NOT_PAID} gives: the
	 * only fact it gives away is the caller's own fee. Spelt exactly as that constant, because it
	 * is one fact read by two files.
	 */
	static final String THE_SEASON_IS_NOT_PAID = "theSeasonIsNotPaid";

	/*
	 * THE REASON A MEMBERSHIP CARRIES WHEN IT ENDS IS NOT DECLARED HERE. It is
	 * `Membership.LEFT_ON_HIS_OWN`, and the note on it says why the vocabulary of that
	 * column belongs to the record rather than to one of the routes that write it - and
	 * what it cost to find out, which was a frontend gate reading every constant in this
	 * class as a refusal the screen owes a sentence for.
	 */

	/**
	 * A DESCRIPTION LONGER THAN {@link #THE_LONGEST_DESCRIPTION}, answered with the word
	 * {@link MeWriteApi#THE_TEXT_IS_TOO_LONG} gives a biography that is too long, because it is the
	 * same rule about the same kind of text (PDL P13, „[ODLUKE 23.11.2026 ...]", point 1: „Opis tima
	 * je najviše 360 znakova, kao biografija člana").
	 */
	static final String THE_TEXT_IS_TOO_LONG = "theTextIsTooLong";

	/**
	 * HOW LONG A TEAM'S DESCRIPTION MAY BE, counted on the text as it would be stored (stripped),
	 * which is {@link MeWriteApi#AS_LONG_AS_THE_FORM_ALLOWS}'s own way of counting a biography. PDL
	 * P13, „[ODLUKE 23.11.2026 ...]", point 1. The three forms that ask for one carry the same number
	 * as their {@code maxLength}, and {@code TeamWriteApiTest} holds them to it.
	 *
	 * <p>~~{@code ASKED_FOR_BEFORE_THE_FORM_ASKS}~~ stood here until 23.11.2026, naming {@code bio}
	 * and {@code link} as what this route took before the member's form asked for them. The form
	 * asks for both since that day (same entry, point 2), so the list had nothing left to excuse.
	 */
	static final int THE_LONGEST_DESCRIPTION = 360;

	private final JdbcClient db;

	private final MemberOfAccount memberOfAccount;

	/** Who is asking, and whether his fee stands: what {@link #propose} opens with. */
	private final ActiveMemberOrAdministration readers;

	/** Whether he holds the season the team would take him in for: what {@link #propose} asks after the window. */
	private final AMembershipOfTheSeasonHeWouldJoin holdsTheSeason;

	private final Clock clock;

	/**
	 * Written by hand rather than left on the method, the same choice {@link EventWriteApi}
	 * and {@link ModeratorWriteApi} made and for the same reason: a proposal and the queue
	 * row that carries it are one thing. A proposal with no queue row is one nobody can
	 * decide and one {@link MyApplicationsApi} drops on purpose, so the member would be
	 * waiting on something that reaches nobody and shows nowhere.
	 *
	 * <p><b>And that is a claim with a case behind it since 19.09.2026, which it was not
	 * when it was first written.</b> Taking this out left {@code TeamWriteApiTest} green at
	 * 37 cases, because a test-managed transaction swallows the question:
	 * {@code TransactionTemplate} joins whatever is already open, so a route with no
	 * transaction of its own is still inside the test's.
	 * {@code TeamProposalAndItsQueueRowAreOneThingTest} is therefore NOT
	 * {@code @Transactional}, and it makes the second write fail with a trigger over
	 * {@code verification} alone, so the first statement succeeds and the second does not.
	 */
	private final TransactionTemplate inOneTransaction;

	/**
	 * The owner's decision of 25.09.2026 that a team goes with its last member, asked of the
	 * one place that holds it rather than written out here. {@link CompetitorWriteApi} is the
	 * other road onto the same act and asks the same object.
	 */
	private final ATeamGoesWithItsLastMember emptyTeams;

	/**
	 * WHETHER WHOEVER IS ASKING HOLDS {@link TeamApi#OVER_THE_TEAMS}, WHICH ONLY
	 * {@link #remove} ASKS AND WHICH NO ANNOTATION ON THAT ROUTE COULD ASK FOR IT.
	 *
	 * <p>PDL P13b, 25.09.2026: the administration presses the same button as the team's own
	 * administrator. {@link RightIsNeeded} on the route would shut it to exactly the person
	 * it is chiefly for, so the right is one of two ways in and is asked INSIDE, which is
	 * the shape {@link TeamApi} already uses on a route open to everybody.
	 */
	private final WhatHeMayDo mayHe;

	TeamWriteApi(JdbcClient db, MemberOfAccount memberOfAccount,
			ActiveMemberOrAdministration readers, AMembershipOfTheSeasonHeWouldJoin holdsTheSeason,
			Clock clock, TransactionTemplate inOneTransaction,
			ATeamGoesWithItsLastMember emptyTeams, WhatHeMayDo mayHe) {

		this.db = db;
		this.memberOfAccount = memberOfAccount;
		this.readers = readers;
		this.holdsTheSeason = holdsTheSeason;
		this.clock = clock;
		this.inOneTransaction = inOneTransaction;
		this.emptyTeams = emptyTeams;
		this.mayHe = mayHe;
	}

	/**
	 * WHAT ARRIVES, AND EVERY FIELD OF IT NAMES ITS OWN SOURCE, because two different
	 * sources disagree about what a proposal carries and a round measured what pretending
	 * otherwise costs.
	 *
	 * <p><b>All five are {@code predlog-tima.form.json}'s own values</b> - the fields
	 * {@code name}, {@code city}, {@code bio} and {@code link}, and the {@code country} the town
	 * writes beside itself: {@code city} is a {@code place} field since 03.10.2026, and a place
	 * writes two values, its own and {@code country}, so the file has no field of that name any
	 * more. {@code TeamWriteApiTest} holds the two to each other in both directions and counts the
	 * country a place writes as one of the form's.
	 *
	 * <p><b>The description and the link are the form's since 23.11.2026</b>, and PDL's since
	 * 11.08.2026: „Korisnik popunjava naziv tima, opis (ograniceni unos) i neobavezni link". PDL
	 * P13, „[ODLUKE 23.11.2026 ...]", point 2: „Polje „Zašto ovaj tim” se zamenjuje opisom:
	 * predlog ima naziv, mesto, opis i link". ~~{@code note}~~, „Zasto ovaj tim", the sentence
	 * written to whoever decides, went from the form and from this record that day. V11 gives
	 * {@code team_proposal} a column for each of the two „so an approval can copy them across
	 * without deciding anything on the way".
	 *
	 * <p>There is no {@code teamId}, no {@code firstSeason} and no {@code logo}, each for
	 * its own reason given above; and no {@code placeId}, because the town arrives by name
	 * and country whether it was typed or chosen from the codebook's list (the entry above on
	 * a town out of the world codebook).
	 *
	 * @param bio     what the team would say about itself, which may be empty - the same
	 *                shape {@code competitor.bio} and {@code btl_event.description} have - and
	 *                no longer than {@link #THE_LONGEST_DESCRIPTION}
	 * @param link    the team's own page, optional and empty where there is none
	 * @param city    the town's name, as typed or as the row chosen from the codebook's list
	 *                gives it (this route cannot tell which, and does not need to), which
	 *                then names its country
	 * @param country the code of that country, {@code RS}, never its key - the same
	 *                spelling {@link TeamApi} answers with
	 */
	record Proposed(String name, String bio, String link, String city, String country) {
	}

	/** Why a team could not be put forward. */
	record Refused(String reason) {
	}

	/**
	 * @param id   the proposal now standing in the queue, which the caller cannot know
	 *             until it comes back
	 * @param name the name AS IT WAS WRITTEN DOWN, read back off the row: it is stripped on
	 *             the way in, so this is not always what was sent
	 */
	record Made(long id, String name) {
	}

	@PostMapping(path = "/api/teams", consumes = MediaType.APPLICATION_JSON_VALUE)
	ResponseEntity<?> propose(@AuthenticationPrincipal WhoIsAsking.Member asking,
			WhatWasSent<Proposed> sent) throws IOException {

		/* The clock is read once, for the door and for every question about the season below. */
		ZonedDateTime now = ZonedDateTime.now(clock);
		Long me = readers.activeMember(asking, now).orElse(null);

		/* AN ACCOUNT THAT NAMES NO MEMBER, which V23 says is the ordinary case for a
		   moderator who does not race, OR A MEMBER WHOSE FEE DOES NOT STAND: teams are on the
		   list PDL P8 gives of what a member who has not paid may not do (10.10.2026, „timove").
		   There is nobody to file a proposal under, and the answer is the one InboxApi and
		   InboxWriteApi already give an account naming no member - and his body is not read: it
		   is read below, after this question, and not bound as an argument (register 166). */
		if (me == null) {
			return awayAtAnOpenAddress();
		}

		Proposed typed = sent.read();

		/* A BODY THAT CANNOT BE READ IS THE FORM NOT BEING FILLED IN, and it is answered HERE and
		   not among the form questions further down. It was bound before anything else while it
		   was an argument, so a member the window shuts or a member already in a team was told
		   400 for it and goes on being told so: only the account that names no member changes. */
		if (typed == null) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		/* AND THE TWO QUESTIONS JoiningATeam ALREADY ANSWERS, asked before anything about
		   the form: a member the portal would have sent away from this screen learns
		   nothing more by filling it in correctly. Which of the two refused him is not told
		   apart, for the reason written at the top of this class. */
		if (JoiningATeam.mayJoin(membershipsOf(me), now) != JoiningATeam.Answer.YES) {
			return awayAtAnOpenAddress();
		}

		/* AND THE SEASON HE WOULD JOIN FOR HAS TO BE HELD (PDL 30.10.2026, on
		   `THE_SEASON_IS_NOT_PAID`). After the window and the team he may already have, which is
		   the order the screen draws them in, and before anything about the form: a member the
		   portal has a sentence for learns nothing more by filling it in correctly. */
		if (!holdsTheSeason.holds(me, now)) {
			return no(HttpStatus.CONFLICT, THE_SEASON_IS_NOT_PAID);
		}

		if (isNothing(typed.name())) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		/* THE ADDRESS THE NAME MAKES, worked out once and used twice: to refuse a name that
		   makes none, and to ask whether a team already answers at it. */
		String address = EventAddress.written(typed.name());

		if (address.isEmpty()) {
			return no(HttpStatus.BAD_REQUEST, THE_NAME_MAKES_NO_ADDRESS);
		}

		if (isNothing(typed.city()) || isNothing(typed.country())) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		/* ANSWERED AS A SENTENCE AND NOT AS A CONSTRAINT VIOLATION. Left to the database,
		   a link that is not one and a country nothing maps both arrive as a 500 after the
		   form has been filled in, which is the fault `WhatAnEventCarries` exists to turn
		   into an answer one table along. */
		if (!WhatAnEventCarries.linkIsShaped(orEmpty(typed.link()))) {
			return no(HttpStatus.BAD_REQUEST, THE_LINK_IS_NOT_SHAPED);
		}

		if (orEmpty(typed.bio()).length() > THE_LONGEST_DESCRIPTION) {
			return no(HttpStatus.BAD_REQUEST, THE_TEXT_IS_TOO_LONG);
		}

		return inOneTransaction.execute(committing -> write(me, null, typed, address, now));
	}

	/**
	 * THE TEAM'S OWN ADMINISTRATOR ASKING FOR A CHANGE TO IT, WHICH GOES TO THE QUEUE AND NOT INTO
	 * THE TEAM.
	 *
	 * <p>PDL P13 (04.09.2026), owner: „Izmeni tim ulazi u podatke tima koji se menjaju i ponovo
	 * prolaze verifikaciju, dok na strani timova ostaju postojeći podaci dok se novi ne verifikuju",
	 * and „[ODLUKA 09.10.2026 ...]": „predlozi članova i izmene koje traži administrator tima i dalje
	 * idu u red". Since 23.11.2026 the change carries the description and the link too (PDL P13,
	 * „[ODLUKE 23.11.2026 ...]", point 3: „u izmeni tima (administrator tima; ide na odobravanje, a
	 * dok čeka vidi se stari opis)"). Until this route the screen that asks for it
	 * ({@code member/EditTeam.tsx}) filed the change in the browser's session, and no moderator ever
	 * saw it.
	 *
	 * <p><b>A change is a proposal with the team named</b>, which is V11's own way of telling the two
	 * apart ({@code team_proposal.team_id}), and the queue already draws it as one
	 * ({@link VerificationApi}, {@code teamEdit}); approved, it writes into that team
	 * ({@link VerificationWriteApi}). Nothing about the team moves until then, so the old description
	 * is what every page shows while it waits.
	 *
	 * <p><b>WHO MAY: whoever administers this team and whose fee stands</b>, the same reading
	 * {@link #remove} makes of the team's own administrator ({@link TeamApi#WHO_ADMINISTERS_IT}).
	 * Everybody else is answered 404, the team itself included where it is not there (ADL A8). The
	 * administration changes a team directly ({@link TeamAdministrationWriteApi#change}) and has no
	 * business sending itself a change to approve, so the right over the teams opens nothing here.
	 *
	 * <p><b>No window</b>: a team's name, its town and its words are not who is in it (PDL, „drži sve
	 * što menja sastav tima"), which {@link TeamAdministrationWriteApi} derives for its own change.
	 *
	 * <p><b>A SECOND CHANGE SENT WHILE THE FIRST WAITS REPLACES IT</b>, and the queue keeps one card of a
	 * team's change (PDL P13, [ODLUKA 23.11.2026], owner, choosing between the answers he was offered,
	 * my recommendation: „nova zamenjuje staru"). It stood beside it as a second card until that day,
	 * on my reasoning and not on a decision. The shape is {@link MePhotoApi}'s, which is the precedent
	 * the owner's sentence names: the card that waits is REPOINTED at the new words and not deleted and
	 * opened again, so it keeps its key and its place in the queue and a moderator who holds it goes on
	 * holding it (see {@link #write}).
	 */
	@PostMapping(path = "/api/teams/{id}/changes", consumes = MediaType.APPLICATION_JSON_VALUE)
	ResponseEntity<?> askForAChange(@AuthenticationPrincipal WhoIsAsking.Member asking,
			@PathVariable AKey id, WhatWasSent<Proposed> sent) throws IOException {
		ZonedDateTime now = ZonedDateTime.now(clock);
		Long me = readers.activeMember(asking, now).orElse(null);

		/* AN ACCOUNT THAT NAMES NO MEMBER IS TOLD NOTHING IS HERE BEFORE ANY BYTE OF THE BODY IS READ, and
		   by the answer of a key that maps nothing (`nothingIsHere`, not `awayAtAnOpenAddress`: this address
		   carries a key and no list opens it). A MEMBER'S body is read next, so a body that cannot be read
		   is his 400 and one over the line is his 413 whether or not he administers this team, the order
		   `TeamJoiningWriteApi.invite` keeps and the floors over real HTTP hold; whether he administers it
		   is asked in the write, with the rows, and is the same 404. */
		if (me == null) {
			throw nothingIsHere();
		}

		Proposed typed = sent.read();

		if (typed == null || isNothing(typed.name()) || isNothing(typed.city())
				|| isNothing(typed.country())) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		/* WHETHER HE ADMINISTERS THE TEAM IS ASKED BEFORE WHAT HE WROTE IS JUDGED, so a team that is not
		   there, or is not his, is the same 404 whatever the words are: a form that is judged first would
		   tell a member who may not touch the team what is wrong with a thing he cannot send
		   (`AWordInAKeyOverRealHttpTest`). That the form is filled in at all was asked above, with the
		   body that can be read; what is said in it (an address, a link, a length) is asked here. */
		return inOneTransaction.execute(committing -> {
			if (!heAdministersIt(me, id.value(), now)) {
				throw nothingIsHere();
			}

			String address = EventAddress.written(typed.name());

			if (address.isEmpty()) {
				return no(HttpStatus.BAD_REQUEST, THE_NAME_MAKES_NO_ADDRESS);
			}

			if (!WhatAnEventCarries.linkIsShaped(orEmpty(typed.link()))) {
				return no(HttpStatus.BAD_REQUEST, THE_LINK_IS_NOT_SHAPED);
			}

			if (orEmpty(typed.bio()).length() > THE_LONGEST_DESCRIPTION) {
				return no(HttpStatus.BAD_REQUEST, THE_TEXT_IS_TOO_LONG);
			}

			return write(me, id.value(), typed, address, now);
		});
	}

	/**
	 * A MEMBER LEAVING HIS TEAM, WHICH IS THE FIRST THING ON THIS SERVER THAT EVER ENDS A
	 * MEMBERSHIP.
	 *
	 * <p>Owner, 24.09.2026, choosing between three answers he was offered: „Iz tima se
	 * izlazi u ISTOM PROZORU u kom se i ulazi (1.10-31.12)", with the reason he was given
	 * and accepted - „tim nosi bodove kroz sezonu, pa bi izlazak usred nje znacio da tabela u
	 * januaru i tabela u junu govore razlicito o istoj sezoni." So the window decides WHEN he
	 * may ask, and PDL P13 („Promena se sme zatraziti bilo kad tokom godine, ali stupa na
	 * snagu tek 1. januara naredne sezone") decides WHEN it bites: he stays in the team for
	 * the season being run and is out of it from the next.
	 *
	 * <p><b>THE ADDRESS IS {@code /api/teams/{id}/membership} AND NOT
	 * {@code /api/teams/{id}}, WHICH IS A DECISION AND NOT A SPELLING.</b> A member leaving
	 * is not a team being deleted, and deleting a team is its own act with its own owner and
	 * its own dialogue - PDL „Inkrement 133", 04.09.2026: „Obrisi tim pokrece Da li ste
	 * sigurni? dijalog i onda se tim brise kao i bodovi iz tabele za tu sezonu", drawn only
	 * for the administrator of that team. Written at the bare address this route would have
	 * taken the one spelling that act will want, and the two would then have had to be told
	 * apart by who is asking. The sub-path is {@code /api/verification/{id}/hold}'s shape:
	 * the thing being removed is named, and who is removing it comes off the session.
	 *
	 * <p><b>AND IT TAKES {@code team.id}, WHICH IS THE KEY {@code GET /api/teams} ANSWERS
	 * WITH.</b> No second meaning arrives at this path: {@code POST /api/teams} is the bare
	 * address, so there is no verb here carrying a proposal's key the way
	 * {@code PUT /api/pairs/{id}} carries an invitation's (ADL A55).
	 *
	 * <p><b>WHAT IS WRITTEN IS ONE OF TWO THINGS, AND THE MEMBERSHIP'S OWN SEASONS DECIDE
	 * WHICH.</b> This is the half that is easy to get green and wrong, because inside the
	 * window BOTH states are ordinary:
	 *
	 * <ul>
	 * <li><b>A membership that has BEGUN is ended</b> with {@code season_to} set to the
	 * season being run: V11 calls that column „the last season he is in it", so the row goes
	 * on saying he was in the team for the whole of this season and says he is out of it
	 * from the next. That is the owner's sentence in one column.
	 * <li><b>A membership that has NOT begun is removed.</b> It is the ordinary case rather
	 * than an edge: joining writes {@code season_from = }{@link
	 * SeasonClock#seasonBeingPaidFor}, which inside the window is NEXT year, so a member who
	 * joined in October and changes his mind in November has a membership that begins in a
	 * season nobody has run. Ended instead, the smallest {@code season_to} the schema would
	 * take is {@code season_from} itself ({@code team_membership_did_not_leave_before_
	 * joining}), and that row would say he WAS in the team for a season he never saw. There
	 * is no history in it to protect: the team collected nothing from him and no table ever
	 * counted him.
	 * </ul>
	 *
	 * <p><b>The second branch is my reasoning over the schema and not a sentence of the
	 * owner's</b>, marked as such because a constraint reasoned out and written in the same
	 * tone as one copied from the journal later reads as his. What IS his is that undoing a
	 * move inside the window costs nothing (05.09.2026: „svako brisanje tima do kraja godine
	 * je OK i besplatno"), and this is that sentence about the other side of the same window.
	 *
	 * <p><b>AND THE SEAT EMPTIES WHEN IT IS THE ADMINISTRATOR WHO LEAVES.</b> PDL P13,
	 * 11.08.2026: „Kad je administrator tima obrisan na zahtev ili diskvalifikovan, biva isto
	 * sto i kad ode sam", and PDL „Inkrement 133", 04.09.2026: „Administrator tima je onaj ko
	 * je tim osnovao, a kad se mesto isprazni preuzima ga clan koji je najduze u timu."
	 * {@code team.admin_id} is V11's record of who was NAMED - „It EMPTIES rather than
	 * blocking anything" - so leaving nulls it, and who takes it is left to the query that
	 * already answers that ({@link TeamApi}'s {@code standing}, ordered by
	 * {@code season_from} then {@code member_number}).
	 *
	 * <p><b>Both halves are needed and neither alone is enough, which is measured rather
	 * than argued.</b> Without the null, {@code organizer_member_number} goes on naming a
	 * member who has left, because that field is read off {@code t.admin_id} through a join
	 * that {@code standing} does not filter. Without the end of the membership, the same man
	 * stays in {@code standing} and goes on administering the team he has left. They are two
	 * columns and one fact, and a case holds each of them.
	 *
	 * <p><b>AND A TEAM LEFT WITH NOBODY GOES, WHICH THIS PARAGRAPH REFUSED TO DECIDE UNTIL
	 * THE OWNER DECIDED IT.</b> What stood here was a boundary: a probe inside
	 * {@code aMembershipThatHasNotBegunIsRemovedRatherThanEnded} had read the database after
	 * a removal - „0 memberships and 1 team rows" - and this route took neither of the two
	 * defensible answers, leaving the empty team standing for the owner. He answered on
	 * 25.09.2026 (PDL P13a), in his own words: „I tim (ako nema više ni jednog člana) i par
	 * (ako nema bar jednog člana) nestaju sa spiska", and chose, out of three offered, that
	 * the team goes OF ITS OWN ACCORD rather than waiting for an administrator or for the job
	 * of 1 January.
	 *
	 * <p><b>It is asked of {@link ATeamGoesWithItsLastMember} and asked after BOTH branches,
	 * which is why there is no third branch here.</b> „Empty" is no row at all, and only the
	 * removal branch can produce that: a membership ENDED here still has its row, carrying
	 * the season being run, so that team still has him through 31 December and the question
	 * answers itself. Written as an {@code if} on the branch, the same sentence would be a
	 * rule about which branch rather than about the team, and the day a third road empties a
	 * team it would not be asked at all.
	 *
	 * <p><b>What the wait costs is named in {@link ATeamGoesWithItsLastMember} rather than
	 * here</b>, because it is a fact about the rule and not about this route: between October
	 * and the turn of the year a team whose only member has ended his membership stands with
	 * nobody visible in it, and what closes that gap is the job of 1 January at 16:00 CET
	 * that PDL P13, 19.09.2026 already decided and nothing has written yet.
	 *
	 * <p><b>NOBODY IS TOLD, AND THAT IS THE ABSENCE OF A SENTENCE RATHER THAN A CHOICE.</b>
	 * PDL says in as many words who is written to when a racing pair ends („svaki ostavljeni
	 * partner dobija poruku imenom, u svoje sanduce") and says nothing at all about a team a
	 * member walks out of. A message invented here would be the server writing the portal's
	 * Serbian for a decision nobody took.
	 */
	@DeleteMapping("/api/teams/{id}/membership")
	ResponseEntity<?> leave(@AuthenticationPrincipal WhoIsAsking.Member asking,
			@PathVariable AKey id) {

		Long me = memberOfAccount.competitorId(asking.account());

		/* AN ACCOUNT THAT NAMES NO MEMBER, the same first question `propose` asks: there is
		   nobody here whose membership this could be. */
		if (me == null) {
			throw nothingIsHere();
		}

		return inOneTransaction.execute(committing -> leaving(me, id.value()));
	}

	/**
	 * THE LEAVING, IN ONE TRANSACTION, because the membership and the seat are two columns
	 * saying one thing.
	 *
	 * <p>Stopped between the two, a member would be out of the team and still named as the
	 * one who administers it, which is the state {@link TeamApi} has no way to draw.
	 *
	 * <p><b>The order of the two refusals is not interchangeable.</b> A team he is not in is
	 * answered before the window is looked at, because a caller this address is not for must
	 * be told the same thing on every day of the year: told „the window is shut" in June, an
	 * address he has no business at would have answered a question about somebody else's
	 * team.
	 */
	private ResponseEntity<?> leaving(long me, long team) {
		ZonedDateTime now = ZonedDateTime.now(clock);
		Optional<Membership> his = membershipHeCouldLeave(me, team, now);

		if (his.isEmpty()) {
			throw nothingIsHere();
		}

		/* THE WINDOW, ASKED OF THE ONE PLACE THAT HAS IT. `SeasonClock.transferWindowOpen`
		   is where 21 November lives; a month written out here would be that window with a
		   second home. */
		if (!SeasonClock.transferWindowOpen(now)) {
			return no(HttpStatus.CONFLICT, THE_WINDOW_IS_SHUT);
		}

		takeOut(db, emptyTeams, me, team, his.get(), Membership.LEFT_ON_HIS_OWN, now);

		return ResponseEntity.noContent().build();
	}

	/**
	 * THE MEMBERSHIP ENDED OR REMOVED, THE SEAT EMPTIED AND THE TEAM GONE IF NOBODY IS LEFT: what a member
	 * leaving writes, once, for both doors out of a team.
	 *
	 * <p>Lifted out of {@link #leaving} on 23.11.2026, word for word, because PDL P13, „Administracija
	 * dodaje i izbacuje članove tima direktno”, gives the administration a second door out („Važe ista
	 * pravila kao inače”), and {@link TeamAdministrationWriteApi#remove} writes through this method and
	 * not a copy of it. What differs between the two doors is asked BEFORE this is called - who may, the
	 * window, which membership - and the reason the row carries, which is the caller's.
	 *
	 * @param his the open membership being left, read by the caller
	 * @param why what {@code left_reason} says, one of {@link Membership}'s words
	 */
	static void takeOut(JdbcClient db, ATeamGoesWithItsLastMember emptyTeams, long member, long team,
			Membership his, String why, ZonedDateTime now) {
		int running = SeasonClock.seasonBeingRun(now);

		if (his.covers(running)) {
			/* ENDED, and the season and the reason are taken off `Membership.ended` rather
			   than written straight into the statement. That is where the two halves of
			   leaving are already said to belong together, and its constructor is the guard
			   that refuses an end before a beginning - the same sentence
			   `team_membership_did_not_leave_before_joining` holds one table along. Reached
			   only through `covers`, it can never be asked for an end it would refuse, and
			   that is the point of asking it here rather than trusting the branch. */
			Membership left = his.ended(running, why);

			/* KEYED ON THE OPEN MEMBERSHIP AND NOT ON A ROW KEY, which the schema makes
			   exact: `team_membership_one_team_at_a_time` is an exclusion constraint over
			   every season, so one member has at most one membership with no end, whatever
			   team it is in. */
			db.sql("update team_membership set season_to = ?, left_reason = ?"
							+ " where competitor_id = ? and team_id = ? and season_to is null")
					.params(left.seasonTo(), left.leftReason(), member, team)
					.update();
		} else {
			/* THE QUEUE ROW OF THE TEAM'S WAITING LOGO FIRST, before anything of `team` is written: the seat below is
			   a write of the team's row, and the delete at the end of this method takes the queue row after it, which
			   is the other half of a cycle with a send of the logo (PENDING, review of PR 844, 28.11.2026). Taken
			   only where nobody but this member is in the team, and only on this branch, where his row GOES: the
			   branch above leaves his ended row standing and the team with it, so the delete cannot follow and
			   there is no cycle to avoid (review of PR 846, 28.11.2026). */
			emptyTeams.holdTheQueueOfTheTeamsOnlyHeIsIn(member, List.of(team));

			db.sql("delete from team_membership"
							+ " where competitor_id = ? and team_id = ? and season_to is null")
					.params(member, team)
					.update();
		}

		/* AND THE SEAT, IF IT WAS HIS. `and admin_id = ?` is the whole of the condition: a
		   member who is not named in it changes nothing, so there is no branch here to get
		   wrong and no second reading of who sits there. */
		db.sql("update team set admin_id = null where id = ? and admin_id = ?")
				.params(team, member)
				.update();

		/* AND THE TEAM ITSELF, IF HE WAS THE LAST OF IT. Asked of the object that holds the
		   owner's rule and asked LAST: the two statements above are about the row he leaves
		   behind, and this is about whether anything is left at all. Above the seat, it
		   would be asking whether the team is empty while a column of it is still being
		   written. */
		emptyTeams.goIfEmpty(List.of(team));
	}

	/**
	 * „OBRISI": THE TEAM ITSELF GOES, AND THE SAME BUTTON IS THE ADMINISTRATION'S.
	 *
	 * <p>Owner, 04.09.2026 (`PDL.md`, "traži potvrdu"): „„Obrisi" trazi potvrdu
	 * („Da li ste sigurni?")
	 * pa brise tim i bodove tog tima iz tabele za tu sezonu", and „Na strani tima,
	 * administrator tog tima ima „Izmeni" i „Obrisi". Nijedan drugi clan ih ne vidi."
	 * <b>PDL P13b, 25.09.2026</b> adds the other caller in as many words: „Superadmin i
	 * moderator sa pravom nad timovima imaju isto dugme i iste posledice kao administrator
	 * tog tima", and names what it refused - „da administracija tim samo uredjuje. Tada tim
	 * ciji je administrator otisao, a u kom nema nikoga, ne bi mogao niko da obrise."
	 *
	 * <p><b>ONE ADDRESS AND NOT TWO, WHICH IS THE DECISION AND NOT A CONVENIENCE.</b> „Ista
	 * radnja" is the decision's own word. Two addresses would be two routes free to answer
	 * differently the day one is edited, and the one that drifted would be the
	 * administration's - the road nobody walks until a team is already stuck.
	 *
	 * <p><b>WHICH IS WHY IT CARRIES NO {@link RightIsNeeded}, AND THAT IS A REFUSAL RATHER
	 * THAN AN OMISSION.</b> That annotation is read at the door, before the handler, and
	 * {@code entity:teams} is a box the superadmin ticks for a moderator - so written on this
	 * route it would shut the team's own administrator out of his own team. The right is
	 * therefore ONE OF TWO WAYS IN and is asked inside, the shape {@link TeamApi} already
	 * uses. {@code RightsAtTheDoorTest} names this route in {@code ANSWERS_WITHOUT_A_RIGHT}
	 * with that reason beside it, so the floor asks for a decision once rather than passing
	 * quietly.
	 *
	 * <p><b>THE TWO WAYS IN ARE ASKED AS TWO DIFFERENT QUESTIONS ABOUT TWO DIFFERENT
	 * THINGS.</b> The administration's is about the CALLER and is answered off the session;
	 * the administrator's is about the TEAM, and is the derived rule
	 * {@link TeamApi#WHO_ADMINISTERS_IT} holds - the founder while he is still standing in
	 * it, otherwise whoever has been in it longest, the tie broken by the smaller member
	 * number. It is asked of that constant and never written out here, because the portal
	 * already answers it to the team's own page as {@code administeredByMe} and the two
	 * answering differently is the fault the journal names „dva doma jedne cinjenice".
	 *
	 * <p><b>404 AND NEVER A SENTENCE, for the four callers it covers at once</b> (ADL A8,
	 * 13.09.2026): a team that is not there, a team he is in but does not administer, a team
	 * he has nothing to do with, and an account naming no member at all. Told apart, the
	 * numbers would say which teams exist and who runs them to anybody walking the keys.
	 * Somebody not signed in is answered 401 by {@code ApiSecurity}, whose
	 * {@code anyRequest().authenticated()} this route never reaches: {@code READ_BY_ANYBODY}
	 * holds whole addresses and opens {@code /api/teams} for reading alone.
	 *
	 * <p><b>WHAT GOING MEANS IS NOT DECIDED HERE.</b> The row and its mark's file are
	 * {@link ATeamGoesWithItsLastMember}'s, which already held that act for the two roads a
	 * team can empty by, and the mark's own row is the database's (V54); this is the third
	 * caller of one home. What the SCHEMA then
	 * does is the rest of the owner's sentence and is measured rather than restated: the
	 * memberships cascade (V11), so the team's total for the season being run goes with them
	 * because it is derived from them and is materialised nowhere; the frozen season does not
	 * (V17 {@code season_team} is {@code on delete set null} and carries its own
	 * {@code name}, {@code points} and {@code members}), which is „Prethodne sezone su
	 * zamrznute i ne diraju se"; and the members' own results are not touched at all, because
	 * {@code result} carries no team (V7: „No team on a member").
	 *
	 * <p><b>AND A RACING PAIR IS NOT A TEAM, WHICH IS TWO THRESHOLDS AND NOT ONE.</b> The
	 * owner's sentence puts them side by side - „I tim (ako nema vise ni jednog clana) i par
	 * (ako nema bar jednog clana) nestaju sa spiska" - and they are different numbers: V12
	 * gives {@code racing_pair} two {@code not null} halves, both {@code on delete cascade},
	 * so a pair cannot stand with one and never needs asking about. Nothing here touches
	 * {@code racing_pair}, and a case holds that two members of a deleted team are still a
	 * pair afterwards.
	 */
	@DeleteMapping("/api/teams/{id}")
	ResponseEntity<?> remove(@AuthenticationPrincipal WhoIsAsking.Member asking,
			@PathVariable AKey id) {

		/* NULL FOR AN ACCOUNT NAMING NO MEMBER, which V23 calls the ordinary case for a
		   moderator. Not a refusal on its own: such an account is exactly who P13b's second
		   way in is for, so it is carried down and the two ways are weighed together. */
		Long me = memberOfAccount.competitorId(asking.account());

		boolean administration = mayHe.may(asking, TeamApi.OVER_THE_TEAMS);

		return inOneTransaction.execute(committing -> removing(me, administration, id.value()));
	}

	/**
	 * THE REMOVING, IN ONE TRANSACTION, because the team's row and its mark are one act: the
	 * mark's row is taken by the database at the end of this same transaction (V54), and its
	 * file here.
	 *
	 * <p>Stopped between them, a mark would be left standing that nothing in the schema
	 * points at any more, which is the leak the review of PR 367 measured on the other road
	 * onto this same act.
	 *
	 * <p><b>The two ways in ask two different questions and neither subsumes the other.</b>
	 * The administration is told whether the team EXISTS, because without that a key nobody
	 * has would be answered 204 and the answer would be a lie about something that happened.
	 * A member is asked whether he administers it, which is false for a team that is not
	 * there as well, so the existence question is already inside his.
	 *
	 * <p><b>THE ORDER OF THE TWO REFUSALS IS NOT INTERCHANGEABLE, AND IT IS
	 * {@link #leaving}'S OWN REASON.</b> Who may is answered BEFORE the window, „because a
	 * caller this address is not for must be told the same thing on every day of the year:
	 * told „the window is shut" in June, an address he has no business at would have answered
	 * a question about somebody else's team." Swapped, the 409 would be an oracle for which
	 * teams exist, which is exactly what ADL A8's 404 is there to stop.
	 *
	 * <p><b>And that order is what makes the reason safe to carry.</b>
	 * {@link #THE_WINDOW_IS_SHUT}'s own note draws the line: a refusal carries a reason when
	 * „the only caller who reaches this line is somebody the portal has already agreed" has
	 * business here, and the one fact it gives away - that the window is shut today - the
	 * portal says out loud on the membership page to anybody who opens it. Both are true at
	 * this line and neither would be one statement earlier.
	 *
	 * <p><b>ONE WINDOW FOR BOTH CALLERS, WHICH IS THE DECISION AND NOT A SIMPLIFICATION.</b>
	 * Owner, 25.09.2026, choosing between three offered outcomes: the window applies, and it
	 * applies to the administration too, because PDL P13b calls this ONE action - „isto dugme
	 * i iste posledice". The third outcome he was offered was a window for the member alone,
	 * and it was refused for that reason. The cost he was shown and accepted: a team left
	 * without a purpose in March stands until October, and what stops it being stuck is that
	 * the administration deletes it as soon as the window opens.
	 */
	private ResponseEntity<?> removing(Long me, boolean administration, long team) {
		ZonedDateTime now = ZonedDateTime.now(clock);

		if (!(administration ? thereIsSuchATeam(team) : heAdministersIt(me, team, now))) {
			throw nothingIsHere();
		}

		/* AND THE WINDOW, ASKED OF THE ONE PLACE THAT HAS IT AND ASKED OF BOTH CALLERS.
		   `SeasonClock.transferWindowOpen` is where 21 November lives and `leaving` reads the
		   same method for the same reason; a month written out here would be that window
		   with a second home. */
		if (!SeasonClock.transferWindowOpen(now)) {
			return no(HttpStatus.CONFLICT, THE_WINDOW_IS_SHUT);
		}

		emptyTeams.takeAway(team);

		return ResponseEntity.noContent().build();
	}

	private boolean thereIsSuchATeam(long team) {
		return db.sql("select exists (select 1 from team where id = ?)")
				.param(team)
				.query(Boolean.class)
				.single();
	}

	/**
	 * WHETHER THIS MEMBER IS THE ONE WHO ADMINISTERS THIS TEAM, ASKED OF THE PORTAL'S ONE
	 * ANSWER TO THAT QUESTION.
	 *
	 * <p>{@link TeamApi#whoStandsInATeam} and {@link TeamApi#WHO_ADMINISTERS_IT} are the
	 * same two fragments {@code GET /api/teams} builds {@code administeredByMe} out of, so
	 * there is one rule and two readers rather than two rules. What that buys is measured
	 * rather than claimed: {@code theDeleteRouteAndTheListAgreeOnWhoAdministersEachTeam}
	 * asks both over one fixture.
	 *
	 * <p><b>The {@code coalesce} is the team nobody administers at all</b> - an empty seat
	 * over a team with no standing member - which is FALSE here and never null, the same
	 * value the list answers a signed in member. That team is P13b's own case and the
	 * administration is the only way it can go.
	 *
	 * <p><b>An empty answer is a team that is not there</b>, which is the same 404 and is
	 * why this method and not a second existence check stands in a member's way.
	 *
	 * @param me the member asking, or null for an account naming none - which administers
	 *           nothing, and is asked before the statement so that null never reaches a
	 *           comparison the database would answer null to
	 */
	private boolean heAdministersIt(Long me, long team, ZonedDateTime now) {
		if (me == null) {
			return false;
		}

		return TeamApi.administers(db, me, team, now);
	}

	/**
	 * THE MEMBERSHIP HE IS IN THIS TEAM THROUGH, or nothing - and „nothing" covers four
	 * different people on purpose.
	 *
	 * <p>A team that does not exist, a team he was never in, a team he has already left, and
	 * a member whose fee has lapsed are one answer here and one answer to the caller, which
	 * is ADL A8's 404: „prijavljen kome pravo nedostaje dobija 404, isti odgovor kao da
	 * adresa ne postoji." Told apart, the numbers would say which teams exist and who is in
	 * them to anybody walking the keys.
	 *
	 * <p><b>{@code season_to is null} IS „THE TEAM HE HAS", WHICH IS THE OWNER'S OWN READING
	 * AND NOT A CONVENIENCE.</b> PDL „Inkrement 133", 05.09.2026: „„Nema tim" se cita sa
	 * zapisa ({@code teamId}), ne po sezoni", with his case on each side of the line - member
	 * {@code 000031}, written into a team with {@code teamSince: 2027} and read on a day in
	 * 2026, „ga portal ne broji u timu" and yet „dugme i vrata mu svejedno ne daju da osnuje
	 * tim". So a membership written ahead IS a team he has, and this route is the one that
	 * lets him out of it; asked by season instead, the ordinary case of this increment - a
	 * member who joined in October for next season and changed his mind in November - would
	 * be answered 404 by a route written to serve him.
	 *
	 * <p><b>AND THE FEE, WHICH IS THE OWNER'S RULE OF 19.09.2026 ARRIVING HERE.</b> „Clan
	 * kome je istekla clanarina dopire samo do strane za obnovu... jer se sve akcije za njega
	 * brane", and leaving a team is such an action. He does not need this route either: the
	 * same decision has him falling out of every team of his own accord when the season
	 * turns. {@link PairWriteApi} asks the identical question of its own two halves.
	 *
	 * <p><b>{@link #propose} asks the same question, and since P8U it asks it first.</b> It
	 * used to ask whether he was active nowhere, so the portal refused a lapsed member here
	 * and accepted a team from him one method up; it now opens with
	 * {@link ActiveMemberOrAdministration#activeMember} (PDL P8, 10.10.2026, „timove").
	 */
	private Optional<Membership> membershipHeCouldLeave(long me, long team, ZonedDateTime now) {
		return db.sql("select m.team_id, m.season_from, m.season_to, m.left_reason"
						+ " from team_membership m"
						+ " join competitor c on c.id = m.competitor_id"
						+ " where m.competitor_id = ? and m.team_id = ? and m.season_to is null"
						+ " and " + AMemberIsActive.of("c.id", now))
				.params(me, team)
				.query((row, one) -> new Membership(row.getLong(1), row.getInt(2),
						row.getObject(3, Integer.class), row.getString(4)))
				.optional();
	}

	/**
	 * THE WRITING, AND IT IS ONE TRANSACTION FROM THE PROPOSAL TO THE QUEUE ROW.
	 *
	 * <p>The country is resolved before anything is written, because „is there such a
	 * country" is a question about the codebook and not about the form: a key that cannot
	 * be resolved would otherwise be an error inside the INSERT rather than an answer to
	 * the person. That is {@link RegistrationApi}'s own arrangement for the same three
	 * columns.
	 *
	 * <p><b>The address is asked for once, by a plain question and not by an index, and
	 * that is not the shape {@link EventWriteApi} uses.</b> There it is {@code on conflict
	 * do nothing}, because an event's address is written into a column with a unique index
	 * over it and a second request arriving between the reading and the writing would
	 * collide. Here there is nothing to collide with: this route never writes
	 * {@code team.slug}, a proposal has no address at all, and two proposals of one name
	 * are a state the queue is meant to hold. The index that really protects the address is
	 * {@code team_slug_unique}, and what it protects against is two APPROVALS, which is a
	 * different increment's race to lose.
	 */
	private ResponseEntity<?> write(long me, Long team, Proposed typed, String address, ZonedDateTime now) {
		Optional<Long> country = countryKey(typed.country());

		if (country.isEmpty()) {
			return no(HttpStatus.BAD_REQUEST, THE_COUNTRY_IS_NOT_KNOWN);
		}

		/* Against every team but the one a change is about: a team is never refused the address
		   it already has. */
		if (addressIsTaken(address, team)) {
			return no(HttpStatus.CONFLICT, THE_ADDRESS_IS_TAKEN);
		}

		String name = typed.name().strip();

		/* A CHANGE THAT FINDS ONE OF THE SAME TEAM STILL WAITING REPLACES IT (PDL P13, [ODLUKA
		   23.11.2026]). Asked of the TEAM and never of the member who sent it: the administration of a
		   team can change hands while a change waits, and what the moderator must not be able to do is
		   approve the older words and send the team back. Three things it does NOT reach, and each has a
		   case that swaps its source: a change of ANOTHER team, whoever sent it; a card that has been
		   DECIDED; and the proposal of a NEW team, which has no `team_id` at all. */
		if (team != null) {
			Optional<ResponseEntity<?>> replaced = replaceTheChangeThatWaits(me, team, typed, country.orElseThrow());

			if (replaced.isPresent()) {
				return replaced.orElseThrow();
			}
		}

		/* `team_id` IS THE MARK: V11 tells a new team from a change to one that exists by whether
		   the column is filled, so it is null for a proposal and the team for a change.
		   `place_id` and `country_id` are the town in the shape the member sent it, which is the
		   second of the two V11 allows. */
		TypedTown.Columns town = TypedTown.written(db, null, typed.city().strip(), country.orElseThrow());
		long proposal = db.sql("insert into team_proposal"
						+ " (competitor_id, team_id, name, bio, link, place_id, city, country_id)"
						+ " values (?, ?, ?, ?, ?, ?, ?, ?)"
						+ " returning id")
				.params(me, team, name, orEmpty(typed.bio()), orEmpty(typed.link()),
						town.placeKey(), town.city(), town.countryId())
				.query(Long.class)
				.single();

		/* AND THE TAB IT WAITS IN, which is the only one a row carrying a proposal may
		   stand in (`verification_only_the_teams_queue_carries_a_proposal`). `state` and
		   `right_code` are left to V9 - a state written here would be a second home for „waiting".

		   `raised_at` IS THE MOMENT THE DOOR WAS ASKED ABOUT, and not V9's own `now()`: since
		   22.12.2026 the day a proposal was sent decides the season of the team it becomes (PDL P13,
		   (e), `SeasonClock.seasonAProposedTeamIsOf`), so the moment that let him in and the moment on
		   the row have to be one. Left to the database, a proposal let in at the last second of
		   31 March could be written down as sent on 1 April, and its team would be of the next season. */
		db.sql("insert into verification (queue, competitor_id, subject, body, team_proposal_id, raised_at)"
						+ " values ('teams', ?, ?, ?, ?, ?)")
				/* NOTHING IN `body`, since 23.11.2026. It carried the note to the moderator
				   („Zasto ovaj tim"), and the note went from the form (PDL P13, „[ODLUKE
				   23.11.2026 ...]", point 2). The description is the team's and stays on the
				   proposal alone, where an approval copies it from and where the queue reads it
				   for the card (`VerificationApi`): written here as well it would be one text
				   with two homes. V9 makes `body` NOT NULL and blankable. */
				.params(me, name, "", proposal, Timestamp.from(now.toInstant()))
				.update();

		return ResponseEntity.status(HttpStatus.CREATED)
				.body(new Made(proposal, nameWrittenDown(proposal)));
	}

	/**
	 * THE CHANGE THAT WAITS ON ONE TEAM, REPOINTED AT THE WORDS JUST SENT, or nothing where none waits.
	 *
	 * <p><b>Repointed and not deleted and opened again, for {@link MePhotoApi}'s reason.</b> The row keeps
	 * its key and its {@code raised_at}, so a team that changes its mind ten times does not go to the
	 * back of a queue V9 orders by that column, and V28's {@code verification_lock} row keeps pointing at
	 * it: a moderator who is holding the card goes on holding it and the words under his hand change,
	 * which is the cost the owner accepted for a picture and which is the same cost here. Deleted, the
	 * hold would go with the row ({@code ON DELETE CASCADE}).
	 *
	 * <p><b>One turn at a time per team</b>, the advisory lock {@link MePhotoApi#oneSendOfAMemberAtATime}
	 * takes per member: two changes of one team racing would both find nothing waiting and open two cards,
	 * and nothing in the schema forbids it (the card's state lives on {@code verification} and the
	 * proposal has none, so there is no unique index to write). <b>That is a guard the picture has and this
	 * has not</b>: the lock holds it, and a database that refused it would need a column on the proposal.
	 *
	 * <p><b>The card is also taken for the writing</b> ({@code for update of v}, asked of {@code state =
	 * 'waiting'}): a decision about it takes the same row first
	 * ({@code VerificationWriteApi.whyTheChangeIsNotTheOneHeSaw}), so one of the two waits for the other. A
	 * decision that gets there first leaves a card that is no longer among those that wait, and the new
	 * words open a card beside it; a replacement that gets there first is what the decision then compares
	 * with, and it is refused with the sentence. Measured at one instant, in both orders, by
	 * {@code ATeamChangeAndItsDecisionAtOneInstantTest}.
	 *
	 * <p>Any further card of the same team that waits (there is none on production, measured 23.11.2026,
	 * and none can be made any more) is taken away with its proposal rather than left beside the one kept.
	 * Only {@code state = 'waiting'} rows of THIS team are looked at, which is what keeps a decided card,
	 * another team's card and a new team's proposal out of reach.
	 */
	private Optional<ResponseEntity<?>> replaceTheChangeThatWaits(long me, long team, Proposed typed,
			long country) {
		db.sql("select pg_advisory_xact_lock(hashtextextended(?, 0))::text")
				.param("team-change:" + team)
				.query(String.class)
				.single();

		List<Long> waiting = db.sql("select v.team_proposal_id from verification v"
						+ " join team_proposal p on p.id = v.team_proposal_id"
						+ " where v.queue = 'teams' and v.state = 'waiting' and p.team_id = ?"
						/* THE CARD IS TAKEN HERE, `for update of v`, AND A DECISION ABOUT IT TAKES THE SAME
						   ROW FIRST (`VerificationWriteApi.whyTheChangeIsNotTheOneHeSaw`): one of the two
						   waits for the other. A statement that waited re-checks the locked row against
						   its WHERE (READ COMMITTED), so a card decided meanwhile is no longer among the
						   ones that wait and a new card is opened beside the decided one. */
						+ " order by v.raised_at, v.id for update of v")
				.param(team)
				.query(Long.class)
				.list();

		if (waiting.isEmpty()) {
			return Optional.empty();
		}

		long kept = waiting.get(0);

		for (long extra : waiting.subList(1, waiting.size())) {
			db.sql("delete from team_proposal where id = ?").param(extra).update();
		}

		String name = typed.name().strip();

		TypedTown.Columns town = TypedTown.written(db, null, typed.city().strip(), country);
		db.sql("update team_proposal set competitor_id = ?, name = ?, bio = ?, link = ?, city = ?,"
						+ " place_id = ?, country_id = ? where id = ?")
				.params(me, name, orEmpty(typed.bio()), orEmpty(typed.link()), town.city(), town.placeKey(),
						town.countryId(), kept)
				.update();
		db.sql("update verification set competitor_id = ?, subject = ? where team_proposal_id = ?"
						+ " and state = 'waiting'")
				.params(me, name, kept)
				.update();

		return Optional.of(ResponseEntity.status(HttpStatus.CREATED).body(new Made(kept, nameWrittenDown(kept))));
	}

	/**
	 * EVERY MEMBERSHIP HE HAS EVER HAD, and not only the one that has not ended.
	 *
	 * <p>{@link JoiningATeam#mayJoin} says why it wants all of them: one he ended last
	 * season does not stand in the way of next, and one written ahead for a season still to
	 * come does. Read as „the open one" here, the question would become „is he in a team
	 * today", which is a different question with a different answer.
	 */
	private List<Membership> membershipsOf(long me) {
		return db.sql("select team_id, season_from, season_to, left_reason from team_membership"
						+ " where competitor_id = ?")
				.param(me)
				.query((row, one) -> new Membership(row.getLong(1), row.getInt(2),
						row.getObject(3, Integer.class), row.getString(4)))
				.list();
	}

	/**
	 * Whether a team already answers at this address.
	 *
	 * <p>Over {@code team} and never over {@code team_proposal}, which is PDL P13's word
	 * „odobrenim" doing the work: a proposal is not a team and has no address to take.
	 */
	private boolean addressIsTaken(String address, Long but) {
		return Boolean.TRUE.equals(db.sql("select exists(select 1 from team where slug = ?"
						+ " and id is distinct from ?)")
				.params(address, but).query(Boolean.class).single());
	}

	private Optional<Long> countryKey(String code) {
		return db.sql("select id from country where code = ?").param(code.strip())
				.query(Long.class).optional();
	}

	/** The name as the row holds it, which is the one thing this answer is a claim about. */
	private String nameWrittenDown(long proposal) {
		return db.sql("select name from team_proposal where id = ?").param(proposal)
				.query(String.class).single();
	}

	/**
	 * Whether a field was filled in at all.
	 *
	 * <p>Absent, empty and a run of spaces are one answer and not three, which is the list
	 * of shapes {@link RegistrationApi} keeps for the same reason: JSON has a null, a form
	 * has an empty box and a person has a space bar, and a guard written against one of the
	 * three lets the other two through to a column whose {@code btrim(...) <> ''} would
	 * then refuse them as an error.
	 */
	static boolean isNothing(String value) {
		return value == null || value.isBlank();
	}

	/** {@code bio} and {@code link} are NOT NULL and may be empty (V11). */
	static String orEmpty(String value) {
		return value == null ? "" : value.strip();
	}

	/**
	 * THE ANSWER FOR SOMEBODY AN OPEN ADDRESS IS NOT FOR, which carries nothing at all.
	 *
	 * <p><b>Only the route on an address {@link ApiSecurity#READ_BY_ANYBODY} opens uses this one.</b>
	 * {@code OPTIONS} there already says that a write lives at the address, a price {@link ApiSecurity}
	 * weighed and accepted on 18.09.2026, so nothing is left for the shape of this 404 to hide.
	 * The routes that take a key are on addresses no list opens and answer through {@link #nothingIsHere}.
	 *
	 * <p>The shape {@link EventWriteApi} and {@link ModeratorWriteApi} answer a caller they
	 * refuse with, and the reason for the empty body is the one written at the top of this
	 * class: the owner deleted the sentence that used to explain this, so there is nothing
	 * to put in one.
	 *
	 * <p><b>IT IS NOT THE SAME BYTES AS AN ADDRESS THAT IS NOT THERE, AND THAT IS WRITTEN
	 * DOWN HERE RATHER THAN LEFT TO BE FOUND.</b> A status on the response comes back with
	 * {@code Content-Length: 0} while an address mapping nothing comes back longer and
	 * chunked, which is the oracle {@link VerificationApi} answers with {@code sendError}
	 * to avoid. That oracle is about ADMINISTRATIVE addresses a refused person must not
	 * learn the existence of; this one is on {@link ApiSecurity#READ_BY_ANYBODY}, answers
	 * {@code GET} 200 to a visitor, and says out loud through {@code OPTIONS} that a write
	 * lives here - a price {@code ApiSecurity} weighed and accepted on 18.09.2026 for
	 * exactly the paths a visitor is invited to. There is nothing left for the shape of
	 * this 404 to hide.
	 *
	 * <p><b>Written the other way round it was measured and nothing moved</b>, which is why
	 * this is a decision and not an oversight: {@code sendError} here leaves the whole gate
	 * green, {@code RightsOverRealHttpTest} included, because the one request that reaches
	 * this line over a socket is one carrying real JSON from a signed in member - and a
	 * request that is NOT this route never gets here at all, since the mapping says what it
	 * consumes.
	 */
	private static ResponseEntity<?> awayAtAnOpenAddress() {
		return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
	}

	/**
	 * THE ANSWER FOR SOMEBODY AN ADDRESS WITH A KEY IN IT IS NOT FOR, which carries nothing at all.
	 *
	 * <p><b>IT GOES DOWN THE ROAD AN ADDRESS THAT MAPS NOTHING GOES DOWN, AND THE CALLER THROWS
	 * IT.</b> A status written onto the response comes back with {@code Content-Length: 0}, while an
	 * address that maps nothing comes back as the container's error document, chunked: over a real
	 * socket that is 262 bytes against more than 380, and it is an oracle for whether a route lives at
	 * this address, one request per guess ({@link RightsAtTheDoor} measured it).
	 * {@link ResponseStatusException} is answered by {@code sendError}, one call into the machinery an
	 * unmapped address already uses and not an imitation of it. It is thrown and not returned because
	 * this is asked from inside transaction callbacks, where there is no response to hand. It is made
	 * here and thrown at the call site and not thrown from this method, because the coverage report
	 * counts a line whose call never comes back as not run: measured, a method that always throws left
	 * every {@code return} that called it uncovered, and the gate refuses anything under a hundred per
	 * cent. Every refusal here is decided before the first write, so the rollback the exception causes
	 * undoes nothing. {@code AWordInAKeyOverRealHttpTest} compares the bytes with the twin's, for every
	 * kind of caller.
	 */
	private static ResponseStatusException nothingIsHere() {
		return new ResponseStatusException(HttpStatus.NOT_FOUND);
	}

	private static ResponseEntity<?> no(HttpStatus status, String reason) {
		return ResponseEntity.status(status).body(new Refused(reason));
	}
}
