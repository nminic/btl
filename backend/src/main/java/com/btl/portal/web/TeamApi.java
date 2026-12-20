package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * THE TEAMS OF THE LEAGUE, and only what the rulebook publishes about them.
 *
 * <p><b>Section 3 of the privacy policy is the measure and nothing else is.</b> It lists what a public
 * competition publishes - „Ime i prezime, clanski broj i kategorija, Mesto i
 * zemlja, Profilna fotografija, Svi verifikovani rezultati..., Bodovi, plasman,
 * statistika, dukati i priznanja, <b>Tim, trkacki par i klub</b>" - and the team
 * is on it by name. A team is also the one thing besides a member that has a
 * standing of its own (V11), so what makes it that thing is what this answers
 * with: which team it is, what it is called, where it is, and what it says about
 * itself. Everything else waits for a resource that knows who is asking, and
 * where this resource was in any doubt the field was LEFT OUT rather than served
 * "in case somebody needs it". Owner, 13.09.2026.
 *
 * <p><b>WHO ADMINISTERS THE TEAM DOES NOT LEAVE PUBLICLY.</b> The portal reads it
 * as {@code organizerMemberNumber} and it is kept out of the public answer for
 * three reasons, each of which would be enough on its own.
 *
 * <ul>
 * <li>Section 3 of the privacy policy makes „Tim" public, which is WHICH team a member runs for. It
 * makes no role inside a team public, and administering one is a right and not a
 * standing: the same sentence lists points, placings and awards, and stops there.
 * PDL P13, 13.09.2026, draws the boundary in as many words: „Sa druge strane
 * granice stoji sve sto o timu govori kroz njegove ljude: ko ga vodi
 * ({@code admin_id}), ko je u njemu... To ne izlazi." That sentence is a reading of
 * the owner's decision of that day and not his words, and PDL says so since 02.10.2026;
 * its „ko je u njemu" half is narrowed by his later decision about a member who hides
 * his profile (see {@code alsoInTheTeam} below). The seat half, which is what this
 * paragraph is about, is untouched.</li>
 * <li><b>No public screen publishes it even today.</b> Measured before this was
 * written: the one public page that reads the field, {@code pages/TeamDetail.tsx},
 * never draws it. All three uses are conditions - {@code runs !== null} and
 * {@code runs === memberNumber} - which decide whether the READER may edit the
 * team and answer applications. That is an authorisation question, and the
 * answer to "may I edit this" belongs to the resource that knows who is asking,
 * not to a list anybody may read.</li>
 * <li>And the member it names may be one whose fee has lapsed, whom the owner's
 * decision of 13.09.2026 keeps off {@code /api/competitors} altogether (PDL P11,
 * „ko nije platio, ne vidi se nigde"). A member number answered here and absent
 * there says by subtraction exactly what that decision shut. The fixture holds
 * such a member and names a team after him, so this is measured and not argued.
 * <b>This third reason stops applying to the administration on 21.09.2026 and the
 * paragraph below says what it leaves behind instead</b>, because a reason that is
 * quietly no longer true reads as one that was never checked.</li>
 * </ul>
 *
 * <p><b>WHICH LEAVES THE ADMINISTRATION A NUMBER IT CANNOT LOOK UP, AND THAT IS NAMED
 * HERE RATHER THAN LEFT TO BE FOUND.</b> The third reason above is about subtraction:
 * a lapsed member is off {@code /api/competitors} entirely, so a number answered here
 * and missing there told a public reader what PDL P11 shut. The administration may
 * read the seat, so for it the subtraction is no longer a leak - but the two lists
 * still disagree, and now they disagree in the administration's hands. Measured on the
 * fixture: {@code klub-lovcen}'s seat holds {@code 000003}, who is not active; {@code /api/teams} answers the superadmin {@code "organizerMemberNumber":
 * "000003"} and {@code /api/competitors}, asked with the SAME cookie by the SAME
 * superadmin, answers {@code 000001}, {@code 000002} and {@code 000004} and no
 * {@code 000003} at all, because {@code CompetitorApi} ends on {@link AMemberIsActive}.
 * So {@code AdminTeams.tsx} draws a seat it cannot put a name to, and
 * {@code teamAdmin.ts} finds nobody in the roster to match.
 *
 * <p><b>It is not decided here, and the boundary is written down in both directions so
 * that whoever decides it has the two costs in front of him.</b> Either the
 * administration's list of members carries the lapsed ones - which is PDL P11 reopened,
 * for one audience - or the seat answers a lapsed member as null, which is the shape
 * the paragraph above gives to „there is no number to give you" and would put a HELD
 * seat and a seat held by a LAPSED member back into one sentence, the very join this
 * increment spent itself taking apart. The owner's rule of 13.09.2026 governs the gap
 * in between: „Kad je sporno, polje se IZOSTAVLJA i izostavljanje se imenuje sa
 * razlogom, pa se vlasniku javi." Nothing is omitted here because the field is already
 * answered and taking it back out is the second of those two costs; what is done
 * instead is the rest of that sentence - the case is named, the reason is named, and it
 * goes to the owner. {@code TeamApiTest} pins the disagreement itself so that a day on
 * which the two lists agree does not pass unnoticed.
 *
 * <p><b>And one half of that choice is already made ELSEWHERE, which is worth the
 * owner's knowing and is not on its own a reason to follow it here.</b>
 * {@link CommentApi} meets the same two lists and answers
 * a {@code case} on {@link AMemberIsActive} around {@code author.member_number}, so a lapsed author's
 * number does not leave at all. Measured, and the difference measured with it: that
 * resource is PUBLIC, and its reason is the subtraction PDL P11 shut - a number leaving
 * there and missing from {@code /api/competitors} names whoever has not paid to anybody
 * who looks. This one answers the seat to the administration alone, which PDL P13 lets
 * appoint it, so that reason does not carry across and the choice does not follow from
 * it. What carries across is only the vocabulary, above.
 *
 * <p><b>THE DEBT THIS ONCE NAMED WAS PAID ON 21.09.2026, AND THE SENTENCE IS PUT IN THE
 * PAST RATHER THAN DELETED.</b> What stood here said that the portal „still reads
 * {@code /mock} (ADL A50) and the served file writes a string on every record", so
 * nothing was broken by {@code frontend/src/data/types.ts} typing the seat
 * {@code organizerMemberNumber: string} - required, neither optional nor nullable -
 * while the answer leaves the key out for four of the five callers and may carry null
 * for the fifth. <b>Both halves of that stopped being true in one commit.</b> PR 340
 * moved the portal's {@code BASE} from {@code /mock} to {@code /api}, so no screen reads
 * the served file at all, and the same commit loosened the type to
 * {@code organizerMemberNumber?: string | null} - which is, word for word, what this
 * paragraph said the first such day would require. Left standing it would read as a debt
 * still owed and send the next reader to pay it twice.
 *
 * <p><b>What IS owed, since this increment, is the field below it</b>, and it is named
 * here because this is where the last one was: {@code administeredByMe} is answered by
 * this resource and appears in neither {@code frontend/src/data/types.ts} nor
 * {@code frontend/src/data/teamAdmin.ts}, which goes on working the rule out for itself
 * off a seat a member is not told. The portal is not touched by this increment - taking
 * {@code foundedByMe} out from under {@code teamAdmin.ts} while it still reads it would
 * drop every member through to the arm that reads the seat, which is the hole this whole
 * increment closes - so this paragraph is the whole of what it is owed.
 *
 * <p><b>AND SINCE 21.09.2026 IT DOES LEAVE TO THE ADMINISTRATION, which is the
 * other half of the same decision rather than a hole in it.</b> ADL, 13.09.2026:
 * „javno je ono sto Clan 73 nabraja, i nista vise. <b>Sve ostalo ceka resurs koji
 * zna ko pita.</b>" This is that resource, and the ones it waits for are named by
 * the owner rather than chosen here: „Administratora tima postavlja <b>Superadmin
 * ili moderator sa pravom nad timovima</b>" (PDL P13, 31.07.2026). Somebody who
 * may APPOINT the seat cannot be refused the sight of who sits in it, so the field
 * is answered when, and only when, whoever is asking holds {@link #OVER_THE_TEAMS} -
 * which the superadmin holds by his mode and a moderator holds one tick at a time
 * (V5).
 *
 * <p><b>And it is the administration's SCREENS that were measured, not assumed.</b>
 * What the plan said was that the field could go off the screen when the mock was
 * switched off, because {@code foundedByMe} answers the same question. That is true
 * of exactly one of its four readers. {@code frontend/src/data/teamAdmin.ts} asks
 * whether the reader may edit, and {@code foundedByMe} does replace it; the other
 * three DRAW it - {@code AdminTeams.tsx} builds the list of members to choose the
 * seat from and then finds the one sitting in it, and
 * {@code forms/definitions/admin-tim.form.json} carries the field of the form. With
 * the field gone the administration of teams would have broken, and silently.
 *
 * <p><b>THE SEAT HAS FOUR STATES AND THE ANSWER HAS FOUR SHAPES, one each, and that
 * is the correction of 21.09.2026.</b> {@code team.admin_id} is nullable by V11's own
 * decision - „It EMPTIES rather than blocking anything: when the seat is vacant the
 * portal reads the member who has been in the team longest, and that is a query, not
 * a column. So this says who was NAMED, and nothing here pretends it is always
 * somebody" - so „nobody is named to this seat" is a sentence of its own beside „I am
 * not telling you" and a member number. What stood here said those were all the
 * sentences there were, and a fourth was hiding inside the third:
 *
 * <ul>
 * <li><b>The key ABSENT</b>, which is „I am not telling you" and is what everybody
 * outside {@link #OVER_THE_TEAMS} is answered. Java {@code null} on the component.</li>
 * <li><b>The EMPTY STRING</b>, which is „nobody is named to this seat" and is read off
 * {@code t.admin_id is null} and off nothing else. It is also the shape the portal
 * already reads ({@code frontend/src/data/types.ts} types the field {@code string},
 * and the served file writes {@code ""} for the team that has none). Answered null
 * instead, the key would vanish and the administration would be told „you may not see
 * this" about a team it may see everything about.</li>
 * <li><b>A member number</b>, which is the member who holds it.</li>
 * <li><b>JSON null</b>, which is „somebody holds this seat and he is not a member, so
 * there is no number to give you". {@code Optional.empty()} on the component, and the
 * portal's own word for that rather than one invented here: {@link CommentApi} answers
 * {@code memberNumber} as null for an author there is no profile to lead to
 * (a {@code case} on {@link AMemberIsActive} around {@code author.member_number}), and
 * {@code CommentApiTest} reads it back as {@code path("memberNumber").isNull()}.</li>
 * </ul>
 *
 * <p><b>Why the fourth is a state and not a spelling of the empty one, which is
 * measured rather than argued.</b> {@code competitor.member_number} has been nullable
 * since V16, whose own text names the trap - „a row in {@code competitor} is a PERSON
 * WHO REGISTERED. A MEMBER is a row whose {@code member_number} is there. <b>Any query
 * that counted members by counting rows now counts applicants too</b>" - and nothing
 * keeps such a row out of the seat: {@code team_admin_fk} (V11) points at
 * {@code competitor (id)} with no condition on it, and {@link TeamWriteApi} lets
 * anybody with a row there put a team forward, {@code JoiningATeam.mayJoin} asking
 * about the window and his memberships and never about a number. Written
 * {@code coalesce(seat.member_number, '')} the answer then said „nobody holds this
 * seat" about a seat that is HELD, and the administration's own screen
 * ({@code frontend/src/pages/admin/AdminTeams.tsx}) draws a free chair off exactly
 * that string. <b>And the contradiction is inside one record rather than in the eye of
 * a reader:</b> {@code foundedByMe} compares {@code t.admin_id} to the caller's KEY, so
 * the same registrant is told „you founded this team" by the field beside the one
 * telling him nobody did. {@code aSeatHeldByARegistrantIsNotAnEmptySeat} holds both
 * halves of that at once.
 *
 * <p><b>And it is {@code Optional} rather than a second field, because one fact keeps
 * one home.</b> A boolean beside the number would be the same fact answered twice, in
 * a name no screen reads, and the two would be free to disagree. Jackson 3 carries an
 * {@code Optional} itself, so {@code null} and {@code Optional.empty()} are the key
 * gone and the key carrying null - four shapes on one field, and
 * {@code theFourStatesOfTheSeatAreFourDifferentShapes} reads all four off the wire
 * rather than trusting the annotation.
 *
 * <p><b>WHAT DOES LEAVE, SINCE 20.09.2026, IS THE ANSWER TO THE QUESTION THE
 * NUMBER WAS BEING READ FOR, and only to the one asking it.</b> The paragraph
 * above says the number is read as a condition and never drawn, and that was
 * measured again before this was written: all three uses in
 * {@code pages/TeamDetail.tsx} are {@code runs !== null} and
 * {@code runs === memberNumber}, and the one use in {@code pages/member/EditTeam.tsx}
 * is a guard that refuses the page to anybody but the administrator, after which the
 * name it draws is the READER's own off the reader's own record. So no screen wants
 * to know who founded a team; every screen wants to know whether the reader did.
 * {@code foundedByMe} is that, and it is the number reduced to what section 3 of the privacy policy lets
 * the reader have - nothing about anybody else at all.
 *
 * <p><b>AND SINCE 21.09.2026 THE STANDING RULE IS ANSWERED TOO, WHICH IS THIS PARAGRAPH
 * REVERSED RATHER THAN EXTENDED.</b> What stood here said that who ADMINISTERS a team is
 * more than who founded it - owner, PDL „Inkrement 133", 04.09.2026, „Administrator tima je
 * onaj ko je tim osnovao" (organizerMemberNumber): kad se mesto isprazni, po podrazumevanom ga
 * preuzima clan koji je najduze u timu, dakle najraniji {@code teamSince}, a kod izjednacenja
 * manji broj clana - and that the second half of it „is worked out from the roster and lives in
 * {@code frontend/src/data/teamAdmin.ts}; this resource does not repeat it, because two
 * homes for one rule drift". <b>The reason was right and the conclusion is now the
 * opposite one</b>, because the other home stopped being able to hold it: a member is
 * answered no seat, so a rule worked out from the seat fell through to „whoever has been
 * here longest" and handed the team to somebody who had not founded it. Measured on the
 * shipped data, 21.09.2026: {@code nisavski-maraton-klub}'s seat names {@code 000005},
 * who joined in 2022, while FOUR members joined in 2017 - {@code 000011}, {@code 000017},
 * {@code 000023} and {@code 000029} - so it was the tie break on the member number that
 * picked one of them, and {@code 000011} was given the edit screen, the delete and the
 * answering of applications. The half of the rule that looks like a detail is the half
 * that decided who got the team.
 *
 * <p><b>So the rule MOVES here whole rather than being answered in halves</b>, and that
 * is the owner's decision of 21.09.2026 and not a repair chosen here: „Server primenjuje
 * <b>celo</b> pravilo od 04.09.2026 i odgovara <b>jednim poljem</b>, tacno u obliku koji
 * {@code foundedByMe} vec ima... a <b>niko ne saznaje ko u sedistu sedi</b>, pa odluka od
 * 13.09.2026 nije dirnuta." {@code administeredByMe} is that field. The shape he refused
 * is named with it, so nobody re-proposes it: a field saying only „this seat is empty"
 * was rejected because a member would learn a fact about the team he is not given today,
 * and the rule of inheritance would go on living in two places.
 *
 * <p><b>Which leaves the two fields saying two different things about one record, on
 * purpose.</b> {@code foundedByMe} is the SEAT - „your key is the one in it" - and
 * {@code administeredByMe} is the RIGHT. They disagree in both directions and the
 * fixture holds both: the member whose fee has lapsed is told the seat of
 * {@code klub-lovcen} is his and that he does not administer it, and the member who
 * founded nothing is told the opposite about the same team. A single field would have
 * had to lose one of those two sentences.
 *
 * <p><b>AND NEITHER DO THE MEMBERS OF THE TEAM</b>, although they are public.
 * Section 3 of the privacy policy does make them public and this resource still does not carry them,
 * and that is a decision about where one fact lives rather than about whether it
 * may be read. Who is in which team is already answered, once, by
 * {@code /api/competitors} as {@code teamId} and {@code teamSince}; two homes for
 * one fact drift, and the second home would be the worse of the two. Built here
 * out of {@code team_membership} it would carry the members whose fee has lapsed,
 * which is the door above again. Filtered to the members whose fee is standing it
 * would be the first list inverted, kept in a second place, by a second query
 * that has to be remembered every time the first one changes. So until 02.10.2026 a
 * member of a team was named in no answer of this resource at all, to anybody.
 *
 * <p><b>SINCE 02.10.2026 ONE MEMBER IS, TO ONE READER, AND IT IS THE SAME ONE HOME RATHER
 * THAN A SECOND.</b> PDL, odeljak 16, [ODLUKA 27.09.2026, owner], chosen between offered
 * outcomes: the link from a hidden member's record to his team is withheld from a reader who
 * may not read a hidden profile (a visitor, and since 03.10.2026 equally a free account and a
 * member whose fee has lapsed: PDL P23, 03.10.2026, „Skrivanje deluje prema svakome ko nije aktivan
 * član ni administracija,
 * nikad prema aktivnom članu"), the same as the biography and the photograph - and the owner's own words on it
 * the same day, „Samo da se razumemo, mozda on sakrije profil, ali ako je deo tima, njegovo ime se
 * vidi u timu i bodovi koje je doneo." The team's page and the table of teams are built out of
 * that link, so with
 * the link gone from the record and nothing in its place the team would lose him, and his
 * points with him. {@code alsoInTheTeam} is what is in its place.
 *
 * <p><b>Why that is not the second home the paragraph above refuses.</b> It is not the roster
 * inverted and kept beside the first: it is EXACTLY what {@code /api/competitors} withholds from
 * this caller and nothing else, because both are asked by one condition,
 * {@link CompetitorApi#THE_PROFILE_IS_OPEN_TO_THE_CALLER}, read there as „yes" and here as „no".
 * For any reader each standing membership is named on exactly one of the two doors, so there is
 * no link two answers could disagree about. The rows that condition is asked of - the
 * membership that has not ended, of a member whose fee is standing - are written in both
 * places, and {@code TeamApiTest.theTwoDoorsNameEveryStandingMembershipOnceToEveryCaller} is
 * what keeps them one set. The lapsed member the paragraph above is wary of is not among them,
 * so that door stays shut.
 *
 * <p><b>The channel is derived, not the owner's.</b> He decided that the team names him; that it
 * is this resource which does is a reading of that decision, and PDL records it beside P13 on
 * 02.10.2026 (the boundary of 13.09.2026 that kept „ko je u njemu" off this resource was a
 * reading too, and this narrows it for one reader and one kind of member).
 *
 * <p><b>SINCE 10.10.2026 THE MEMBERS WHO LEFT ARE NAMED TOO, FOR THE SEASONS THEY WERE IN IT AND
 * ONLY UNTIL THE LAST OF THEM FREEZES, AND THAT IS THE SAME BOUNDARY NARROWED A SECOND TIME.</b>
 * {@code endedMemberships} is every membership of this team that has ENDED and whose last season
 * has not frozen, of a member whose fee is standing: who he is, the season it began in
 * ({@code since}) and the last season he is in it ({@code until}), both inclusive, exactly as V11
 * writes {@code season_to}. A season freezes on 1 January at 16:00 of the year after it
 * ({@link SeasonClock#isFrozen}); from that moment the table of the season is a snapshot's, and the
 * team names him no more. Nothing else about a leaving leaves: not the reason, which is a
 * sentence a person may one day be shown ({@code Membership}), and not a date, because the schema
 * keeps none.
 *
 * <p><b>Why it exists is measured.</b> {@link TeamWriteApi} ends a membership that has begun with
 * the season being run, and the three places that answer „which team is he in" - the record
 * ({@link CompetitorApi}), {@code /api/me} and {@code alsoIn} below - all ask for the membership that
 * has NOT ended. So from the moment a member pressed „Izađi iz tima" no door of this server named
 * him on the team for the season he was still in it, and the portal, which works the standing out of
 * those two answers (the record and this one), dropped him and his points from the team's table the
 * day he pressed. The schema already says the right thing (V11: the last season he is in it, and
 * {@code Membership.covers} asks it of a range); this is the door that lets a screen ask it too.
 *
 * <p><b>Whose words are whose: the reading is DERIVED, and how far it is published is DECIDED.</b>
 * What PDL records as decided about the exit: [ODLUKA 29.09.2026, vlasnik], „Promena stupa na snagu
 * 1. januara naredne sezone, i to samo ako je članstvo aktivno za tu sezonu." and, for the hidden
 * member above, the owner's own words of 27.09.2026. What was put to the owner as the REASON when he
 * chose, between offered outcomes, to let members out only inside the window (the reason is not his
 * sentence): „tim nosi bodove kroz sezonu, pa bi izlazak usred nje značio da tabela u januaru i
 * tabela u junu govore različito o istoj sezoni". What PDL records as the content of the decision of
 * 25.09.2026 (a record, not a quotation): „član po toj odluci ostaje u timu do 31.12". And what the
 * published rulebook says, the article „Promene tima i trkačkog para" as V46 wrote it, whose header names its clause „doprinos koji je član dao
 * timu u toj sezoni ostaje" as the agent's derivation, put to the owner before he chose. Together:
 * the team has the member for the season he leaves in, and not from the next. THAT READING IS
 * DERIVED. Saying it HERE narrowed the boundary quoted at the top of this note a second time (the
 * first is the hidden member's), and how far was put to the owner as a question with three offered
 * outcomes and decided by him on 10.10.2026 (PDL, [ODLUKA 10.10.2026, vlasnik, izabrao između
 * ponuđenih, uz moju preporuku]; the wording is the journal's and not his sentence): the season of
 * his membership that is the last one must not have frozen („sezona njegovog članstva nije
 * zamrznuta (1. januar u 16:00)"), because „dok sezona izlaska teče i dok njen zbir računa ekran,
 * tim ga broji i javno imenuje". The two outcomes he refused, with the cost put to him, were forever
 * for every season and forever for the season of the exit only.
 *
 * <p><b>Why a field of its own and not {@code alsoInTheTeam} widened.</b> That one is the members
 * whose record does not name this team to THIS reader, and it differs by reader on purpose. No record
 * ever names an ended membership, so this one is the same for everybody and there is no second home
 * for it to be kept from. Widened into the old field it would turn that field's cases upside down
 * ({@code TeamApiTest} holds that a hidden member who left is named nowhere on it) and the two kinds of
 * reader would have to be told apart inside one list. And it is a list of MEMBERSHIPS and not of
 * members: one member may stand in it twice, or once in it and once on the record or on the old door
 * of the same team, having left and come back.
 *
 * <p><b>What it does not decide.</b> Which of the two teams a member's own page draws in October, the
 * one of his open membership or the one of the season running, is still open (PDL: „Nijedna odluka
 * ne govori koji od dva tima član sopstvena strana crta u oktobru"). The record answers the team of
 * the membership that has not ended, exactly as before.
 *
 * <p><b>SINCE 21.09.2026 THE ROSTER IS READ HERE, AND THE DIFFERENCE BETWEEN READING IT
 * AND ANSWERING WITH IT IS THE WHOLE OF THE SENTENCE ABOVE.</b> What stood here was „nothing
 * is joined to {@code team_membership}", and the field below joins it: the standing rule
 * asks who has been in this team longest, and there is no other table that knows. What has
 * not moved is the answer - no member of a team is named in it, to anybody, apart from the
 * members {@code alsoInTheTeam} names to a visitor and, since 10.10.2026, the members
 * {@code endedMemberships} names to everybody - and {@code noMemberNumberLeavesTheServer}
 * asks that of the whole TEXT rather than of a field name, so it holds however the join is
 * written. The rule the paragraph above gives for a
 * second home is kept rather than broken: the roster is read under EXACTLY the filter that
 * paragraph names („filtered to the members whose fee is standing"), it is read as a
 * condition and never as a value, and the one thing that leaves is a boolean about the
 * caller.
 *
 * <p><b>Which makes the whole-text floor a floor over WHO IS ASKING, since
 * 21.09.2026.</b> {@code TeamApiTest.noMemberNumberLeavesTheServer} asked the answer
 * for every member number in the database and required it to carry none, over the
 * TEXT rather than over a name, because an omission guarded by a name lasts until
 * somebody answers the same fact under another one. It still asks exactly that of
 * everybody the paragraph above does not name - the visitor, the member, and a
 * signed in moderator who does not hold {@link #OVER_THE_TEAMS} - with ONE exception
 * since 02.10.2026, and it is named rather than cut: the answer of a reader who may not read a
 * hidden profile carries the numbers {@code alsoInTheTeam} owes him, inside that field and nowhere else. Of the
 * administration it asks the one thing that is now true instead: the numbers it may
 * read are the seats and no others, so every member number that is in no team's seat
 * is still absent from its answer. The roster is the door that stays shut in both -
 * and since the field below reads that table, this is the case that says the reading
 * is a condition: every member of a team who is in no seat is in the query and in no
 * answer. <b>Since 10.10.2026 there is a SECOND exception and it is every reader's, the
 * administration's included:</b> the numbers of the members who left, while the last season of
 * their membership has not frozen, inside {@code endedMemberships} and nowhere else. The case
 * empties each team's value of that field by its exact text, read out of the database, before it
 * asks its question, so the excuse is as narrow as the first: a number that leaves by any other
 * road still fails it.
 *
 * <p><b>AND THE MARK DOES LEAVE SINCE 21.09.2026, WHICH IS THIS PARAGRAPH
 * REVERSED RATHER THAN EXTENDED.</b> What stood here said the mark could not
 * leave, and said why: a picture is a row in {@code photo} (V8, V21) carrying a
 * media type, a byte size, a digest and the crop, „nothing that points at bytes -
 * and no route of this application serves one". The first half is still true of
 * the row and the second half stopped being true of the portal the day
 * {@link PhotoApi} was written, so the field is answered and the sentence is
 * rewritten in the same commit. Left standing, it would read as an instruction to
 * the next reader to take the field back out.
 *
 * <p><b>The address is the DIGEST and never {@code photo.id}</b>, and that is
 * {@link PhotoApi}'s decision arriving at its first publisher rather than a choice
 * made a second time here (ADL A60, 20.09.2026, and PDL „Privatnost profila", „Oba
 * slucaja dobijaju isti ishod"). A key is countable, so an address built on one would let anybody
 * walk 1, 2, 3 and learn which rows the portal holds; sixty four hexadecimal
 * characters are not walked. The shape is READ OFF the route and not invented:
 * {@code GET /api/photos/} takes the digest as the whole of the name, with no
 * extension behind it, and {@code TeamApiTest} asks the dispatcher whether the
 * address answered here really reaches that route rather than comparing two
 * spellings. That is the arrangement {@code ApiSecurity} already keeps for the same
 * string, for the same reason.
 *
 * <p><b>And this is the first place in the portal that publishes a digest at
 * all</b>, so what it publishes is said out loud: a team's mark and nothing else.
 * ADL A60 makes exactly two holders public, {@code competitor.photo_id} and
 * {@code team.logo_id}, and only the second is a fact this resource holds. The one
 * boundary A60 left open - a member's portrait counts as public whatever
 * {@code profile_hidden} says - is shut since 26.09.2026, and no longer by nobody
 * publishing a portrait's digest: {@link CompetitorApi} does, and a condition on
 * ITS OWN join is what shuts it for a caller who may not read a hidden profile. What
 * {@code noPartOfAnybodysProfilePictureLeavesWithATeam} holds, unmoved, is narrower
 * and still true here: no part of that picture leaks through THIS resource's join,
 * over the whole text rather than over a field name.
 *
 * <p><b>The mark and its square are two halves of one fact and leave together.</b>
 * The square is three exact fractions on the picture's row and it is what the team
 * chose. Every column of {@code photo} is NOT NULL, so both are null exactly when no
 * picture joined: a team with no mark answers null to both, and never the empty path,
 * which {@code frontend/src/data/types.ts} refuses in as many words - „a team that has
 * none is not a team whose logo is the empty path". Null is also what the portal
 * already reads as „the whole picture" ({@code components/crop.ts}, {@code cropIn}).
 * Until today the answer could carry a square with no picture to cut, which is the
 * square of nothing; that is what {@code aTeamAnswersWithBothHalvesOfItsMarkOrNeither}
 * now refuses.
 *
 * <p><b>Where the logo comes from</b> (owner, PDL 25.11.2026, „Urednik tima postavlja znak tima
 * slikom”): the team's editor sends one and a moderator approves it, or the administration sets it at
 * once, both through {@link TeamLogoApi}. A logo that WAITS is never answered here: it is not a public
 * holder's (ADL A60), and its editor reads it at {@code GET /api/teams/{id}/own-logo}. A proposal of a
 * new team still carries no logo (owner, 22.09.2026, kept on 25.11.2026), so {@code team_proposal.logo_id}
 * is not carried over when one is approved.
 *
 * <p><b>The three numbers are answered under the portal's names and not the
 * schema's, and that is a boundary rather than an oversight.</b> V21 renamed the
 * third column {@code crop_diameter}; the portal still calls it {@code size}
 * ({@code frontend/src/data/types.ts}), and the difference is a recorded open
 * item that this increment does not close. It matters which way round it is
 * answered: {@code cropIn} asks for the name {@code size} and quietly returns the
 * whole picture for a record without it, so answering {@code diameter} would lose
 * every crop on the portal without one error anywhere. The values are the same
 * fractions on both sides; only the word differs.
 *
 * <p><b>The town in the two shapes the schema allows</b>, the same as a member's
 * (V11, and {@code CompetitorApi} before it): one out of the codebook and one
 * typed in, and the country comes from whichever of the two the team used.
 *
 * <p><b>In name order, and the tie is broken by the key.</b> A team is spoken of
 * by its name and the table of teams is read down the names; the collation is the
 * column's own {@code sr_latn} (V11), so the order is the one a reader of the
 * portal's language expects. The name is not unique - only the address is - so
 * {@code id} ends the sentence, exactly as the season does for a league.
 */
@RestController
class TeamApi {

	/**
	 * WHERE A PICTURE IS ASKED FOR, and the name that follows is its digest.
	 *
	 * <p>The same text {@link PhotoApi} maps and {@code ApiSecurity} opens, which is two
	 * homes already and this is a third. Kept as a literal rather than reached for through
	 * either of them, because neither is a fact about a team and an import would tie this
	 * resource to a class it does not otherwise know - and because a constant copied is
	 * only ever as good as what proves it equal. What proves it is
	 * {@code theMarkIsTheAddressOfThatTeamsOwnPicture}, which hands the address this builds
	 * back to the dispatcher and requires it to arrive at {@link PhotoApi}; a rename that
	 * left this behind would be caught by the route and not by a comparison of two strings.
	 */
	private static final String A_PICTURE_IS_ASKED_FOR_AT = "/api/photos/";

	/**
	 * THE BOX THE SUPERADMIN TICKS FOR SOMEBODY HE TRUSTS WITH THE TEAMS, which is
	 * what PDL P13's „moderator sa pravom nad timovima" is in the matrix.
	 *
	 * <p><b>The code as {@code admin_right.code} generates it</b>, {@code scope:target}
	 * over the row V5 writes as {@code ('entity', 'teams')}. The scope is the half that
	 * has to be right rather than merely present: V5 writes a {@code ('queue', 'teams')}
	 * beside it, and {@code rights.ts} says in as many words why both exist - „Leagues
	 * and teams do, both of them, so &quot;teams&quot; on its own would mean either
	 * editing the league or approving one somebody proposed, which are not remotely the
	 * same permission". The screens that read this field are the ENTITY form
	 * ({@code AdminTeams.tsx}, {@code entityForms.ts} id {@code teams}); the queue is
	 * where a proposed team is approved, and a moderator trusted with that is not
	 * thereby trusted with the teams that exist.
	 *
	 * <p>It is a constant and not a {@link RightIsNeeded} annotation because this route
	 * is open to everybody and only one FIELD of the answer is guarded; an annotation
	 * would shut the list of teams to the league.
	 *
	 * <p><b>That costs it the floor annotations get, so it is given its own.</b>
	 * {@code everyRightARouteAsksForIsOneTheMatrixHolds} reads the annotations off the
	 * dispatcher and cannot see a string in a query, and the thing it guards is not a
	 * typo but a leak: a misspelt right is refused to every moderator and ALLOWED to the
	 * superadmin, whose mode answers yes to any string there is (see
	 * {@link RightIsNeeded}). So it would be a door that reads shut in every case
	 * written with a moderator. {@code theRightThisResourceAsksForIsOneTheMatrixHolds}
	 * asks {@code admin_right} itself, in the same commit as this line.
	 */
	static final String OVER_THE_TEAMS = "entity:teams";

	/**
	 * WHO IS A STANDING MEMBER OF WHICH TEAM, AS ONE SELECT THAT MORE THAN ONE RESOURCE
	 * BUILDS ITS {@code standing} OUT OF.
	 *
	 * <p><b>It is one method rather than a sentence repeated because the rule it carries has
	 * three conditions and every one of them was decided separately.</b> {@code season_to is
	 * null} is „the team he has", read off the record and never off the season (PDL
	 * „Inkrement 133", 05.09.2026); {@link AMemberIsActive} at {@code at} is the lapsed fee
	 * reaching the roster (PDL P13, 19.09.2026); {@code member_number is not null} is V16's difference between
	 * somebody who registered and a MEMBER. Written out a second time in
	 * {@link TeamWriteApi}, one of the three would be the one that drifts, and the drift
	 * would read as „the administration and the team's own page disagree about who runs it".
	 *
	 * <p><b>What holds it is not this note.</b>
	 * {@code theDeleteRouteAndTheListAgreeOnWhoAdministersEachTeam} asks both resources over
	 * one fixture with four teams arranged along both arms of the rule, so taking a
	 * condition out of this string moves both answers together or fails.
	 *
	 * <p>The columns are what the expressions below need and nothing more: the team it is
	 * about, who he is, and the two the tie is broken by.
	 */
	static String whoStandsInATeam(ZonedDateTime at) {
		return " select m.team_id, c.id, c.member_number, m.season_from"
				+ " from team_membership m"
				+ " join competitor c on c.id = m.competitor_id"
				+ " where m.season_to is null and " + AMemberIsActive.of("c.id", at)
				+ " and c.member_number is not null";
	}

	/**
	 * AND WHICH ONE OF THEM ADMINISTERS THE TEAM ALIASED {@code t}, WHICH IS THE OTHER HALF
	 * OF THE SAME FACT.
	 *
	 * <p>Owner, PDL 20.12.2026, R2: „ručno izabrani član ima prednost dok je u timu; posle njegovog izlaska
	 * vodi osnivač ako je član, pa član sa najdužim stažom" ({@link #whoAdministersItBut}). ~~PDL „Inkrement
	 * 133", 04.09.2026: „Administrator tima je onaj ko je tim osnovao", and „kad se mesto isprazni preuzima ga
	 * clan koji je najduze u timu"~~, whose tie, „manji broj clana", stands. The seat is read through {@code standing} rather than off
	 * {@code t.admin_id} alone, so a seat naming somebody who has left or whose fee has
	 * lapsed simply misses it and the title passes on, which is PDL P13's „Isto kao kad je
	 * otisao".
	 *
	 * <p><b>It answers the team's key or NULL</b>, null being a team nobody administers at
	 * all - an empty seat over a team with no standing member. Every caller decides for
	 * itself what to make of that, because the two callers make opposite things of it: the
	 * list turns it into FALSE for the reader, and the delete route turns it into a refusal.
	 *
	 * <p><b>It needs a {@code standing} in scope and a team aliased {@code t}</b>, which is
	 * what makes it a fragment rather than a query. That is the price of the one home; the
	 * floor named above is what stops the price being paid twice.
	 */
	static final String WHO_ADMINISTERS_IT = whoAdministersItBut("null");

	/**
	 * THE SAME RULE WITH ONE MEMBER LEFT OUT, which is who would lead the team if he went: the successor the
	 * window that takes a member out names (owner, PDL 20.12.2026, R2: „prozor izbacivanja imenuje naslednika”).
	 * One text with {@link #WHO_ADMINISTERS_IT}, so the leader and the successor cannot be worked out by two rules.
	 *
	 * <p><b>A SEAT THE TURN OF A SEASON FILLED IS A SEAT</b> (owner, PDL 20.12.2026, „Timovi faza 1, PR 938” (b): „vodi
	 * onaj kome je posao od 1. januara javio da vodi, dok se ručno ne promeni”): the job writes the member it names into
	 * {@code admin_id}, so he leads before a founder who comes back, and nothing in this text has to know it.
	 *
	 * <p><b>THREE STEPS SINCE 20.12.2026</b> (owner, PDL „Druga recenzija administracije R2”: „ručno izabrani član
	 * ima prednost dok je u timu; posle njegovog izlaska vodi osnivač ako je član, pa član sa najdužim stažom”):
	 * the seat ({@code admin_id}, the one the administration chose) while he stands, then the founder
	 * ({@code founder_id}, V124) while he stands, then the member longest in the team, the smaller member number
	 * breaking a tie. ~~The seat, then the longest~~ was the rule of 04.09.2026, under which the founder was only
	 * ever the seat's first holder and was forgotten the moment anybody else was chosen.
	 *
	 * @param excluded an SQL expression naming the one member left out, or {@code null} for nobody
	 */
	static String whoAdministersItBut(String excluded) {
		String out = " and " + excluded + " is distinct from %s.id";

		return " coalesce((select seat.id from standing seat"
				+ " where seat.team_id = t.id and seat.id = t.admin_id" + out.formatted("seat") + "),"
				+ " (select founder.id from standing founder"
				+ " where founder.team_id = t.id and founder.id = t.founder_id" + out.formatted("founder") + "),"
				+ " (select longest.id from standing longest"
				+ " where longest.team_id = t.id" + out.formatted("longest")
				+ " order by longest.season_from, longest.member_number"
				+ " limit 1))";
	}

	/**
	 * ON WHAT GROUND {@code leader} LEADS THE TEAM ALIASED {@code t}, the second line of the column Organizator
	 * (owner, PDL 20.12.2026, R2: „Drugi podred kaže stvarni osnov („000012 · izabran”)”): {@code chosen} where he is
	 * the seat and not the founder, {@code founder} where he is the founder, {@code longest} otherwise, and NULL where
	 * nobody leads, and {@code named} where the job of 1 January filled the seat ({@code admin_named_by_the_turn}, V124).
	 * A founder whom the administration chose again is the founder, since that is what he is.
	 *
	 * @param leader an SQL expression for the key of the member who leads, one of the rule's own answers
	 */
	static String groundOf(String leader) {
		return " case when " + leader + " is null then null"
				+ " when " + leader + " = t.founder_id then 'founder'"
				+ " when " + leader + " = t.admin_id and t.admin_named_by_the_turn then 'named'"
				+ " when " + leader + " = t.admin_id then 'chosen'"
				+ " else 'longest' end";
	}

	/**
	 * WHETHER THIS MEMBER ADMINISTERS THIS TEAM, asked of the two fragments above and of nothing else, so
	 * every door that asks it asks the one rule: {@link TeamWriteApi} for a change and for deleting the team,
	 * and {@link TeamLogoApi} and {@link PhotoApi} for the team's logo. False for a team nobody administers
	 * and for a team that is not there, which is the same 404 to the caller (ADL A8).
	 */
	static boolean administers(JdbcClient db, long me, long team, ZonedDateTime now) {
		return db.sql("with standing as (" + whoStandsInATeam(now) + ")"
						+ " select coalesce(" + WHO_ADMINISTERS_IT + " = ?, false)"
						+ " from team t where t.id = ?")
				.params(me, team)
				.query(Boolean.class)
				.optional()
				.orElse(false);
	}

	private final JdbcClient db;

	private final MemberOfAccount memberOfAccount;

	private final WhatHeMayDo mayHe;

	/** Who may read a hidden profile, asked once per request for the members {@code alsoInTheTeam}
	 *  names (see the note on this class). */
	private final ActiveMemberOrAdministration readers;

	/**
	 * The moment, for one thing only: whether the last season of a membership that ended has
	 * frozen ({@code endedMemberships}; see the note on this class). Off the bean rather than off
	 * {@code ZonedDateTime.now()}, for the reason {@code WhatTimeItIs} gives: both sides of a
	 * freeze have to be measurable on a day that is not 1 January.
	 */
	private final Clock clock;

	TeamApi(JdbcClient db, MemberOfAccount memberOfAccount, WhatHeMayDo mayHe,
			ActiveMemberOrAdministration readers, Clock clock) {
		this.db = db;
		this.memberOfAccount = memberOfAccount;
		this.mayHe = mayHe;
		this.readers = readers;
		this.clock = clock;
	}

	/**
	 * Which circle of the mark is drawn, as three fractions between 0 and 1.
	 *
	 * @param size the diameter, as a fraction of the picture's shorter edge. The
	 *             column is {@code crop_diameter} since V21 and the portal's word
	 *             is {@code size}; see the note on this class for why the answer
	 *             carries the portal's.
	 */
	record Crop(BigDecimal x, BigDecimal y, BigDecimal size) {
	}

	/**
	 * A MEMBER OF THIS TEAM WHOSE OWN RECORD DOES NOT NAME IT TO THE ONE ASKING.
	 *
	 * @param memberNumber who he is, which is how the portal finds him: his record IS on
	 *                     {@code /api/competitors}, with his name and his category, and only
	 *                     its link to this team is withheld there
	 * @param since        the season his membership began in, which is the {@code teamSince}
	 *                     his record would have carried. The team's standing for a season
	 *                     counts him from it and not before, the same as every other member
	 *                     (PDL, 05.09.2026: „tabela i sastav tima citaju inTeamIn")
	 */
	record AlsoInTheTeam(String memberNumber, int since) {
	}

	/**
	 * A MEMBERSHIP OF THIS TEAM THAT HAS ENDED, AND THE SEASONS IT COVERED.
	 *
	 * @param memberNumber who he is, which is how the portal finds his record on
	 *                     {@code /api/competitors}. NULL for an active member who has no member
	 *                     number (V16), because the record has no condition on the number either
	 * @param since        the season the membership began in: V11's {@code season_from}
	 * @param until        the LAST season he is in it: V11's {@code season_to}, inclusive. A member
	 *                     who left inside the window of 2027 has 2027 here, and is in the team for
	 *                     2027 and not for 2028
	 */
	record EndedMembership(String memberNumber, int since, int until) {
	}

	/**
	 * @param logo        where the mark's picture is asked for, or NULL for a team that
	 *                    has none. Null and never the empty string: the portal reads the
	 *                    two as different things ({@code frontend/src/data/types.ts}), and
	 *                    the empty path is an address that would be asked for
	 * @param crop        the square of the mark, or null for a team that has no mark. The
	 *                    other half of {@code logo} and never answered without it
	 * @param smallLogo   the same mark already cut to that circle and small, which is what the
	 *                    circle in the table of teams draws (PDL, 23.10.2026, „umanjenu, već
	 *                    isečenu sliku za kružiće"). Null exactly when {@code logo} is, and
	 *                    built by {@link PhotoApi#addressOfTheSmall} out of the same row
	 * @param alsoInTheTeam the members of this team whose own record on
	 *                    {@code /api/competitors} does not name it to the one asking, in
	 *                    member number order - which since 02.10.2026 is a member who hides
	 *                    his profile, read by somebody who may not read it (a visitor, and
	 *                    since 03.10.2026 a free account and a member whose fee has lapsed), and
	 *                    nobody else. EMPTY, and never absent, for every other reader and every
	 *                    team without such a member: an active member and the administration are
	 *                    told every link on the records themselves, so there is nothing to tell
	 *                    them here. See the
	 *                    note on this class for why this is the other half of one condition
	 *                    rather than a second home
	 * @param endedMemberships the memberships of this team that have ENDED and whose last season
	 *                    has not frozen (1 January at 16:00 of the year after it), of members whose
	 *                    fee is standing: the same to every reader (no record names an ended
	 *                    membership, so there is nothing to tell twice) and EMPTY, never absent,
	 *                    for a team nobody has left, and for one whose leavers' seasons have all
	 *                    frozen. One entry is one membership and not one
	 *                    member, so a member who left and came back stands in it once and on his
	 *                    record, or on {@code alsoInTheTeam}, once. In member number order, then by
	 *                    the season it began in. Since 10.10.2026; see the note on this class for
	 *                    what it carries out, whose words are whose, and why it is not
	 *                    {@code alsoInTheTeam} widened
	 * @param foundedByMe whether the one asking is the member this team's seat names,
	 *                    and ABSENT - not null, and not false - from every answer
	 *                    nobody signed in asked for. False and absent are two
	 *                    different sentences: „you did not found this" and „I do not
	 *                    know who you are", and a visitor must be told the second.
	 *                    <b>It is the SEAT and never the right</b>: the seat may name
	 *                    somebody who no longer administers the team, so a screen
	 *                    asking „may I" reads the field below instead
	 * @param administeredByMe whether the one asking ADMINISTERS this team, which is the
	 *                    whole of the owner's rule of 04.09.2026 worked out here rather
	 *                    than handed over as material: the member the seat names while he
	 *                    is still a standing member of this team, and otherwise the
	 *                    standing member who has been in it longest, the smaller member
	 *                    number breaking a tie. Absent in exactly the same places
	 *                    {@code foundedByMe} is absent and for the same reason, which is
	 *                    the shape the owner asked for by name on 21.09.2026 - „tacno u
	 *                    obliku koji {@code foundedByMe} vec ima". <b>It names nobody</b>:
	 *                    false is „not you" and never „it is him", so a member learns no
	 *                    fact about the team he is not given today and the decision of
	 *                    13.09.2026 is untouched
	 * @param organizerMemberNumber who sits in this team's seat, said in FOUR shapes
	 *                    because the seat has four states and no two of them may read
	 *                    alike. The Java {@code null} is the key ABSENT, which is
	 *                    „I am not telling you" and is what everybody but the
	 *                    administration is answered - a visitor's, a member's own team
	 *                    included, and a signed in moderator who does not hold
	 *                    {@link #OVER_THE_TEAMS}. {@code Optional.of("")} is
	 *                    <b>the EMPTY STRING, „nobody is named to this seat"</b>, and it
	 *                    is read off {@code t.admin_id is null} and off nothing else.
	 *                    {@code Optional.of(number)} is the member who holds it.
	 *                    {@code Optional.empty()} is <b>JSON null, „somebody holds it
	 *                    and he is not a member, so there is no number to give you"</b>;
	 *                    see the note on this class for why that is a state of its own
	 *                    and not a spelling of the empty one
	 * @param leading     who leads it, on what ground and who would after him ({@link Leading}), to the
	 *                    administration alone and absent for everybody else, as the seat is; JSON null where
	 *                    nobody stands in the team to lead it
	 * @param firstSeason the first season the team scores in (V11), to the administration alone, for the second
	 *                    line of the column Tim („boduje od 2027”)
	 */
	/**
	 * WHO LEADS A TEAM AND ON WHAT GROUND, AND WHO WOULD IF HE WENT, as the administration is told it (owner, PDL
	 * 20.12.2026, R2: „Drugi podred kaže stvarni osnov („000012 · izabran”), a prozor izbacivanja imenuje
	 * naslednika”). Worked out by {@link #whoAdministersItBut} and nowhere else, so the table, the windows, the
	 * rights of the team's administrator and the decision about a change all read one answer.
	 *
	 * @param memberNumber     who leads it
	 * @param ground           {@code chosen}, {@code founder} or {@code longest} ({@link #groundOf})
	 * @param nextMemberNumber who would lead it if he went, or null where nobody would and the team goes with him
	 * @param nextGround       the ground the next one would lead on, or null with him
	 */
	record Leading(String memberNumber, String ground, String nextMemberNumber, String nextGround) {

		/** Off the four columns the list reads by name, or nothing where nobody leads the team. */
		static Leading of(java.sql.ResultSet row) throws java.sql.SQLException {
			String leader = row.getString("leader_number");

			return leader == null ? null
					: new Leading(leader, row.getString("leader_ground"), row.getString("next_number"),
							row.getString("next_ground"));
		}
	}

	record Team(long id, String slug, String name, String city, String country, String bio,
			String logo, Crop crop, String smallLogo, List<AlsoInTheTeam> alsoInTheTeam,
			List<EndedMembership> endedMemberships,
			@JsonInclude(JsonInclude.Include.NON_NULL) Boolean foundedByMe,
			@JsonInclude(JsonInclude.Include.NON_NULL) Boolean administeredByMe,
			@JsonInclude(JsonInclude.Include.NON_NULL) Optional<String> organizerMemberNumber,
			@JsonInclude(JsonInclude.Include.NON_NULL) Optional<Leading> leading,
			@JsonInclude(JsonInclude.Include.NON_NULL) Integer firstSeason,
			String link,
			@JsonInclude(JsonInclude.Include.NON_NULL) TranslatedText.Shown bioShown) {
	}

	/**
	 * @param member who the chain worked out is asking, or NULL when nobody is, for the
	 *               reason written on {@code CompetitorApi}: this route is open for
	 *               reading, so an anonymous GET arrives here rather than at a 401
	 */
	@GetMapping("/api/teams")
	ResponseEntity<List<Team>> teams(@AuthenticationPrincipal WhoIsAsking.Member member,
			@RequestParam(name = TranslatedText.THE_LANGUAGE_ASKED_FOR, required = false) String lang) {
		/* A LANGUAGE ASKED FOR is a language tag or it is refused with 400 and no body, as `PageApi` refuses it.
		   Asked, every team says what that reader is shown of its description (`bioShown`); `bio` stays as it was
		   written, because it is what the team's own form edits (owner, PDL P18, 25.11.2026). */
		if (TranslatedText.isMalformed(lang)) {
			return ResponseEntity.badRequest().build();
		}

		WhatIsTranslated bio = WhatIsTranslated.TEAM_BIO;

		/* The caller as a MEMBER, which an account that does not race does not have:
		   a signed in moderator founded no team, so nothing on the seat below is his.

		   THAT USED TO READ „and is answered exactly what a visitor is", AND SINCE THE
		   LINE BELOW IT IS NO LONGER TRUE OF EVERY MODERATOR. It is still true of one
		   who does not hold the right over the teams, which is what
		   `anAccountThatRacesForNobodyIsAnsweredWhatAVisitorIs` holds - and that case
		   now says out loud which of the two it is measuring. */
		Long me = member == null ? null : memberOfAccount.competitorId(member.account());

		/* AND WHETHER HE IS THE ADMINISTRATION, which is a second question and none of
		   the first. It is asked of the ACCOUNT and never of the member: a moderator who
		   does not race has no member at all (V23, owner 14.09.2026), so reading it off
		   `me` would refuse the ordinary case outright - the superadmin races for nobody.

		   `member != null` IS NOT A NICETY, and it is the whole of what stands between a
		   visitor and a 500. This route hands `member` straight to
		   `WhatHeMayDo.may(WhoIsAsking.Member, String)`, the overload written for exactly
		   this shape of caller - open to everybody, asking "may he" of whoever there is.
		   That overload's own safety note assumes a route that needs a right is one
		   `ApiSecurity` has already shut to anybody not signed in; this route stands on
		   READ_BY_ANYBODY, where that is false, so the assumption has to be made true by
		   hand. Taken away, a null `member` would reach `rightsOf` and fail on
		   `asking.role()` - a `NullPointerException` rather than the
		   `ClassCastException` the single-argument overload throws on the same visitor -
		   but he is answered 500 either way. What holds the guard is not this comment:
		   `nobodyHasToSignInToSeeTheTeams` asks for 200 without a cookie and
		   `theVisitorsAnswerHasNotMoved` compares the visitor's answer byte for byte, so
		   taking the guard away fails both. */
		boolean administration = member != null && mayHe.may(member, OVER_THE_TEAMS);

		/* AND WHETHER HE MAY READ A HIDDEN PROFILE, which is a third question and the one
		   `CompetitorApi` asks of a hidden member's record. It is answered by
		   `ActiveMemberOrAdministration`, the same class and so the same answer as there: an
		   active member and the administration read it, and a visitor, a free account and a member
		   whose fee has lapsed do not (PDL P23, 03.10.2026, „Skrivanje deluje prema svakome ko
		   nije aktivan član ni administracija,
		   nikad prema aktivnom članu"). Asked here in the SAME words as on the record,
		   because a reader the record answers the link to must not be told it again on the team,
		   and one the record withholds it from must be: the two doors would otherwise name one link
		   twice, or none. A visitor arrives as a null `member` and the class answers him no.

		   THE CLOCK IS READ ONCE, HERE, for this door and for every condition on the fee and the
		   season below it. */
		ZonedDateTime now = clock.instant().atZone(SeasonClock.ZONE);
		boolean readsHiddenProfiles = readers.includes(member, now);

		/* THE MEMBERS OF EACH TEAM WHOSE OWN RECORD DOES NOT NAME IT TO THIS CALLER, and only
		   those. PDL, odeljak 16, [ODLUKA 27.09.2026, owner]: the link leaves a hidden member's
		   record for a reader who may not read a hidden profile - and „mozda on sakrije profil, ali ako je deo
		   tima, njegovo ime se vidi u timu i bodovi koje je doneo". So the team says what the
		   record no longer does.

		   THE ROWS ARE `CompetitorApi`'S AND THE CONDITION IS ITS OWN, TURNED OVER. The rows are
		   the ones that resource's list joins - the membership that has not ended, of a member
		   whose fee is standing - and of them it answers the link on the record exactly where
		   `THE_PROFILE_IS_OPEN_TO_THE_CALLER` holds. Here it is asked with `not`, so for every
		   caller each such membership lands on exactly one of the two doors: on the record, or
		   here. The condition is one text and cannot drift; the two clauses about the rows are
		   written in both places, and what holds them together is not this note but
		   `TeamApiTest.theTwoDoorsNameEveryStandingMembershipOnceToEveryCaller`, which asks both
		   resources for every kind of caller and requires every standing membership in the
		   database to be named once.

		   NO MEMBER NUMBER CONDITION, ON PURPOSE: `CompetitorApi` has none either, so a row the
		   record would carry is a row this would carry, number or no number.

		   A SECOND STATEMENT AND NOT A SUBQUERY of the one below, because the answer is a list
		   per team and a typed one. The two are not read under one snapshot, and that is not a
		   gap this could close: the two doors are two requests anyway, and what keeps them in
		   step is the condition, not a moment. */
		Map<Long, List<AlsoInTheTeam>> alsoIn = db.sql(
						"select m.team_id, c.member_number, m.season_from"
						+ " from team_membership m"
						+ " join competitor c on c.id = m.competitor_id"
						+ " where m.season_to is null and " + AMemberIsActive.of("c.id", now)
						+ " and not " + CompetitorApi.THE_PROFILE_IS_OPEN_TO_THE_CALLER
						+ " order by c.member_number, c.id")
				.param("readsHiddenProfiles", readsHiddenProfiles)
				.query((row, one) -> Map.entry(row.getLong(1),
						new AlsoInTheTeam(row.getString(2), row.getInt(3))))
				.list().stream()
				.collect(Collectors.groupingBy(Map.Entry::getKey,
						Collectors.mapping(Map.Entry::getValue, Collectors.toList())));

		/* THE MEMBERSHIPS THAT HAVE ENDED, for every reader alike, and the third door a membership can
		   be named on. `season_to` is V11's „the last season he is in it", and `TeamWriteApi.leave`
		   writes it as the season being run, so a row with one is a member who left and is in this
		   team for the season it names. The rows that have not ended are the other two doors' - the
		   record, and `alsoIn` above - and a membership of an active member is named on exactly one of
		   the three, to every caller, until the last season of one that has ended freezes, and on none
		   after that. That is what
		   `ATeamNamesWhoLeftItForTheSeasonTheyLeftInTest.theThreeDoorsNameEveryMembershipOfAnActiveMemberOnceToEveryCaller`
		   asks of the whole database for every kind of reader, at the moments around each freeze.

		   AND ONLY WHILE THE LAST SEASON OF THE MEMBERSHIP HAS NOT FROZEN, which is the owner's choice of
		   10.10.2026 between three offered outcomes (PDL, [ODLUKA 10.10.2026, vlasnik, izabrao između
		   ponuđenih, uz moju preporuku]; the wording is the journal's and not his sentence): „dok sezona
		   izlaska teče i dok njen zbir računa ekran, tim ga broji i javno imenuje". A season freezes on 1
		   January at 16:00 of the year after it, and from then its table is read off a snapshot, so the
		   team names him no more. Refused, with the cost put to him: forever and for every season
		   („istorija timova svakog člana trajno javna"), and forever for the season of the exit only.
		   `until` is the season that is asked about, and nothing else is: not the season being run, which
		   would let him go at midnight, sixteen hours before the table freezes, and not the season the
		   membership began in. The question is put to `SeasonClock.isFrozen` AFTER the read and is not
		   written into the SQL, because `SeasonClock` is the one home of that moment (a boundary written
		   twice is two homes for it, as its own notes say of the others) and the rows are few. The moment
		   is read once for the request, so one answer is never half before the turn and half after it.

		   `season_to` IS READ AS AN `Integer` AND NOT WITH `getInt`: `getInt` reads a SQL NULL as 0, and 0
		   is a season that froze long ago, so a row the condition on `season_to` let through by mistake
		   would be dropped by the freeze below in silence, and that condition would have no case that sees
		   it go (measured: with `getInt` the mutation that drops it survived the whole of the new class).
		   As an `Integer` it is a NullPointerException the first time one gets through, and the cases see
		   that.

		   NO CONDITION ABOUT WHO IS ASKING, which is what tells it from `alsoIn`. That one is turned
		   over by the rule about a hidden profile because the record carries the link for the readers
		   who may read one; no record carries an ended membership, so there is nothing to be told
		   twice, and a hidden member who left is named to everybody, as a hidden member who stays is
		   named to the readers whose record cannot (PDL, odeljak 16, [ODLUKA 27.09.2026, owner]).

		   THE FEE IS STANDING, the condition the record and `alsoIn` end on and the one the note on this
		   class quotes („filtered to the members whose fee is standing"): a member who has not paid is
		   not on the public list of members (PDL P11). It is asked through `AMemberIsActive` as the other
		   statements of this class ask it, at the one reading of the clock this route takes; until AF-1
		   (PDL: „Zastavica „aktivan" prestaje da bude podatak i postaje izvedena") all of them read the
		   flag `c.active`, and AF-1 rewrote them together.

		   NO MEMBER NUMBER CONDITION, ON PURPOSE, for `alsoIn`'s reason: the record has none either, so a
		   membership of an active member is named whether or not he has a number.

		   ORDERED by member number, then by key, then by the season it began in, so two memberships of
		   one member in one team come out in the order he had them, and the answer does not depend on
		   the order the rows were written in. */
		Map<Long, List<EndedMembership>> ended = db.sql(
						"select m.team_id, c.member_number, m.season_from, m.season_to"
						+ " from team_membership m"
						+ " join competitor c on c.id = m.competitor_id"
						+ " where m.season_to is not null and " + AMemberIsActive.of("c.id", now)
						+ " order by c.member_number, c.id, m.season_from")
				.query((row, one) -> Map.entry(row.getLong(1),
						new EndedMembership(row.getString(2), row.getInt(3), row.getObject(4, Integer.class))))
				.list().stream()
				.filter(one -> !SeasonClock.isFrozen(one.getValue().until(), now))
				.collect(Collectors.groupingBy(Map.Entry::getKey,
						Collectors.mapping(Map.Entry::getValue, Collectors.toList())));

		return ResponseEntity.ok(db.sql(
						/* WHO IS A STANDING MEMBER OF WHICH TEAM, WRITTEN ONCE BECAUSE THE RULE
						   BELOW ASKS IT TWICE. Owner, PDL „Inkrement 133", 04.09.2026, „Administrator
						   tima je onaj ko je tim osnovao" (organizerMemberNumber): kad se mesto
						   isprazni, po podrazumevanom ga preuzima clan koji je najduze u timu - asks
						   the same question of the man in the seat and of everybody who might take it
						   from him, and a condition written twice is a condition that drifts on one of
						   the two days it is edited. THIS IS THE ONLY PLACE THIS STATEMENT READS THE
						   ROSTER, and it is read as a condition: nothing off it reaches the answer.
						   The two rosters that do reach it are `alsoIn` and `ended` above, different
						   sets asked by different rules, and the notes there say which.

						   THE MEMBERSHIP THAT HAS NOT ENDED, and never a membership that has.
						   V11 writes `season_to` as „the last season he is in it, or empty while
						   he still is", so a row with one is somebody who LEFT, and PDL P13, „Isto
						   kao kad je otisao" says what that does to the seat in as many words: a
						   departed administrator's title passes on the same as if he had left on
						   his own.

						   AND THE SEASON IS NOT ASKED ABOUT AT ALL, which is a decision and not an
						   omission. PDL „Inkrement 133", 05.09.2026, „Nema tim se cita sa zapisa
						   (teamId), ne po sezoni", with the boundary drawn in both directions and a named
						   case on each side. It has teeth here rather than being a nicety:
						   `team_membership_season_from_not_before_the_league` (V11) refuses
						   anything before 2027, so on any day of 2026 a condition written
						   `season_from <= <this year>` answers FALSE to every member of every team
						   in the league, and nothing but a case about a future membership would
						   say so.

						   AND THE FEE, WHICH IS THE OWNER'S RULE OF 19.09.2026 ARRIVING HERE:
						   PDL P13, 19.09.2026, „Clan kome je istekla clanarina dopire samo do strane
						   za obnovu": every action for him is refused. Administering a team is such
						   an action. It is also what
						   `/api/competitors` already does to the roster `teamAdmin.ts` read this
						   rule off, so the server and the screen agree rather than differing by a
						   condition.

						   AND A MEMBER NUMBER, WHICH IS THE RULE'S OWN WORD: the tie is broken by
						   „manji broj clana", and a row with no number has no place in that order.
						   `competitor.member_number` is nullable since V16 - „a row in `competitor`
						   is a PERSON WHO REGISTERED. A MEMBER is a row whose `member_number` is
						   there" - and nothing ties that column to being active, so the two conditions
						   are independent and the fixture holds a row that satisfies one and not
						   the other. */
						"with standing as (" + whoStandsInATeam(now) + ")"
						+ " select t.id, t.slug, t.name,"
						/* The town in the two shapes V11 allows, and the country off whichever
						   of them the team used. The same three columns and the same coalesce as
						   on a member, because it is the same fact about a different thing. */
						+ " coalesce(town.name, t.city) as city,"
						+ " coalesce(town_country.code, typed_country.code) as country,"
						+ " t.bio,"
						/* AND THE MARK AND ITS SQUARE, WHICH ARE ONE FACT AND ARE ASKED FOR IN
						   ONE BREATH. The digest is what the picture is asked for BY (PhotoApi,
						   ADL A60) and never `mark.id`, which is countable. `crop_diameter` and
						   not `crop_side`: V21 renamed it when the three became fractions. All
						   four come off the same joined row, so there is no arrangement of the
						   data in which one of them is there and the others are not. */
						+ " mark.digest, mark.crop_x, mark.crop_y, mark.crop_diameter,"
						/* AND WHETHER THE ONE ASKING IS THE MEMBER THIS SEAT NAMES.
						   Written as two questions and not one, because `t.admin_id = :me`
						   alone is NULL for two different reasons - nobody is asking, and
						   nobody is named to the seat - and those are the two sentences this
						   field exists to keep apart. The outer `case` answers the visitor
						   with null, which `@JsonInclude` leaves out; the `coalesce` answers
						   a signed in member `false` for a team whose seat names nobody.

						   `t.admin_id` and never the member number: the number is what must
						   not leave (see the note on this class), and comparing keys means
						   this query never reads one.

						   CAST ON THE FIRST ONE, and it is a requirement rather than a
						   flourish: the other mention sits beside `t.admin_id` and takes its
						   type from it, but `? is null` stands alone and PostgreSQL refuses
						   the statement outright - „could not determine data type of
						   parameter $1" - rather than guessing. */
						+ " case when cast(:me as bigint) is null then null"
						+ "      else coalesce(t.admin_id = :me, false) end as founded_by_me,"
						/* AND WHETHER THE ONE ASKING ADMINISTERS IT, WHICH IS A DIFFERENT QUESTION
						   AND THE ONE EVERY SCREEN WAS REALLY ASKING. The line above is the SEAT;
						   this is the RIGHT, and the two disagree in both directions. The seat may
						   name a member whose fee has lapsed and who has left the team, and it may
						   be empty over a team somebody has administered for four seasons.

						   THE OWNER'S SENTENCE, IN THE ORDER HE WROTE IT, so that a reader can hold
						   the two side by side without decoding anything: „Administrator tima je
						   onaj ko je tim osnovao. Kad se mesto isprazni, po podrazumevanom ga
						   preuzima clan koji je najduze u timu, dakle najraniji `teamSince`, a kod
						   izjednacenja manji broj clana." The first subquery is the first sentence
						   and the second is the second, both over `standing` and therefore over one
						   definition of „in the team".

						   „KAD SE MESTO ISPRAZNI" IS NOT ONLY `admin_id is null`, and that is read
						   off the portal rather than decided here. `frontend/src/data/teamAdmin.ts`
						   has said since it was written that it is „the founder only while they are
						   still in it. The seat is who founded the team and never changes; being its
						   administrator does", and PDL „Inkrement 133", „Administrator tima je onaj ko
						   je tim osnovao" and PDL P13, „Isto kao kad je otisao" say the same from the
						   owner's side - the title passes when the administrator leaves or stops
						   paying, whatever the column still holds. A seat naming somebody who is not
						   in `standing` for THIS team simply misses the first subquery, so there is
						   no second condition to keep in step with the first.

						   THE ORDER IS `season_from` THEN `member_number`, AND THE SECOND IS NOT
						   DECORATION: two members who joined in the same season is the ordinary case
						   after a team is founded, and without it the answer would be whichever row
						   PostgreSQL happened to return. `nulls last` never comes into it because
						   `standing` has no row without a number.

						   AND THE COMPARISON IS WITH THE CALLER'S KEY, exactly as the line above,
						   so that this query reads a member number to ORDER BY and never to answer
						   with. The outer `coalesce` is the team nobody administers at all - an
						   empty seat over a team with no standing member - which is FALSE and never
						   null: null would take the key out and tell a signed in member what only a
						   visitor is told. */
						+ " case when cast(:me as bigint) is null then null"
						+ "      else coalesce(:me = " + WHO_ADMINISTERS_IT + ", false)"
						+ "      end as administered_by_me,"
						/* AND WHO SITS IN THE SEAT, WHICH IS A FACT ABOUT THE TEAM AND NOT
						   ABOUT THE CALLER - the whole difference between this field and the
						   one above it. That one is the caller's own fact; this is a fact about
						   everybody, answered to the few who may read it. Written as
						   `t.admin_id = :me` it would hand the administration its own team and
						   nothing else, which is the shape a copy of the line above produces
						   and `theAdministrationIsToldWhoSitsInEverySeat` refuses.

						   THE EMPTY STRING IS READ OFF `t.admin_id` AND OFF NOTHING ELSE, which
						   is the correction of 21.09.2026 and the reason there is a `case` here
						   at all rather than a `coalesce`. Written `coalesce(seat.member_number,
						   '')` the empty string answered TWO different facts - „nobody sits
						   here" and „somebody sits here who has no member number" - and
						   `member_number` has been nullable since V16, which names the trap in
						   as many words: „a row in `competitor` is a PERSON WHO REGISTERED. A
						   MEMBER is a row whose `member_number` is there." So the empty string
						   is the seat naming nobody, and a seat held by somebody with no number
						   comes out of here NULL, which is its own sentence one line down.

						   AND THE CALLER IS NOT ASKED ABOUT HERE, which is the other half of
						   the same correction. `:administration` used to wrap this case, and
						   then „not for you" and „no number to give you" were both SQL null and
						   the mapper could not tell them apart. One guard, in one place, and it
						   is the place that can say all four things; a second guard here would
						   be one no mutation can reach, because the mapper would go on hiding
						   the field after it was taken away. */
						+ " case when t.admin_id is null then ''"
						+ "      else seat.member_number end as organizer_member_number,"
						/* THE TEAM'S OWN PAGE, read by name and placed last so that no position
						   above it moves (PDL P13, 11.08.2026: „opis (ograniceni unos) i neobavezni
						   link"; drawn on the team's page since 23.11.2026). */
						+ " t.link,"
						/* WHO LEADS THE TEAM, ON WHAT GROUND, AND WHO WOULD IF HE WENT, by the one rule (owner, PDL
						   20.12.2026, R2: „Isti obračun važi u tabeli, prozorima, pravima organizatora i obradi izmena”),
						   read by name and answered to the administration alone (`leading`, below). Placed after the
						   link, so the translated columns that follow are read from 20 on. */
						+ " (select c.member_number from competitor c where c.id = " + WHO_ADMINISTERS_IT + ")"
						+ "     as leader_number,"
						+ groundOf(WHO_ADMINISTERS_IT) + " as leader_ground,"
						+ " (select c.member_number from competitor c where c.id = "
						+ whoAdministersItBut(WHO_ADMINISTERS_IT) + ") as next_number,"
						+ groundOf(whoAdministersItBut(WHO_ADMINISTERS_IT)) + " as next_ground,"
						/* AND THE FIRST SEASON IT SCORES IN (V11, „Obracun bodova tima pocinje 1. januara naredne sezone"),
						   the second line of the column Tim („boduje od 2027”), to the administration alone as well. */
						+ " t.first_season"
						+ (lang == null ? "" : ", " + bio.joinedColumns())
						+ " from team t"
						+ " left join place town on town.id = t.place_id"
						+ " left join country town_country on town_country.id = town.country_id"
						+ " left join country typed_country on typed_country.id = t.country_id"
						/* Left, because a team with no mark is an ordinary team and not a team
						   missing from the list. */
						+ " left join photo mark on mark.id = t.logo_id"
						/* AND THE MEMBER IN THE SEAT, LEFT FOR THE SAME REASON: V11 made
						   `admin_id` nullable on purpose - „It EMPTIES rather than blocking
						   anything: when the seat is vacant the portal reads the member who
						   has been in the team longest, and that is a query, not a column. So
						   this says who was NAMED, and nothing here pretends it is always
						   somebody" - so a team whose seat names nobody is an ordinary team.
						   `competitor.id` is the primary key, so this joins at most one row and
						   a team still comes back once, which is what
						   `aTeamComesBackOnceHoweverManyMembersItHas` measures.

						   THIS IS THE ONE JOIN IN THE BODY OF THIS QUERY THAT REACHES A MEMBER,
						   and nothing but `member_number` is read off it. What stood here also
						   said „the roster is still not joined", and since 21.09.2026 that is
						   true of the FROM clause and not of the statement: `standing`, above,
						   reads `team_membership` for the rule the field two lines up answers.
						   Who is IN a team remains /api/competitors' answer for every link that
						   resource gives this caller, and `alsoInTheTeam` is the rest of it and
						   nothing more - a sentence about what LEAVES, held over the whole text by
						   `noMemberNumberLeavesTheServer`. */
						+ " left join competitor seat on seat.id = t.admin_id"
						+ (lang == null ? "" : bio.joinedOver("t"))
						/* NOTHING IS JOINED TO `team_membership` IN THIS FROM CLAUSE, and that is
						   the shape of the answer rather than a rule about the table: a join here
						   would give a team as many rows as it has members, which is what
						   `aTeamComesBackOnceHoweverManyMembersItHas` refuses. The rule above
						   reaches the same table through scalar subqueries, which answer one value
						   per team however many members it has. */
						+ " order by t.name, t.id")
				.params(lang == null ? Map.<String, Object>of() : Map.<String, Object>of("language", lang))
				.param("me", me)
				.query((row, one) -> {
					/* Exact decimal all the way out, never a double. V21 chose `numeric(9, 8)`
					   for this and said why: the rule is about the exact boundaries 0 and 1, and
					   a binary fraction cannot be trusted at one. Reading it as a double here
					   would undo that on the way to the answer. */
					/* Every column of `photo` is NOT NULL, so each of these two is null
					   exactly when no picture joined, which is a team with no mark. They are
					   read side by side rather than one from the other so that the answer says
					   what the row says: a mark and its square go out together or neither
					   does, which is what `aTeamAnswersWithBothHalvesOfItsMarkOrNeither`
					   requires of every record. */
					String mark = row.getString(7);
					BigDecimal across = row.getBigDecimal(8);

					/* THE ONE GUARD OVER THE SEAT, AND THE ONLY PLACE THAT CAN SAY ALL FOUR
					   THINGS. `null` is the key gone, which is „I am not telling you";
					   `Optional.empty()` is the key carrying JSON null, which is „somebody
					   holds this seat and he is not a member". The query cannot tell those two
					   apart - both are SQL null - so the question „may he read this" is asked
					   HERE and nowhere else, off the boolean that already answered it.

					   `@JsonInclude(NON_NULL)` on an `Optional` is what makes the two spellings
					   two shapes, and it is MEASURED rather than trusted:
					   `theFourStatesOfTheSeatAreFourDifferentShapes` reads them off the wire.
					   Jackson 3 carries the Optional itself (3.1.4; the jdk8 types stopped
					   being a module of their own), so there is nothing to register. */
					Optional<String> inTheSeat =
							administration ? Optional.ofNullable(row.getString(13)) : null;

					return new Team(row.getLong(1), row.getString(2), row.getString(3),
							row.getString(4), row.getString(5), row.getString(6),
							/* The digest and never the key, and never the empty path for a team
							   that has none: an empty path is an address a browser would ask
							   for. */
							mark == null ? null : A_PICTURE_IS_ASKED_FOR_AT + mark,
							across == null ? null
									: new Crop(across, row.getBigDecimal(9), row.getBigDecimal(10)),
							mark == null ? null
									: PhotoApi.addressOfTheSmall(mark, across, row.getBigDecimal(9),
											row.getBigDecimal(10)),
							/* An empty list for a team none of whose members the records leave
							   out, and never null: „nobody is left out" is the answer, and a key
							   carrying null would be a fifth shape for one sentence. */
							alsoIn.getOrDefault(row.getLong(1), List.of()),
							/* And the same for the members who left: empty for a team nobody has
							   left, and never null, for the same reason. */
							ended.getOrDefault(row.getLong(1), List.of()),
							/* BOTH READ AS `Boolean` AND NEVER AS `boolean`, because the null the
							   query answers a visitor with is the whole of „I do not know who you
							   are": read as a primitive it would arrive false, which is the
							   sentence „you do not administer this" told to somebody who was never
							   asked about. */
							row.getObject(11, Boolean.class), row.getObject(12, Boolean.class),
							inTheSeat,
							administration ? Optional.ofNullable(Leading.of(row)) : null,
							administration ? Integer.valueOf(row.getInt("first_season")) : null,
							row.getString("link"),
							TranslatedText.read(row, 20, row.getString(6), lang));
				})
				.list());
	}
}
