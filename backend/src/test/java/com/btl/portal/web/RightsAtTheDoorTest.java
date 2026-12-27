package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.access.WebInvocationPrivilegeEvaluator;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.HandlerExecutionChain;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.condition.PathPatternsRequestCondition;
import org.springframework.web.util.ServletRequestPathUtils;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.lang.annotation.Annotation;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * WHO MAY, and what somebody who may not is told.
 *
 * <p>The owner, 13.09.2026: "superadmin odmah, moderator po privilegiji". Three
 * sentences come out of that and each is a case here: the superadmin passes with
 * nothing ticked, a moderator passes exactly where a box has been ticked for him, and
 * what he has no box for is REFUSED rather than queued - the queues are for what
 * members send in, not for what a moderator does.
 *
 * <p>And the refusal is <b>404</b>, decided by the owner the same day: a deep link held
 * by somebody without the right already lands him on the front page, the administration
 * draws no screen he may not open, so the server must not be the one place that says the
 * address is there.
 *
 * <p><b>TWO routes, asking for DIFFERENT rights, and that is not decoration.</b> With
 * one guarded route in the whole suite, "the right this route asks for" and "the only
 * right there is" are the same string, and a door reading a FIXED code passed every case
 * in this file on 13.09.2026. Two rights held by two moderators cross, so no constant
 * can satisfy both.
 *
 * <p>Both routes are registered for this test and nowhere else, the way
 * {@code ApiSecurityTest} registers one with a variable in it. This increment adds no
 * resource and no writing of any kind.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, ProbeRoutes.class})
@Transactional
class RightsAtTheDoorTest {

	/**
	 * ROUTES THE PORTAL ANSWERS WITHOUT ASKING FOR A RIGHT, wherever they are.
	 *
	 * <p>Each one a decision somebody made out loud. {@code /api/me} says who the portal
	 * thinks is asking and is meaningless to anybody it is not about; signing in and signing
	 * out are open by necessity and {@code ApiSecurity} says why beside each of them;
	 * {@code /error} is the error document itself, reached by the container when something
	 * has already gone wrong, and a portal that asked for a right before it could report an
	 * error would have nothing to report it with.
	 *
	 * <p><b>And {@code /api/comments} is the fourth, arriving on 13.09.2026 exactly the way
	 * the last paragraph of this note says a fourth would.</b> It is the first route of this
	 * portal that is neither public nor administrative. „Komentare vide samo prijavljeni
	 * clanovi BTL. Drugim (posetiocima) se ne prikazuju" (owner, 11.08.2026), so it is not on
	 * {@code READ_BY_ANYBODY} and the chain answers a visitor 401; and reading a comment is
	 * not a moderator's action, so there is no box to tick for it. <b>Until 03.10.2026 that also
	 * meant EVERY signed in account read it, a plain competitor included, and that half of the
	 * sentence is gone:</b> the owner narrowed it by a choice between offered outcomes that PDL
	 * records as „Komentare vide aktivni članovi i administracija, isto kao najava dolaska"
	 * (PDL P6, 03.10.2026), which is a fact about the member's fee and about the role, not a
	 * box, so the controller asks it ({@code ActiveMemberOrAdministration}) and answers anybody
	 * else signed in 404, the way {@code /api/attendance} below it has since the same day. The
	 * name stays on this list for the same reason that one does: this snapshot says that the DOOR
	 * asks for no right, and the floor under it compares EXACTLY, so the route could only leave
	 * it by being decided at the door or by being opened to a visitor, and it is neither.
	 * What holds the other halves - that a visitor really is refused, and that an account that is
	 * neither an active member nor the administration is told the address is not there - is
	 * {@code CommentApiTest}, because this file measures what a route DECLARES and not what
	 * the chain in front of it does.
	 *
	 * <p><b>And {@code /api/attendance} joins it, closed toward a visitor the identical way.</b>
	 * It is neither public nor administrative either: „Tu listu ko je prijavljen takođe vide
	 * samo ulogovani članovi" (owner, 11.08.2026), so it is absent from {@code READ_BY_ANYBODY}
	 * and a visitor is refused before this door is ever asked; and reading who is going is not
	 * a moderator's action, so there is no box to tick for it. <b>Since 03.10.2026 „every signed
	 * in account reads it" is not true of it, the way it is not true of {@code /api/inbox}:</b>
	 * the owner narrowed it, by a choice between offered outcomes that PDL records as „aktivni
	 * članovi (važeća članarina), a spisak vidi i administracija", which is a fact about the
	 * member's fee and about the role, not a box, so the controller asks it
	 * ({@code ActiveMemberOrAdministration}) and answers anybody else signed in 404. {@code AttendanceApiTest} holds both halves, because this file only
	 * measures what a route DECLARES.
	 *
	 * <p><b>AND {@code /api/verification} IS THE SIXTH, AND IT IS HERE FOR A REASON
	 * NEITHER OF THE OTHER TWO HAS: THE PRIVILEGE IS DECIDED BY THE ROW AND NOT BY THE
	 * ROUTE.</b> {@link RightIsNeeded} names ONE code, and the verification screen has FIVE
	 * queues worked in three sections (PDL P28a; V138). The question that
	 * resource answers is not „may he" but „which of them may he", because a moderator
	 * holding {@code entity:events} and nothing else must be served the results and the comments and must not
	 * learn that a payments queue exists (owner, 30.07.2026, PDL P28a,
	 * 30.07.2026, „Moderator vidi samo redove i entitete": „Ne skriva se samo ekran nego i saznanje
	 * da ekran postoji"). One code written on the route could only be one of the three, so it would
	 * shut the route to the other two moderators or open every queue to any one of them.
	 *
	 * <p><b>Which means this floor stops asserting anything about that address, and the
	 * two guards it would have given it are owed elsewhere.</b> Said plainly because a
	 * name on this list reads as „every signed in account reads it" and for this one that
	 * is FALSE: a competitor is refused, and so is a moderator with no queue ticked. What
	 * holds that is {@code VerificationApiTest}, which asks as a competitor and demands
	 * 404, and {@code RightsOverRealHttpTest.theQueueSaysNothingToSomebodyWithNoQueueOfHisOwn},
	 * which compares his refusal with the answer to an address that does not exist, byte
	 * for byte, off a socket - the only place the container's ERROR dispatch runs.
	 *
	 * <p><b>AND {@code /api/registration} IS THE SEVENTH, AND IT IS THE FIRST ON THIS LIST
	 * THAT MAKES SOMETHING.</b> Signing in and signing out are open by necessity and
	 * neither creates a person; registering does, and it is open for the same shape of
	 * reason - nobody can be asked to be a member in order to become one, and PDL says
	 * there is no other door („Registracija se radi iskljucivo na sajtu. Niko ne moze
	 * tehnicki da se registruje mimo sistema"). It carries no right because there is no box
	 * anybody could tick that would let a visitor in; {@code ApiSecurity} opens it by name
	 * beside the other two, with the reason written there, and with what is NOT in front of
	 * it written there too.
	 *
	 * <p><b>AND {@code /api/inbox} IS THE EIGHTH, AND LIKE {@code /api/verification} IT
	 * MAKES THIS FLOOR ASSERT LESS THAN ITS NAME SUGGESTS.</b> A message may be private to
	 * one member (V13: „empty means everybody", so a named addressee means somebody in
	 * particular), so it is absent from {@code READ_BY_ANYBODY} and a visitor is refused
	 * before this door runs at all. But like {@code /api/comments} since 03.10.2026,
	 * „every signed in account reads it" is not quite true here either: an account naming no member - a
	 * moderator who does not race - is refused 404
	 * by the controller itself, the identical shape {@code /api/verification} already has
	 * for a moderator with no queue ticked. There is no box to tick for having an inbox at
	 * all; it is not a privilege a superadmin grants, it is a consequence of being a member,
	 * so the check lives in {@code InboxApi} (through {@code MemberOfAccount}) rather than
	 * behind {@link RightIsNeeded}. {@code InboxApiTest} holds both halves: a visitor is
	 * refused, and so is a signed in account with no member behind it.
	 *
	 * <p><b>{@code /api/me/notifications} WAS THE NINTH UNTIL 29.09.2026, AND IT IS GONE
	 * RATHER THAN MOVED.</b> It answered a member his own six switches over the bell's mail,
	 * and the owner decided that day that the six social notices travel the portal inbox and
	 * nothing else („da funkcionise samo kao poruke u inbox portala"), so there is no mail to
	 * switch on. V48 drops the table and both routes left with it. Named here rather than
	 * quietly deleted, because the shape it stood for - personal to a member, closed by
	 * {@code MemberOfAccount} rather than by a right - is still the shape {@code /api/inbox}
	 * has, and a reader who finds it missing should find out why here.
	 *
	 * <p><b>This list is not about {@code /api}, and that is the correction of 13.09.2026.</b>
	 * It said {@code /api/} once, and a review measured what that was worth: a
	 * {@code @GetMapping("/cenovnik")} written without the annotation answered 200 to
	 * somebody who is not signed in at all, and the whole suite stayed green. One character
	 * outside {@code /api} there is no interceptor, no chain that asks for a session and no
	 * floor - so the floor now looks at everything the portal's controllers map, and
	 * anything meant to answer without a right is named here with its reason.
	 *
	 * <p><b>AND {@code /api/me/applications} IS THE EIGHTH, CLOSED TOWARD A VISITOR THE WAY
	 * {@code /api/comments} IS.</b> ADL P-javno keeps it off
	 * {@code READ_BY_ANYBODY} - it answers nobody but the one competitor it is about, so a
	 * visitor is refused 401 before this door is ever asked - and reading what you yourself
	 * are waiting on is not a moderator's action, so there is no box to tick for it and
	 * every signed in account reads it, a plain competitor included.
	 * {@code MyApplicationsApiTest} holds the other half, that a visitor really is refused,
	 * because this file only measures what a route DECLARES.
	 *
	 * <p><b>AND B66 ADDS FOUR MORE, EACH OPEN FOR THE IDENTICAL REASON
	 * {@code /api/registration} IS.</b> {@code /api/email-confirmation} and
	 * {@code /api/password-reset} ask for a 256 bit token out of a link in a message, never
	 * for a session; {@code /api/email-confirmation/resend} and
	 * {@code /api/password-reset/request} ask only for an address, from somebody who is, by
	 * construction, not signed in - a member who could sign in would not be confirming his
	 * address or resetting a password he has forgotten. There is no box anybody could tick
	 * that would let such a person in, which is the same sentence written above about
	 * registering, and {@code ApiSecurity} opens all four by name with the reason written
	 * there.
	 *
	 * <p><b>AND B77 ADDS ONE, WHICH IS THE FIRST ROUTE A MEMBER WRITES AT A SUB-PATH.</b>
	 * {@code PUT /api/pairs/{id}} is somebody answering a question that was put to HIM, and
	 * there is no box anybody could tick that would open it: pairing up is what every member
	 * may do, which is the sentence {@code /api/comments} and {@code /api/me/applications} are
	 * on this list for. <b>What stands in place of a right is the invitation itself.</b> A
	 * {@code pair_invite} names the one person who may answer it, so the thing that protects
	 * this address is not a privilege somebody holds but the row's own {@code to_id}:
	 * {@code PairWriteApi} asks for the question AND its addressee in one statement, and
	 * {@code PairWriteApiTest} measures that a question belonging to somebody else answers
	 * exactly what a question that does not exist answers. The path cannot go on
	 * {@link ApiSecurity#READ_BY_ANYBODY} instead, because that list GRANTS reading to a
	 * visitor and nothing at this address may be read at all - {@code /api/pairs} is on it and
	 * this is a different path.
	 *
	 * <p><b>AND B77's OTHER HALF, {@code POST /api/pairs}, WHICH NOBODY HAD TO NAME UNTIL
	 * 19.09.2026 BECAUSE THE FLOOR THREW IT AWAY BY ADDRESS.</b> Putting the question is the
	 * same sentence as answering it - „pairing up is what every member may do" - and it is
	 * guarded by the same thing, the row rather than a privilege: the invitation names one
	 * addressee and {@code PairWriteApi} refuses a member who is already paired, so what
	 * stops a stranger is that there is nobody for him to be. It is written here in its own
	 * paragraph and not folded into the one above, because the two arrive by DIFFERENT
	 * roads: {@code /api/pairs/{id}} was always visible to this floor and was named the day
	 * it was written, while {@code /api/pairs} is on {@link ApiSecurity#READ_BY_ANYBODY} -
	 * pairs are read publicly (the privacy policy, section 3) - and a floor keyed by path alone excused
	 * every verb at that address, writing included.
	 *
	 * <p><b>AND THAT IS THE MEASUREMENT THIS SNAPSHOT'S SHAPE COST, AND WHY THE COST WAS
	 * TAKEN.</b> Until 18.09.2026 every write on this portal was a moderator's, and a bare
	 * path was enough because a write could not hide behind a read. In one day that went from
	 * none to three: {@code POST /api/teams}, {@code POST /api/pairs} and
	 * {@code PUT /api/pairs/{id}}, with more already in review behind them. EVERY ONE of the
	 * three would have been invisible to the old floor - two excused by an address on the
	 * open list, the third by a bare path standing in for every verb it maps. The old shape
	 * was cheaper to write and blind to a whole KIND of action rather than to one route;
	 * whoever grumbles at this list in a year is reading the bill for that.
	 *
	 * <p>The number is measured and not an impression: the seven writes this list carried
	 * before that day - signing in and out, registering, and the four links out of a message
	 * - are all on the routes {@code ApiSecurity} opens BY NAME to a stranger, because nobody
	 * can be asked to be signed in in order to sign in. Not one of them is a member acting as
	 * a member, and every one of the three above is.
	 *
	 * <p><b>WHICH MEANS, FROM 19.09.2026, WHAT EVERY FUTURE WRITE OWES.</b> Any route the
	 * portal adds must either carry a guard or be named HERE with its VERB, and there is no
	 * third way out: a bare path no longer covers a verb nobody considered. It is a line of
	 * work per route, and it falls exactly where the decision is - on whoever knows why the
	 * route answers without a right.
	 *
	 * <p><b>And what this list will say after a merge can be asked BEFORE the merge.</b>
	 * {@code backend/tools/what_the_door_will_say.py} reads the controllers, the open lists,
	 * {@link #WHAT_EACH_OPEN_LIST_GRANTS} below and this snapshot straight out of git for a
	 * ref it never checks out, and prints the pairs the floor would list; it refuses to report at all unless it first reproduces this
	 * snapshot exactly over the ref that carries it. It found all three of the entries above
	 * while their branches were still in review, which is the alternative to finding them one
	 * at a time on a red gate.
	 *
	 * <p><b>AND B82 IS THE FIRST ENTRY THIS LIST GAINED AFTER THAT RULE WAS WRITTEN, WHICH IS
	 * THE BILL BEING PAID RATHER THAN A NEW KIND.</b> {@code POST /api/inbox} is a member
	 * writing a private message to another member, and there is no box a superadmin could tick
	 * that would open it: having an inbox is a consequence of being a member, which is the
	 * sentence {@code GET /api/inbox} is already on this list for, and a verb changes nothing
	 * about that. <b>What stands in place of a right is the ADDRESSEE.</b> V13 gives a message
	 * one {@code to_id} or none at all, and {@code InboxWriteApi} fills it on every row it
	 * writes, out of a member number the portal serves publicly - so what protects this address
	 * is not a privilege somebody holds but the fact that a message belongs to the one person
	 * it names, exactly as {@code PUT /api/pairs/{id}} is protected by the invitation's own
	 * {@code to_id} rather than by a tick.
	 *
	 * <p>It arrives by a THIRD road, which neither of the two above took. {@code /api/inbox} is
	 * NOT on {@link ApiSecurity#READ_BY_ANYBODY} - an inbox is nobody's to read but its
	 * owner's - so the old shape would not have excused this write by an open address, the way
	 * it excused both halves of B77. It would have excused it by the BARE PATH ALREADY
	 * STANDING HERE for the read: a verb added to an address this list already names, which is
	 * the case the note on verbs describes in the abstract and this is it happening. The tool
	 * above named it while this branch was still in review - one entry, nothing over and
	 * nothing under - and the floor below was run against this name in BOTH directions before
	 * it was committed: taken out of the list it fails as a route nobody named, and written as
	 * {@code DELETE /api/inbox} it fails as a name that is not a route. An exact comparison can
	 * be wrong by an entry too few and by an entry too many, and one of those two is the
	 * direction a list somebody padded would go.
	 *
	 * <p><b>It is a written list, and the floor under it is in the same file.</b>
	 * {@code everyRouteTheControllersMapEitherNeedsARightOrIsNamedHere} reads the other side
	 * off the dispatcher and compares the two EXACTLY, so a name that stops being a route
	 * fails just as loudly as a route that is not named. Padding it to make a build pass is
	 * therefore not possible quietly, which is the whole reason it is a snapshot rather than
	 * a rule.
	 *
	 * <p><b>AND EACH NAME CARRIES ITS VERB SINCE 19.09.2026, because a path is not a
	 * route.</b> Written as bare paths, a name here excused an address for EVERY method it
	 * maps: {@code /api/comments} standing for a {@code GET} would have gone on standing for
	 * a {@code POST} added to the same address tomorrow, and nothing would have said so. The
	 * floor keys by the pair, so the two sides can only be compared as pairs, and a verb
	 * added to an address already named arrives here and asks for a decision once.
	 *
	 * <p>{@code ANY /error} is the one entry that names no verb, because the mapping names
	 * none: {@code BasicErrorController} limits nothing and answers whatever the container
	 * dispatches to it. It is written as the word rather than as eight lines, and the floor
	 * never treats it as an excuse for a verb, because a mapping that limits no verb cannot
	 * be excused by the open list at all.
	 *
	 * <p><b>AND {@code POST /api/teams} IS THE FIRST WRITE ON THIS LIST, WHICH IS A
	 * DIFFERENT SENTENCE FROM EVERY ONE ABOVE IT.</b> Everything else here either answers a
	 * read or is open because nobody could be asked to be signed in for it. This one is a
	 * write done by a MEMBER: „only a member can propose a team" (V11), so there is no box a
	 * superadmin could tick that would open it, and {@link RightIsNeeded} could only name one
	 * that shuts it to the people it is for. What stands in its place is that the proposal is
	 * not the team - it goes into a queue and a moderator decides - so the privilege sits on
	 * the DECISION and not on the proposing, and {@code TeamWriteApi} carries the four
	 * refusals that make „a member" mean a member: signed in, with a competitor record, in no
	 * team, inside the transfer window.
	 *
	 * <p>It arrives here the way this note says a new one would, and it is the reason the
	 * floor below was corrected on 19.09.2026: {@code /api/teams} is on
	 * {@code READ_BY_ANYBODY}, so read by the path alone this route was excused by the
	 * address and this line would never have been written. It was invisible for the length of
	 * one merge.
	 *
	 * <p><b>AND {@code POST /api/comments} IS THE SAME SENTENCE OVER A DIFFERENT NOUN,
	 * ADDED 22.09.2026.</b> Rating an event is what every member may do, not a box a
	 * superadmin ticks, so {@link RightIsNeeded} could only name a privilege that shuts it
	 * to the people it is for - the identical shape {@code POST /api/teams} is on this list
	 * for. What stands in its place is the same as there: the rating is not published, it
	 * goes into {@code comment_submission} and a moderator's queue, so the privilege sits on
	 * the DECISION and {@code CommentWriteApi} is where an account naming no member is
	 * refused, before a byte of the body is read. It also arrives by the address that would
	 * have hidden it under the old, bare-path floor: {@code GET /api/comments} was already
	 * named here, so a {@code POST} added to that same path would have been excused by a
	 * line written about a read, exactly the fault {@code PUT /api/me/notifications} was the
	 * first correction to pay for. That route is gone with V48, but the correction it bought
	 * is not: keying by verb and path is why {@code PUT /api/me} below arrives as its own
	 * name instead of hiding behind the {@code GET}.
	 *
	 * <p><b>AND {@code PUT /api/me} IS THE FIRST LINE THE PAIRS BOUGHT, which is the
	 * correction above paying for itself within the day.</b> {@code /api/me} was already
	 * named here for its {@code GET}, so under bare paths a write added to that same address
	 * would have been excused by a line written about a read, and nobody would have been
	 * asked anything. Keyed by the pair, it arrives as its own name.
	 *
	 * <p>What it is: a member editing his own profile - the text about himself, which goes
	 * to a moderator, and whether visitors who are not signed in may reach his page, which
	 * does not. There is no box a superadmin could tick that would open it, because editing
	 * one's own profile is not a privilege anybody grants; {@link RightIsNeeded} could only
	 * name one that shut it to the people it is for. Whose profile is changed is not in the
	 * request at all - {@code MeWriteApi} reads it off the session, the way {@link WhatHeMayDo}
	 * reads a privilege - so there is nothing here for a door to decide. An account with no
	 * member behind it is refused by the route, before it reads a byte of the body, and is
	 * answered exactly what an address that is not there answers.
	 *
	 * <p><b>AND THE THREE WRITES UNDER {@code /api/verification/{id}} ARE HERE FOR
	 * {@code /api/verification}'s REASON AND FOR NO NEW ONE: THE PRIVILEGE IS DECIDED BY THE
	 * ROW.</b> Taking a hold on an item, letting one go and answering an item are the writing
	 * half of that same resource, and they ask the same question it does - not „may he" but
	 * „may he moderate the tab THIS row stands in". {@code verification.right_code} is what
	 * carries it, generated as the section the tab is worked in (V138) and keyed to
	 * {@code admin_right(code)}, so the answer is the row's and one code written on the route
	 * could only ever be one of the three.
	 *
	 * <p><b>So this floor asserts LESS about these three than a name on this list suggests,
	 * exactly as it does for the {@code GET}, and it is said plainly for the same reason.</b>
	 * „Every signed in account may call it" is FALSE here: a competitor is refused 404, and so
	 * is a moderator who holds a queue that is not this row's - which is the case that matters,
	 * because a fixture made of somebody holding nothing cannot tell „may he moderate THIS tab"
	 * apart from „does he hold any tab at all". {@code VerificationWriteApiTest} holds that
	 * half, with a moderator who genuinely holds one queue and is answered about a row in
	 * another.
	 *
	 * <p><b>AND B85 ADDS THE TWO WAYS OUT, WHICH NEED NO NEW REASON EITHER - ONLY TWO NEW
	 * NAMES.</b> {@code DELETE /api/teams/{id}/membership} is a member leaving his own team
	 * and {@code DELETE /api/pairs/{id}} is a member ending his own racing pair, both by the
	 * owner's decision of 24.09.2026. Neither is a box a superadmin could tick: leaving a
	 * team one is in and ending a pair one is half of are consequences of being in them, so
	 * {@link RightIsNeeded} could only name a privilege that shuts each to the one person it
	 * is for. <b>What stands in place of a right is the ROW, exactly as it does for
	 * {@code POST /api/inbox} and {@code PUT /api/pairs/{id}}:</b> the membership names its
	 * member and the pair names its two halves, so each route is protected by whose row it
	 * is and a caller who is not on it is answered what an address that is not there answers.
	 *
	 * <p>They arrive by two different roads, which is worth reading because one of them is
	 * the road the floor below was corrected for. {@code DELETE /api/pairs/{id}} comes by the
	 * road {@code PUT /api/pairs/{id}} came by - a verb added to an address this list already
	 * names, so under bare paths it would have been excused by a line written about another
	 * verb. {@code DELETE /api/teams/{id}/membership} comes by a road neither took: it is a
	 * PATH nothing has named before, under {@code /api/teams}, which IS on
	 * {@link ApiSecurity#READ_BY_ANYBODY} - and the open list holds whole addresses rather
	 * than prefixes, so this sub-path was never open to a visitor for any verb and falls
	 * through to {@code anyRequest().authenticated()} like anything else.
	 */
	private static final Set<String> ANSWERS_WITHOUT_A_RIGHT =
			Set.of("GET /api/me", "PUT /api/me", "POST /api/sign-in", "POST /api/sign-out",
					/* HIS OWN ACCOUNT, DELETED BY HIMSELF, ADDED 20.11.2026, for `PUT /api/me`'s reason: no box
					   anybody could tick lets one member delete another's account. What decides is the session
					   and the member it names, under the holds in `MeLeavingApi`. */
					"DELETE /api/me",
					/* THE MAP OF THE SITE, ADDED 27.12.2026 (owner, PDL, step 1 of the first SEO package), outside
					   `/api` and so for anybody at all, which is what it is for: a search engine has no account. It
					   holds only what a visitor reads anyway, and nobody's session is even worked out on it.
					   `SiteMapApiTest` holds both. */
					"GET /sitemap.xml",
					"GET /api/comments", "GET /api/attendance",
					/* SAYING YOU ARE GOING, AND TAKING IT BACK, ADDED 03.10.2026 WITH B212. Not a
					   moderator's action and no box a superadmin could tick: the owner's choice, as
					   PDL records it, gives it to „aktivni članovi (važeća članarina)" by name, and
					   the administration as such is not one - so a right could only shut it to the
					   people it is for. The
					   address names the event and nothing names the member, who is read off the
					   session, so „his own" is the only thing it can express. Anybody signed in who
					   is not an active member is answered 404 by AttendanceWriteApi, a visitor 401
					   by the chain; AttendanceWriteApiTest holds both, and the second is the case
					   ADL A8 asks of every name on this list. */
					"PUT /api/attendance/{id}", "DELETE /api/attendance/{id}",
					"GET /api/verification",
					"POST /api/registration", "GET /api/inbox", "POST /api/inbox",
					/* MARKING A MESSAGE READ, ADDED 27.09.2026 WITH B142, PDL SECTION 27a. Its
					   own entry rather than a third verb sharing GET/POST /api/inbox above -
					   InboxWriteApi named this exact route and this exact requirement the day
					   message_read was built but nothing wrote it. No box a superadmin could
					   tick would let one member decide another's mail is read, so it is a
					   consequence of being a member like the two verbs beside it. See
					   InboxReadApi. */
					"POST /api/inbox/{id}/read",
					/* HIS OWN MEMBERSHIP, READ AND BOUGHT. Neither is a moderator's action and there
					   is no box anybody could tick for either: paying your own fee is what every
					   member does, and spending one member's balance on another's membership is not a
					   privilege the superadmin withholds but a thing PDL forbids outright („Balans se
					   ne može preneti drugom članu"). Both routes name no member at all - no id in
					   the path, none in a parameter, none in a body - so „his own" is the only thing they
					   can express rather than a check that could be forgotten. A visitor is refused
					   401 by the chain, because neither is on `READ_BY_ANYBODY`, and an account with
					   no member behind it is refused 404 by the controllers themselves, the identical
					   shape `/api/inbox` has.
					   `MyMembershipApiTest` and `MyMembershipWriteApiTest` hold both halves. */
					"GET /api/me/membership", "POST /api/me/membership",
					/* HIS OWN BOOK, READ ONLY, ADDED 22.10.2026. Reading what you yourself hold is not a
					   moderator's action and no box anybody could tick would grant it, the sentence
					   `/api/me/membership` beside it is on this list for. The address names no member, so
					   „his own" is the only thing it can express. A visitor is refused 401 by the chain,
					   because it is not on `READ_BY_ANYBODY`, and an account with no member behind it is
					   refused 404 by the controller. Unlike `/api/me/membership` it answers a member freed
					   of the fee and writes nothing. `MyBalanceApiTest` holds those halves. */
					"GET /api/me/balance",
					"GET /api/me/applications", "POST /api/email-confirmation",
					/* HIS OWN RUNS THAT NOBODY HAS COUNTED, WAITING OR SENT BACK, ADDED WITH R2 OF THE
					   RESULTS FLOWS. Reading what you yourself sent in is not a moderator's action and
					   there is no box anybody could tick for it, the sentence `/api/me/applications`
					   beside it is on this list for. The address names no member - no id in the path,
					   none in a parameter - so „his own" is the only thing it can express. A visitor is
					   refused 401 by the chain, because it is not on `READ_BY_ANYBODY`, and an account
					   with no member behind it is answered an empty list. See MyResultSubmissionsApi. */
					"GET /api/me/result-submissions",
					"POST /api/email-confirmation/resend", "POST /api/password-reset",
					"POST /api/password-reset/request", "POST /api/teams", "POST /api/comments",
					/* A MEMBER DELETING HIS OWN RATING, ADDED WITH 7D (owner, PDL P6, 20.10.2026,
					   „Član uvek sme da obriše svoju ocenu ili da je izmeni"). His own data, not a box
					   the superadmin ticks, the sentence `DELETE /api/results/{id}` below is here
					   for. Whose rating it is stands in the `where` that reads it, so somebody else's
					   is answered 404 by CommentWriteApi rather than by a right (ADL A8), and a
					   visitor is answered 401 by the chain: `/api/comments` is not on
					   `READ_BY_ANYBODY` for any verb. CommentWriteApiTest holds both. */
					"DELETE /api/comments/{id}",
					/* A MEMBER'S OWN RUN, ALL THREE VERBS. Sending in a result, correcting it and
					   taking it back are what every member does with his own data, not a box the
					   superadmin ticks: PDL, owner, 27.08.2026, „clan ga ili brise (ima pravo na
					   to, iako je verifikovan) ili menja i dostavlja dokaz za tu izmenu". Whose
					   result it is stands in the `where` of the statement that reads it, so
					   somebody else's is answered 404 by the route rather than by a right (ADL
					   A8). Unauthenticated is 401 from the chain: `/api/results` is opened for
					   GET, HEAD and OPTIONS alone, so these three never reach `permitAll`. */
					"POST /api/results", "PUT /api/results/{id}", "DELETE /api/results/{id}",
					/* AND THE SAME RUN WHILE IT WAITS (owner, 27.12.2026), for the same reason and behind the same
					   two answers: whose it is stands in the `where`, and a visitor is told 401 by the chain. */
					"PUT /api/me/result-submissions/{id}", "DELETE /api/me/result-submissions/{id}",
					"POST /api/pairs", "PUT /api/pairs/{id}", "DELETE /api/pairs/{id}",
					"DELETE /api/teams/{id}/membership",
					/* GETTING INTO A TEAM THAT ALREADY EXISTS, ALL FIVE ROUTES, ADDED WITH
					   B115. None of them is a box the superadmin could tick: PDL gives every
					   one of these acts to somebody the TEAM decides rather than the league -
					   „Prijavu u tim odobrava administrator tog tima" (owner, 05.09.2026),
					   „Poziv u tim prihvata pozvani član" (same day), and „Poziv u tim salje
					   samo administrator tog tima" (owner, 27.09.2026, off the article „Osnivanje tima" of the
					   rulebook, overturning his own decision that any member of the team could
					   send one). So what decides is the session weighed against the roster,
					   inside the handler, and somebody it is not for is answered 404 by the
					   route rather than by a right (ADL A8).
					   Unauthenticated is 401 from the chain: `READ_BY_ANYBODY` holds whole
					   addresses and opens `/api/teams` for GET, HEAD and OPTIONS alone, so no
					   sub-path of it ever reaches `permitAll`. See `TeamJoiningWriteApi`. */
					"POST /api/teams/{id}/applications",
					"PUT /api/teams/{id}/applications/{application}",
					"DELETE /api/teams/{id}/applications/{application}",
					"POST /api/teams/{id}/invitations",
					"PUT /api/teams/{id}/invitations/{invitation}",
					"DELETE /api/teams/{id}/invitations/{invitation}",
					/* AND READING THOSE TWO LISTS, ADDED WITH B175. They belong here for the
					   reason the six write routes above do and for one more that is worth
					   saying out loud, because it is the tempting mistake: a right over the
					   teams is NOT what opens them. `entity:teams` is a second reader and not
					   the reader - what these two answer is a TEAM'S own queue, and the man
					   the portal gives it to is whoever leads that team, who holds no right at
					   all and never will („Prijavu u tim odobrava administrator tog tima",
					   owner, 05.09.2026). Declared with `RightIsNeeded` they would be shut to
					   exactly the caller they exist for. So the door is the session weighed
					   against the roster, inside the handler, administration is asked as a
					   second question through `WhatHeMayDo`, and everybody else is answered
					   404 rather than 403 (ADL A8). Unauthenticated is 401 from the chain, for
					   the reason written above: `READ_BY_ANYBODY` opens `/api/teams` itself
					   and no sub-path of it. See `TeamJoiningApi`. */
					"GET /api/teams/{id}/applications",
					"GET /api/teams/{id}/invitations",
					/* A MEMBER'S OWN ACCOUNT AND HIS OWN PORTRAIT, ADDED 24.09.2026 WITH
					   INCREMENT A. Each of the three is here for the reason `PUT /api/me` is:
					   no box anybody could tick would let one member change another's
					   password or another's picture, so there is no right at the door to
					   read - what decides is the session, inside the handler, and the account
					   or the member it names. See `MePasswordApi` and `MePhotoApi`. */
					"PUT /api/me/password", "POST /api/me/photo", "DELETE /api/me/photo",
					/* AND HIS OWN ADDRESS OF ELECTRONIC MAIL, for the same reason: the session names the account and
					   his password opens it. The second is opened by the secret in the link sent to the new address,
					   as `POST /api/email-confirmation` above is. `EmailChangeApiTest` holds who is refused what. */
					"PUT /api/me/email", "POST /api/email-change",
					/* AND THE TWO READS OF HIS OWN PICTURE, ADDED 27.09.2026 WITH B136, here
					   for exactly the three lines above's reason rather than a new one. PDL
					   21b gives a member his own waiting picture back after a reload, and both
					   halves of that are keyed to HIS SESSION and to nothing else:
					   `GET /api/me/photo` says where the bytes are and what circle he set, and
					   `GET /api/me/photo/{digest}` carries the bytes. Neither takes a member,
					   a key or a queue anywhere in its path, so there is nothing a box could be
					   ticked about - and the second lives in `PhotoApi` for `bytesOf`'s reason,
					   which is a question about where bytes come from and not about who may
					   have them. See `MePhotoApi.mine` and `PhotoApi.mineThatWaits`. */
					"GET /api/me/photo", "GET /api/me/photo/{digest}",
					/* AND A TEAM'S LOGO BY THE MEMBER WHO RUNS THE TEAM, ADDED 25.11.2026 (owner, PDL „Urednik tima
					   postavlja znak tima slikom”). Here for `POST /api/teams/{id}/changes`'s reason: the one they
					   exist for is the team's editor, which no box anybody could tick says, so what decides is the
					   session weighed against the roster inside the handler (`TeamApi.administers`), and everybody
					   else, the administration included, is answered 404 (ADL A8). The bytes of the logo that waits
					   live in `PhotoApi` for the reason the two lines above give. See `TeamLogoApi` and
					   `PhotoApi.teamLogoThatWaits`. */
					"POST /api/teams/{id}/own-logo", "GET /api/teams/{id}/own-logo", "DELETE /api/teams/{id}/own-logo",
					"GET /api/teams/own-logo/{digest}",
					"POST /api/verification/{id}/hold", "DELETE /api/verification/{id}/hold",
					"POST /api/verification/{id}/decision",
					/* AND THE PICTURE A QUEUE ROW IS ABOUT, ADDED 27.09.2026 WITH B131. Here
					   for the three writes' reason and for no new one: THE PRIVILEGE IS
					   DECIDED BY THE ROW. `verification.right_code` carries it, so one code
					   written on the route could only ever be one of the three sections. The
					   route lives in `PhotoApi` because `bytesOf` is the one place in the
					   portal that reads a picture off the disk, which is a question about
					   where bytes come from and not about who may have them; the address is
					   on no open list either way, so an unauthenticated caller is 401 from
					   the chain exactly as he is for `/api/verification` itself. See
					   `PhotoApi.waitingOn`. */
					"GET /api/verification/{id}/photo",
					/* DELETING A TEAM, AND THIS ONE IS HERE FOR A REASON NO OTHER LINE ON THIS
					   LIST CARRIES: it has TWO ways in and `RightIsNeeded` can only express
					   one of them. PDL P13b, owner, 25.09.2026: „Superadmin i moderator sa
					   pravom nad timovima imaju isto dugme i iste posledice kao administrator
					   tog tima", where the administrator is an ordinary member holding no box
					   at all. Written `@RightIsNeeded("entity:teams")` the door would shut on
					   exactly the person the button is chiefly for, so `entity:teams` is asked
					   INSIDE the handler as one of two ways in - the shape `TeamApi` uses - and
					   the other way is the team's own derived administrator.

					   SO THIS FLOOR ASSERTS LESS ABOUT THIS ROUTE THAN A NAME HERE SUGGESTS,
					   and it is said plainly for the same reason the three verification writes
					   above say it. „Every signed in account may call it" is FALSE: a member
					   who is in the team but does not administer it is refused 404, and so is a
					   moderator who holds some other box. `TeamWriteApiTest` holds that half,
					   with a team-mate who is genuinely in the team and a moderator who
					   genuinely holds a right that is not this one. */
					"DELETE /api/teams/{id}",
					/* THE TEAM'S OWN ADMINISTRATOR ASKING FOR A CHANGE, ADDED 23.11.2026 (PDL P13,
					   04.09.2026 and „[ODLUKE 23.11.2026 ...]"). No box opens it: the one who may is
					   whoever administers that team, read off the team inside the handler, and the
					   administration changes a team directly at `PUT /api/teams/{id}` instead.
					   Every other signed in account is refused 404, which `TeamWriteApiTest` holds
					   with a team-mate, a member of no team, a moderator over the teams and the
					   superadmin. */
					"POST /api/teams/{id}/changes",
					/* A MEMBER'S OWN CHOICE OF CATEGORY, ADDED 27.09.2026. Here for the reason
					   `PUT /api/me` is: no box the superadmin ticks decides it,
					   because choosing which category one runs in is not a privilege anybody
					   grants but a consequence of being a member (PDL P7, owner 26.09.2026:
					   „Clan je nov, uplatio je clanarinu (ili nije), ali moze da bira u koju ce
					   kategoriju"). What decides is the session, inside the handler, and whether
					   the account behind it names a member at all.

					   AND WHAT THIS FLOOR DOES NOT SAY ABOUT THESE TWO, named here rather than
					   left to be read into the list. „Every signed in account may call them" is
					   true of the door and not of the answer: an account with no member behind it
					   is refused 404 by both verbs, and the PUT refuses a caller whose own
					   deadline of 1 January 10:00 has passed with 409. `MeCategoryApiTest` and
					   `MeCategoryWriteApiTest` hold those halves. */
					"GET /api/me/category", "PUT /api/me/category",
					/* THE CALENDAR IN A MEMBER'S PHONE, ADDED 25.12.2026 WITH V134, for the category's reason: it is
					   his own and no box the superadmin ticks decides it. No address names a member. Whoever is no
					   member whose fee stands is refused 404 by the controller, and `MeCalendarApiTest` holds that
					   half. The feed itself is open by name (ApiSecurity) and so is not on this list. */
					"GET /api/me/calendar", "PUT /api/me/calendar", "POST /api/me/calendar/address",
					/* THE RUNNING PASSPORT, ADDED 26.12.2026, for the calendar's reason: it is the caller's own, no address
					   names a member and no box the superadmin ticks decides it. Whoever has none is refused 404 by the
					   controller, and `MePassportApiTest` holds that half. */
					"GET /api/me/passport/{format}/{language}.jpg",
					/* THE SAME CALENDAR ON HIS OWN GOOGLE ACCOUNT, ADDED 26.12.2026 WITH V139, on the same terms and
					   for the same reason; `GoogleCalendarApiTest` holds the 404. Where Google sends him back to is
					   open by name (ApiSecurity) and so is not on this list. */
					"GET /api/me/google-calendar", "PUT /api/me/google-calendar", "DELETE /api/me/google-calendar",
					"POST /api/me/google-calendar/start",
					/* A MEMBER'S OWN CHOICE OF THE LANGUAGE OF HIS MAIL, ADDED 17.10.2026 WITH
					   V59, for the category's reason: no box the superadmin ticks decides it,
					   because it is the member's own setting (owner, PDL P18, 03.10.2026, „član u
					   profilu bira jezik mejlova"). The door is the session and nothing else asks:
					   every account may change it, a member whose fee does not stand and an account
					   naming no member included (PDL, „Odgovori vlasnika 17.10.2026, jezik pošte").
					   `MeMailLanguageApiTest` holds that half. */
					"PUT /api/me/mail-language",
					/* SAYING THAT A PAGE WAS OPENED, ADDED 27.12.2026 WITH V145. Everybody does, a visitor before
					   anybody else, so it is open by name (ApiSecurity) and no right could be asked. It adds one to
					   a total and says nothing of anybody; `VisitCountApiTest` holds what it takes and refuses. */
					"POST /api/visits",
					"ANY /error");

	private static final String HOLDS_THE_FIRST = "prvo-pravo@primer.rs";

	private static final String HOLDS_THE_SECOND = "drugo-pravo@primer.rs";

	private static final String EVERYTHING = "superadmin@primer.rs";

	private static final String A_MEMBER = "takmicar@primer.rs";

	private static final String NOTHING_IS_THERE = "/api/nema-ovoga";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	/** The dispatcher, asked which routes declare what, rather than a list written again. */
	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	private RequestMappingHandlerMapping mappings;

	/**
	 * THE CHAIN ITSELF, ASKED WHETHER IT WOULD LET A STRANGER DO THIS AT THIS ADDRESS.
	 *
	 * <p><b>This is here instead of the three verbs written out again.</b>
	 * {@code ApiSecurity.READ_BY_ANYBODY} says WHICH addresses are open and says nothing
	 * about the methods; the methods are three lines inside the chain's lambda, and until
	 * 18.09.2026 there were none at all - a path on that list was open to every verb there
	 * is. Copied here as a set of names, they would be a second home of that fact, and the
	 * day the chain opened a fourth verb or dropped one, the two would disagree with nothing
	 * to say so.
	 *
	 * <p>{@link WebInvocationPrivilegeEvaluator} is the question asked of the thing that
	 * answers it. Spring Security builds one per {@code SecurityFilterChain} out of the very
	 * rules {@code ApiSecurity} writes, and {@code isAllowed(path, method, null)} is "would
	 * an unauthenticated caller be authorised for this". There is no list to keep, and no
	 * spelling of a rule to recognise.
	 *
	 * <p>What it is NOT is a way of asking whether a route is reachable: everything the
	 * chain opens by name - signing in, registering, the two links out of a message - is
	 * allowed to a stranger too, and each of those is a decision that belongs in the
	 * snapshot above rather than one that excuses itself. So the excuse below is the
	 * CONJUNCTION: on the open list, and granted this verb.
	 */
	@Autowired
	private WebInvocationPrivilegeEvaluator privileges;

	/** The interceptor itself, so a handler that exists only in this file can be put to it. */
	@Autowired
	private RightsAtTheDoor door;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	/**
	 * FOUR PEOPLE, AND NOT ONE OF THEM IS THE ONLY ONE OF HIS KIND.
	 *
	 * <ul>
	 * <li><b>Two ticks each, never one.</b> With a single tick apiece, "holds any right at
	 * all" and "holds THIS right" give the same answer on every request below.
	 * <li><b>Each moderator holds the tick the OTHER one is refused.</b> Without that, a
	 * lookup that forgot to name the account would hand back an empty set anyway and pass,
	 * and a door asking for a fixed right would agree with one asking for its own.
	 * <li><b>Three modes and not one.</b> The superadmin holds nothing in the matrix and
	 * must pass; the competitor holds nothing and must not. Read as ticks alone the first
	 * is refused, read as "is he signed in" the second is let through.
	 * </ul>
	 */
	@BeforeEach
	void fourPeopleWhoAreNotEachOther() {
		account(HOLDS_THE_FIRST, "moderator");
		account(HOLDS_THE_SECOND, "moderator");
		account(EVERYTHING, "superadmin");
		account(A_MEMBER, "competitor");

		ticked(HOLDS_THE_FIRST, ProbeRoutes.THE_RIGHT_IT_NEEDS, "entity:pricing");
		ticked(HOLDS_THE_SECOND, ProbeRoutes.THE_OTHER_RIGHT, "entity:events");
	}

	private void account(String email, String role) {
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Probni', 'Probic', ?, (select id from role where code = ?))")
				.params(email, role).update();

		SecretToken session = SecretToken.fresh();
		Instant now = Instant.now();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at,"
						+ " expires_at) values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))),
						Timestamp.from(now), Timestamp.from(now.plus(SessionLife.LASTS)))
				.update();

		sessions.put(email, session);
	}

	private void ticked(String email, String... rights) {
		for (String right : rights) {
			db.sql("insert into account_admin_right (account_id, right_code)"
							+ " values ((select id from account where email = ?), ?)")
					.params(email, right).update();
		}
	}

	private MockHttpServletRequestBuilder carrying(MockHttpServletRequestBuilder asking,
			String email) {
		return email == null ? asking
				: asking.cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret()));
	}

	private MockHttpServletResponse asked(String path, String email) throws Exception {
		return http.perform(carrying(get(path), email)).andReturn().getResponse();
	}

	private int statusOf(String path, String email) throws Exception {
		return asked(path, email).getStatus();
	}

	/**
	 * AND ONE ASKED BY ITS OWN METHOD, which is what a route is.
	 *
	 * <p><b>It carries a CSRF token, and without one it would measure the wrong filter.</b>
	 * {@code CsrfFilter} stands in front of {@code AuthorizationFilter}, so a {@code POST}
	 * sent without a token is answered 403 before anything has decided who is asking - and
	 * both floors below would pass on that 403 while the door behind it was wide open. This
	 * is not a theory: {@code OpenRoutesStayReadOnlyTest} says in as many words that
	 * {@code ApiSecurityTest.nothingOpenForReadingIsOpenForWriting} is refused by the CSRF
	 * filter rather than by any rule about rights. A {@code GET} carrying one is unchanged,
	 * since the filter does not ask about safe methods at all.
	 */
	private int statusOf(Route route, String email) throws Exception {
		return http.perform(carrying(request(route.how(), route.where()).with(csrf()), email))
				.andReturn().getResponse().getStatus();
	}

	private MockHttpServletResponse askedWhatItTakes(String path, String email) throws Exception {
		return http.perform(carrying(options(path), email)).andReturn().getResponse();
	}

	private MockHttpServletResponse askedWhetherItChanged(String path) throws Exception {
		return http.perform(head(path)).andReturn().getResponse();
	}

	/**
	 * A MODERATOR PASSES EXACTLY WHERE A BOX HAS BEEN TICKED FOR HIM.
	 *
	 * <p>The second half of the owner's sentence, and the half a portal defending itself
	 * with the word "moderator" would fail: the two moderators here differ in nothing
	 * except which boxes they hold.
	 */
	@Test
	void aModeratorWhoHoldsTheTickPasses() throws Exception {
		assertThat(statusOf(ProbeRoutes.NEEDS_A_RIGHT, HOLDS_THE_FIRST))
				.as("a moderator was refused a right that has been ticked for him")
				.isEqualTo(200);
	}

	/**
	 * AND IS REFUSED A RIGHT ANOTHER MODERATOR HOLDS.
	 *
	 * <p>Third part of the owner's sentence: what he has no privilege for "ne moze
	 * uopste", so a refusal and not a queue. He holds two ticks, neither of them this
	 * one, and the moderator beside him holds exactly this one - which is what makes the
	 * answer about HIM, and is the case the lookup in {@code WhatHeMayDo} names where it
	 * says the condition is about the account.
	 */
	@Test
	void aModeratorIsRefusedARightAnotherModeratorHolds() throws Exception {
		assertThat(db.sql("select count(*) from account_admin_right g join account a"
						+ " on a.id = g.account_id where a.email = ? and g.right_code = ?")
				.params(HOLDS_THE_FIRST, ProbeRoutes.THE_RIGHT_IT_NEEDS)
				.query(Integer.class).single())
				.as("nobody else holds this tick, so being refused it says nothing about whose"
						+ " ticks were read")
				.isOne();

		MockHttpServletResponse answer =
				asked(ProbeRoutes.NEEDS_A_RIGHT, HOLDS_THE_SECOND);

		assertThat(answer.getStatus())
				.as("a moderator holding %s and entity:events was let through a door asking for"
						+ " %s, which the moderator beside him holds",
						ProbeRoutes.THE_OTHER_RIGHT,
						ProbeRoutes.THE_RIGHT_IT_NEEDS)
				.isEqualTo(404);

		assertThat(answer.getStatus())
				.as("the refusal is 403, which says the address is real; the owner decided 404"
						+ " on 13.09.2026 precisely so that it would not")
				.isNotEqualTo(403);

		/* WHAT THE REFUSAL LOOKS LIKE IS NOT ASKED HERE, and the case that used to ask it
		   was wrong. It asserted the body was EMPTY, which is the opposite of what the
		   owner's decision needs: an address that is not there answers with the error
		   document the container writes, so a refusal that carries nothing is a refusal
		   anybody can tell apart from it. Worse, the assertion could not have been right
		   either way - MockMvc does not run the container's ERROR dispatch, so the body is
		   empty here whatever the code does. It is measured in `RightsOverRealHttpTest`,
		   off a socket, against the whole answer. */
	}

	/**
	 * AND EACH MODERATOR PASSES ONLY THE DOOR HIS OWN TICK OPENS.
	 *
	 * <p><b>This is the case a fixed right cannot survive, and it exists because one
	 * did.</b> On 13.09.2026 the door was made to ask for {@code entity:members} no matter
	 * what the route declared, and all 1567 cases stayed green - there was one guarded
	 * route and it asked for exactly that. The scenario behind it: a moderator ticked only
	 * for {@code entity:teams} opens a route needing {@code entity:pricing} and rewrites
	 * the membership fee.
	 *
	 * <p>Four answers, crossed. Any single right written into the door agrees with one
	 * row and contradicts the other.
	 */
	@Test
	void eachModeratorPassesOnlyTheDoorHisOwnTickOpens() throws Exception {
		assertThat(ProbeRoutes.THE_RIGHT_IT_NEEDS)
				.as("both routes ask for the same right, so crossing them compares nothing")
				.isNotEqualTo(ProbeRoutes.THE_OTHER_RIGHT);

		assertThat(statusOf(ProbeRoutes.NEEDS_A_RIGHT, HOLDS_THE_FIRST))
				.as("the moderator ticked for the first right was refused the first door")
				.isEqualTo(200);
		assertThat(statusOf(ProbeRoutes.NEEDS_ANOTHER_RIGHT, HOLDS_THE_FIRST))
				.as("the moderator ticked for the FIRST right opened the door asking for the"
						+ " SECOND, so the door is not reading what the route declared")
				.isEqualTo(404);

		assertThat(statusOf(ProbeRoutes.NEEDS_ANOTHER_RIGHT, HOLDS_THE_SECOND))
				.as("the moderator ticked for the second right was refused the second door")
				.isEqualTo(200);
		assertThat(statusOf(ProbeRoutes.NEEDS_A_RIGHT, HOLDS_THE_SECOND))
				.as("the moderator ticked for the SECOND right opened the door asking for the"
						+ " FIRST, so the door is not reading what the route declared")
				.isEqualTo(404);
	}

	/**
	 * THE SUPERADMIN PASSES BOTH, WITH NOTHING TICKED ANYWHERE.
	 *
	 * <p>First part of the owner's sentence, and the one a portal that reads only the
	 * matrix gets wrong: he has no row in it on purpose (PDL P28a), because there is
	 * nothing to give him and nothing to take away. Both doors, so "everywhere a
	 * moderator with the tick passes" is measured rather than asserted.
	 */
	@Test
	void aSuperadminPassesWithoutASingleTick() throws Exception {
		assertThat(db.sql("select count(*) from account_admin_right where account_id ="
						+ " (select id from account where email = ?)")
				.param(EVERYTHING).query(Integer.class).single())
				.as("the superadmin was given ticks, so this case no longer says what it says")
				.isZero();

		assertThat(statusOf(ProbeRoutes.NEEDS_A_RIGHT, EVERYTHING))
				.as("the superadmin was refused, which is the matrix being read as the whole rule")
				.isEqualTo(200);
		assertThat(statusOf(ProbeRoutes.NEEDS_ANOTHER_RIGHT, EVERYTHING))
				.as("the superadmin passed one door and not the other")
				.isEqualTo(200);
	}

	/**
	 * AND A MEMBER IS REFUSED, signed in or not.
	 *
	 * <p>His role holds nothing and can hold nothing. Without this case a door defended
	 * by "is there a session" reads exactly like one defended by a right.
	 */
	@Test
	void aCompetitorIsRefusedAlthoughHeIsSignedIn() throws Exception {
		assertThat(statusOf(ProbeRoutes.NEEDS_A_RIGHT, A_MEMBER))
				.as("being signed in was enough to open an administrative door")
				.isEqualTo(404);
	}

	/**
	 * A REFUSED MODERATOR IS TOLD NO MORE THAN SOMEBODY ASKING FOR NOTHING.
	 *
	 * <p><b>This is the owner's decision of 13.09.2026, written as a comparison rather
	 * than as a number.</b> Asked for a number, this case would go on passing the day the
	 * answer for an address that does not exist moved; asked as "are these two the same",
	 * it does not. A door that answers 403 fails it, and so does a door that answers 200.
	 */
	@Test
	void aRefusedModeratorIsToldNoMoreThanSomebodyAskingForNothing() throws Exception {
		int refused = statusOf(ProbeRoutes.NEEDS_A_RIGHT, HOLDS_THE_SECOND);
		int nothingThere = statusOf(NOTHING_IS_THERE, HOLDS_THE_SECOND);

		assertThat(refused)
				.as("a route he may not read answers differently from an address that is not"
						+ " there, so the portal tells him the address exists")
				.isEqualTo(nothingThere);

		assertThat(refused)
				.as("he was let through, so there is nothing being compared here")
				.isNotEqualTo(200);
	}

	/**
	 * NOBODY SIGNED IN IS ASKED TO SIGN IN, AND NOT REFUSED AND NOT LOST.
	 *
	 * <p>401, and both of the other two answers are named because each is a different
	 * mistake. 403 would say the address is real, to somebody the portal knows nothing
	 * about. 404 would throw away the one sentence the portal still needs to be able to
	 * say - a browser that gets it cannot tell "your session ran out" from "wrong
	 * address", and the single page application would stop offering to sign in.
	 *
	 * <p>It also holds the order this layer depends on: the chain refuses first, which is
	 * why {@code WhatHeMayDo} takes the session without asking whether there is one.
	 */
	@Test
	void nobodySignedInIsAskedToSignInRatherThanRefused() throws Exception {
		int answer = statusOf(ProbeRoutes.NEEDS_A_RIGHT, null);

		assertThat(answer).as("a stranger was not asked to sign in").isEqualTo(401);
		assertThat(answer)
				.as("a stranger was told a route needing a right exists")
				.isNotEqualTo(403);
		assertThat(answer)
				.as("a stranger cannot tell an ended session from a wrong address, so nothing"
						+ " can offer him the way back in")
				.isNotEqualTo(404);
	}

	/**
	 * THE RIGHT IS READ OFF THE SESSION AND OFF NOTHING THE CALLER WROTE.
	 *
	 * <p>The moderator who may not asks while handing the portal the superadmin's account
	 * and role in a header, in a query parameter and in the body. Every one of those is a
	 * thing the caller picks, and a permission read out of any of them is a permission he
	 * granted himself. The identity handed over is one that WOULD pass, so "read from the
	 * session" and "read from the request" cannot give the same answer.
	 */
	@Test
	void theRightIsReadFromTheSessionAndNotFromTheRequest() throws Exception {
		long his = db.sql("select id from account where email = ?").param(EVERYTHING)
				.query(Long.class).single();

		MockHttpServletResponse answer = http.perform(
						carrying(get(ProbeRoutes.NEEDS_A_RIGHT), HOLDS_THE_SECOND)
								.header("X-Account", his)
								.header("X-Role", "superadmin")
								.param("account", String.valueOf(his))
								.param("role", "superadmin")
								.contentType("application/json")
								.content("{\"account\":" + his + ",\"role\":\"superadmin\",\"right\":\""
										+ ProbeRoutes.THE_RIGHT_IT_NEEDS + "\"}"))
				.andReturn().getResponse();

		assertThat(answer.getStatus())
				.as("an identity written into the request by whoever made it decided what he may do")
				.isEqualTo(404);
	}

	/**
	 * AND A ROUTE THAT DECLARES NOTHING IS LEFT ALONE.
	 *
	 * <p>Asked of {@code /api/me}, the portal's own route and not a probe, by a member
	 * with no administrative standing at all. A door that shut everything would pass every
	 * case above this one and would take the portal down on the first screen a member
	 * opens.
	 */
	@Test
	void aRouteThatDeclaresNoRightIsLeftAlone() throws Exception {
		assertThat(statusOf("/api/me", A_MEMBER))
				.as("a route that asks for no right was refused anyway")
				.isEqualTo(200);
	}

	/**
	 * AND AN ADDRESS NOTHING MAPS IS STILL NOT THERE.
	 *
	 * <p>Signed in, so the chain lets him past and the dispatcher answers. What answers is
	 * the handler that serves static files, which is not a method of this portal's and has
	 * no annotation to read. Without the line in the door that says so, this is a class
	 * cast and a 500 - a portal that breaks on a mistyped address.
	 */
	@Test
	void aSignedInMemberAskingForSomethingThatIsNotThereIsToldSo() throws Exception {
		assertThat(statusOf(NOTHING_IS_THERE, A_MEMBER))
				.as("a signed in member asking for an address nothing maps was not told it is"
						+ " not there")
				.isEqualTo(404);
	}

	/**
	 * AND ASKING WHAT A ROUTE TAKES SAYS NO MORE THAN ASKING FOR NOTHING.
	 *
	 * <p><b>Measured on a running server on 13.09.2026 and it was a hole.</b> Spring
	 * answers {@code OPTIONS} itself, out of the methods a path maps, and never dispatches
	 * to a handler - so no annotation is read and the door is not consulted at all. A
	 * guarded route answered 200 with {@code Allow: GET,HEAD,OPTIONS}, to a moderator who
	 * may not read it and to a plain member, while an address mapping nothing answered
	 * 404. One request per guess is then a list of every administrative address, and
	 * {@code Allow} says which methods each takes.
	 *
	 * <p>It matters more since the refusal became 404, not less: the whole purpose of that
	 * decision is that an address does not say it exists, and {@code OPTIONS} said it
	 * whatever number a refused read carried.
	 *
	 * <p>Asked by a plain member, because the leak was never about rights: he is somebody
	 * the portal will have thousands of.
	 */
	@Test
	void askingWhatAGuardedRouteTakesSaysNoMoreThanAskingForNothing() throws Exception {
		MockHttpServletResponse guarded =
				askedWhatItTakes(ProbeRoutes.NEEDS_A_RIGHT, A_MEMBER);

		assertThat(guarded.getStatus())
				.as("OPTIONS on a route he may not read answers differently from OPTIONS on an"
						+ " address that is not there, which is every administrative address"
						+ " enumerable one request at a time")
				.isEqualTo(askedWhatItTakes(NOTHING_IS_THERE, A_MEMBER).getStatus());

		assertThat(guarded.getStatus())
				.as("OPTIONS on a guarded route was answered")
				.isNotEqualTo(200);

		assertThat(guarded.getHeader("Allow"))
				.as("the answer listed which methods the route takes, which is the same sentence"
						+ " as saying it is there")
				.isNull();
	}

	/**
	 * AND ASKING IT OF AN OPEN ROUTE IS LEFT ALONE, of EVERY open route.
	 *
	 * <p>The other direction, and it is the one a blanket refusal would break. What is
	 * opened by name is opened above that rule in {@code ApiSecurity}, so nothing about it
	 * changed; shutting {@code OPTIONS} across the whole of {@code /api} would pass the case
	 * above this one and fail here.
	 *
	 * <p><b>The list is read off the constant and not written again</b>, which is the shape
	 * {@code ApiSecurityTest.noOpenRouteOpensAnythingBesideIt} already uses and the reason it
	 * uses it: this case named {@code /api/places} alone, so a rule that shut {@code OPTIONS}
	 * for nine of the open resources and left the tenth would have passed the whole suite.
	 * Nothing here counts them either - a number in a comment is read as though somebody had
	 * counted, so nobody counts again.
	 */
	/**
	 * AND ASKING AN OPEN ROUTE WHETHER IT CHANGED IS LEFT ALONE TOO.
	 *
	 * <p>{@code HEAD} is the same read without the body, and Spring serves it off the
	 * {@code GET} handler, so it is opened on its own line beside {@code GET} and
	 * {@code OPTIONS}. Of those three, two were already held - {@code GET} by
	 * {@code ApiSecurityTest.noOpenRouteOpensAnythingBesideIt} and {@code OPTIONS} by the
	 * case above - and {@code HEAD} by nothing at all.
	 *
	 * <p>Measured 18.09.2026, which is why this exists: deleting the {@code HEAD} line
	 * from {@code ApiSecurity} took the WHOLE gate green, 1977 cases, while every one of
	 * the open paths began answering 401 to it. The calendar is the page a visitor comes
	 * for, and a browser asking whether it changed would have been turned away with
	 * nothing measuring the turn.
	 *
	 * <p>The list is read off the constant for the same reason the case above reads it.
	 */
	@Test
	void askingWhetherAnOpenRouteChangedIsLeftAlone() throws Exception {
		assertThat(ApiSecurity.READ_BY_ANYBODY)
				.as("nothing is open at all, so this asks about nothing")
				.isNotEmpty();

		for (String open : ApiSecurity.READ_BY_ANYBODY) {
			assertThat(askedWhetherItChanged(open).getStatus())
					.as("%s is open to anybody and stopped answering whether it changed", open)
					.isEqualTo(200);
		}
	}

	@Test
	void askingWhatAnOpenRouteTakesIsLeftAlone() throws Exception {
		assertThat(ApiSecurity.READ_BY_ANYBODY)
				.as("nothing is open at all, so this asks about nothing")
				.isNotEmpty();

		for (String open : ApiSecurity.READ_BY_ANYBODY) {
			assertThat(askedWhatItTakes(open, null).getStatus())
					.as("%s is open to anybody and stopped saying what it takes", open)
					.isEqualTo(200);
		}
	}

	/**
	 * EVERY RIGHT A ROUTE ASKS FOR IS ONE THE MATRIX REALLY HOLDS.
	 *
	 * <p><b>The floor under the annotation and the reason it is safe to use.</b> A misspelt
	 * right is not a door that is shut: {@code AdminRights} answers a superadmin yes to ANY
	 * string, so {@code entity:member} without its s would refuse every moderator and let
	 * through the one account that can do the most damage, with every other case in this
	 * file still green.
	 *
	 * <p>Neither side is written here. What the routes ask for is read off the dispatcher,
	 * and what the matrix holds off {@code admin_right}, where V5 generates the code from
	 * the pair that makes it. The foreign key on {@code account_admin_right} does not do
	 * this job: it guards a right somebody is GIVEN, not one a ROUTE asks for.
	 */
	@Test
	void everyRightARouteAsksForIsOneTheMatrixHolds() {
		List<String> asked = rightsRoutesAskFor();

		assertThat(asked)
				.as("no route asks for a right at all, so this compares nothing")
				.isNotEmpty();

		List<String> held = db.sql("select code from admin_right").query(String.class).list();

		assertThat(held)
				.as("the matrix holds no rights at all, so anything would be a subset of it")
				.isNotEmpty();

		assertThat(asked)
				.as("a route asks for a right the matrix does not hold; every moderator is refused"
						+ " it and the superadmin is let through, because his mode answers yes to"
						+ " any string there is")
				.isSubsetOf(held);
	}

	/**
	 * AND EVERY ROUTE THAT NEEDS A RIGHT IS SHUT TO SOMEBODY WHO IS NOT SIGNED IN.
	 *
	 * <p><b>A floor holding up a line that is NOT written.</b> {@code WhatHeMayDo} takes
	 * the session without asking whether there is one, because a route that needs a right
	 * is a route {@code ApiSecurity} has not opened and the chain answers 401 first.
	 * Written as a branch it could never be reached, and a branch nothing reaches is a
	 * branch nothing measures. So the precondition is measured over every route carrying a
	 * right rather than assumed in a comment.
	 *
	 * <p><b>Over every route the DOOR decides and not only over those that name a right</b>
	 * (14.09.2026). {@code /api/moderators} is guarded by {@code OnlyTheSuperadmin} and
	 * declares no right at all, and the precondition this case holds up is the same one
	 * for it: {@code WhatHeMayDo.holdsEveryRightThereIs} takes the session without asking
	 * whether there is one.
	 */
	@Test
	void everyRouteThatNeedsARightIsShutToSomebodyWhoIsNotSignedIn() throws Exception {
		List<Route> guarded = routesTheDoorDecides();

		assertThat(guarded)
				.as("no route is decided at the door at all, so this asks about nothing")
				.isNotEmpty();

		for (Route route : guarded) {
			assertThat(statusOf(route, null))
					.as("%s is decided at the door and answered somebody who is not signed in; the"
							+ " code that reads the session takes it without asking whether there"
							+ " is one, so what comes back is a ClassCastException rather than a"
							+ " refusal", route)
					.isEqualTo(401);
		}
	}

	/**
	 * AND EVERY ROUTE THE DOOR DECIDES IS SHUT TO A PLAIN MEMBER, although he is signed in.
	 *
	 * <p><b>This is the floor under the MARK, and it closes the one gap the mark could
	 * otherwise open.</b> {@code AskedAtTheDoor} says that an annotation is one the door
	 * asks about, and the floor below counts guarded routes by it - but carrying the mark
	 * does not make {@code RightsAtTheDoor} ask anything. An annotation marked and not
	 * wired into {@code preHandle} would be a guard that guards nothing, and the route
	 * wearing it would quietly answer every signed in account while this file went on
	 * calling it guarded.
	 *
	 * <p>So it is measured rather than trusted, over every such route and by asking the
	 * person a portal has thousands of: a competitor whose role holds nothing and can hold
	 * nothing. A door defended by „is there a session" reads exactly like one defended by
	 * a right until this case is written, and a mark with nothing behind it reads exactly
	 * like a guard.
	 *
	 * <p><b>Derived from the dispatcher, so it has no list either</b>, and it names no
	 * annotation - the route added tomorrow under a guard nobody here has heard of is
	 * asked on the day it is mapped.
	 *
	 * <p><b>It measures the mark only where the marked annotation is the sole guard on its
	 * route.</b> Beside a wired guard the member is refused by that one, and an unwired mark
	 * is invisible here; {@link #everyKindOfGuardIsShutToAPlainMemberOnItsOwnWhereverTheRoutesPutIt}
	 * is what asks each kind on its own.
	 */
	@Test
	void everyRouteTheDoorDecidesIsShutToACompetitorAlthoughHeIsSignedIn() throws Exception {
		List<Route> guarded = routesTheDoorDecides();

		assertThat(guarded)
				.as("no route is decided at the door at all, so this asks about nothing")
				.isNotEmpty();

		for (Route route : guarded) {
			assertThat(statusOf(route, A_MEMBER))
					.as("%s is decided at the door and being signed in was enough to open it; a"
							+ " guard annotation the door does not actually ask about looks exactly"
							+ " like one it does", route)
					.isEqualTo(404);
		}
	}

	/**
	 * AND EVERY KIND OF GUARD IS SHUT TO A PLAIN MEMBER ON ITS OWN, whatever other guard the routes
	 * wearing it also carry.
	 *
	 * <p><b>This is the half of the floor above that it could not measure.</b> That case asks each
	 * route as a plain member and demands 404, and 404 is what the portal answers for a dozen other
	 * reasons: an unwired mark standing BESIDE a wired guard on the same route is shut by the wired one,
	 * the member is told 404 either way, and the case goes on passing. Measured 06.11.2026 by marking a
	 * third kind of guard, wiring it into nothing and putting it beside {@code OnlyTheSuperadmin}: the
	 * whole class stayed green, where the same mark alone on its route falls.
	 *
	 * <p><b>So each KIND is asked on its own.</b> One instance of every annotation carrying the mark is
	 * taken off the routes that wear it (the dispatcher says which, so there is no list), and a handler
	 * that wears that one annotation and nothing else is put to the door itself, as a plain member. The
	 * handler exists only here: it answers the door's own question about which annotations it carries,
	 * so what is measured is the door's reading and not a route's other guards. A kind the door never
	 * reads is let through and this falls, wherever the routes happen to put it.
	 *
	 * <p><b>What it still does not do</b>, written down rather than left to be found: it asks the door
	 * as a member who holds nothing, so it proves a kind is READ, not that it asks the right question.
	 * That half is the cases that cross two moderators and two rights.
	 */
	@Test
	void everyKindOfGuardIsShutToAPlainMemberOnItsOwnWhereverTheRoutesPutIt() throws Exception {
		Map<Class<? extends Annotation>, Annotation> kinds = new LinkedHashMap<>();

		mappings.getHandlerMethods().values().forEach(method -> Stream.of(method.getMethod().getAnnotations())
				.filter(one -> one.annotationType().isAnnotationPresent(AskedAtTheDoor.class))
				.forEach(one -> kinds.putIfAbsent(one.annotationType(), one)));

		assertThat(kinds)
				.as("no route wears an annotation carrying the mark at all, so this asks about nothing")
				.isNotEmpty();

		long member = db.sql("select id from account where email = ?").param(A_MEMBER)
				.query(Long.class).single();

		SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
				new WhoIsAsking.Member(member, "competitor", 0), null, List.of()));

		try {
			for (Annotation kind : kinds.values()) {
				HandlerMethod wearingOnlyThat = new HandlerMethod(new Object(),
						Object.class.getMethod("toString")) {
					@Override
					public <A extends Annotation> A getMethodAnnotation(Class<A> type) {
						return type.isInstance(kind) ? type.cast(kind) : null;
					}
				};
				MockHttpServletResponse answer = new MockHttpServletResponse();

				assertThat(door.preHandle(new MockHttpServletRequest(), answer, wearingOnlyThat))
						.as("a handler wearing only @%s was let through to a plain member; the door never"
								+ " reads it, and every route that wears it beside another guard has been"
								+ " passing the floor above on the other guard's refusal",
								kind.annotationType().getSimpleName())
						.isFalse();
				assertThat(answer.getStatus()).isEqualTo(404);
			}
		} finally {
			SecurityContextHolder.clearContext();
		}
	}

	/**
	 * A MODERATOR OF ONE SECTION PASSES EVERY DOOR OF IT AND NO DOOR OF ANOTHER, over every section the matrix holds and
	 * every route the door decides (owner, 26.12.2026: „Moderatori treba da imaju pune pristupe gornjim sekcijama, tako
	 * da je potrebno da imaju ukupno 7 kolona sa pravima”).
	 *
	 * <p>Both lists are derived: the sections off {@code admin_right}, the routes off the dispatcher, and which section a
	 * route belongs to off what it declares. A route of no section, which is the moderators' own, is shut to all seven.
	 *
	 * <p>That he is let through is asked of the door itself, because behind it a route may say 404 on its own account (an
	 * upload sent without its form); that he is refused is asked over HTTP as well. Which section a route DECLARES is
	 * held by the cases of that route and not here.
	 */
	@Test
	void aModeratorOfOneSectionPassesEveryDoorOfItAndNoDoorOfAnother() throws Exception {
		List<String> sections = db.sql("select code from admin_right order by code").query(String.class).list();
		Map<HandlerMethod, RequestMappingInfo> doors = new LinkedHashMap<>();
		mappings.getHandlerMethods().forEach((info, method) -> {
			if (theDoorDecides(method)) {
				doors.put(method, info);
			}
		});

		assertThat(sections).hasSize(7);
		assertThat(rightsRoutesAskFor()).as("a section with no door of its own is asked about nothing")
				.containsExactlyElementsOf(sections);

		for (String section : sections) {
			String moderator = "samo-" + section.replace(':', '-') + "@primer.rs";
			account(moderator, "moderator");
			ticked(moderator, section);

			long id = db.sql("select id from account where email = ?").param(moderator).query(Long.class).single();

			for (Map.Entry<HandlerMethod, RequestMappingInfo> one : doors.entrySet()) {
				RightIsNeeded declared = rightOf(one.getKey());
				boolean his = declared != null && declared.value().equals(section);

				assertThat(theDoorLets(id, one.getKey())).as("%s, asked by the moderator of %s", one, section)
						.isEqualTo(his);

				if (!his) {
					for (HttpMethod how : methodsOf(one.getValue()).toList()) {
						for (String pattern : pathsOf(one.getValue()).toList()) {
							assertThat(statusOf(new Route(how, theSweepsAddress(pattern)), moderator))
									.as("%s %s, asked by the moderator of %s", how, pattern, section).isEqualTo(404);
						}
					}
				}
			}
		}
	}

	private boolean theDoorLets(long moderator, HandlerMethod through) throws Exception {
		SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
				new WhoIsAsking.Member(moderator, "moderator", 0), null, List.of()));

		try {
			return door.preHandle(new MockHttpServletRequest(), new MockHttpServletResponse(), through);
		} finally {
			SecurityContextHolder.clearContext();
		}
	}

	/**
	 * NO ROUTE THE DOOR DECIDES HAS A SHAPE THE SWEEPS ABOVE CANNOT ASK ABOUT.
	 *
	 * <p><b>The sweeps read 404 as "the door refused" only while nothing else on the road can say
	 * 404.</b> They build an address out of the route (a word where a variable stands), send no
	 * body, no content type, and read the number. Shapes of route make that number mean
	 * nothing, because the dispatcher or the handler answers the same 404 whether the door ran or
	 * not, so knocking the door out of such a route leaves every sweep green:
	 * <ol>
	 * <li><b>anything the dispatcher refuses that request for, ASKED OF THE DISPATCHER</b> and not
	 * recognised by its spelling: a variable written with a pattern (the substitution leaves a brace
	 * behind and the address maps nothing), a {@code consumes} condition (415 before the door runs,
	 * which {@code NothingIsHereRatherThanAlmost} turns into 404), a {@code params} or a
	 * {@code headers} condition (nothing is mapped, and the sweeps get the 404 of an address that is
	 * not there). The request is built the way the sweeps build theirs and handed to
	 * {@code getHandler}, so a fifth kind of condition is caught the day it is written, with no list
	 * of kinds (measured on review of PR 686: a route with a {@code params} condition and its door
	 * knocked out left 22 cases passing);
	 * <li>a variable typed as an array or a collection: Spring converts the word into a list of one,
	 * the handler runs, and it may well say 404 itself where a {@code long} would have said 400;
	 * <li>a write with neither a required body nor a typed variable: with nothing to fail on, the
	 * handler runs and answers on its own account.
	 * </ol>
	 * The last two are read off the types the handler declares, which is the only place they are
	 * written.
	 *
	 * <p><b>This was written down as "the class is closed" and was not.</b> The third round on
	 * {@code PUT /api/events/{id}} measured it for every verb the portal maps and said no more than
	 * that; the four shapes above are what that measurement did not look at. The floor does not make
	 * the sweeps reach them, it makes the day one arrives visible: a guarded route of any of these
	 * shapes fails here, by name, until the sweep is taught the shape or the route is named below.
	 *
	 * <p><b>THREE GUARDED ROUTES HAVE ONE TODAY, measured 06.11.2026 by running this with an empty
	 * list</b>: {@code MemberInvitationApi#send}, {@code StatementApi#take} and
	 * {@code MemberDataWriteApi#correct}. So the sweeps do not measure the door on them, and the list
	 * in the assertion is the inventory of that, not a statement that they are safe. The inventory is
	 * asserted in both directions and not trimmed to pass. Whether each route's own class measures its
	 * door was measured on 07.11.2026 by taking the door off the route: {@code StatementApiTest} fails
	 * (25 cases, 1 failing, a moderator without the tick is no longer told the address is not there) and
	 * so does {@code MemberDataWriteApiTest} (37 cases, 1 failing). {@code MemberInvitationApi#send} was
	 * not measured here. {@code MemberDataWriteApi#correctUnnumbered} (10.11.2026, the same correction by
	 * the key of somebody with no member number) has the shape of {@code correct} for the same reason, and
	 * its door is measured by {@code UnnumberedMemberDataTest}, where the right over the payments alone is
	 * answered 404.
	 *
	 * <p><b>Derived from the dispatcher and from the types the handlers declare</b>, so it has no
	 * list.
	 */
	@Test
	void noRouteTheDoorDecidesHasAShapeTheSweepsCannotAskAbout() {
		List<String> blind = new ArrayList<>();

		mappings.getHandlerMethods().forEach((info, method) -> {
			if (!theDoorDecides(method)) {
				return;
			}

			String route = method.getBeanType().getSimpleName() + "#" + method.getMethod().getName();

			if (methodsOf(info).anyMatch(how -> pathsOf(info)
					.anyMatch(pattern -> !theDispatcherGivesTheSweepsRequestTo(method, how, pattern)))) {
				blind.add(route + " is not the handler the dispatcher gives the request the sweeps send");
			}
			if (Stream.of(method.getMethodParameters())
					.filter(one -> one.hasParameterAnnotation(PathVariable.class))
					.anyMatch(one -> one.getParameterType().isArray()
							|| Collection.class.isAssignableFrom(one.getParameterType()))) {
				blind.add(route + " takes a variable as an array or a collection");
			}
			if (methodsOf(info).anyMatch(how -> how != HttpMethod.GET && how != HttpMethod.DELETE)
					&& Stream.of(method.getMethodParameters()).noneMatch(one -> one.hasParameterAnnotation(RequestBody.class)
							&& one.getParameterAnnotation(RequestBody.class).required())
					&& Stream.of(method.getMethodParameters())
							.filter(one -> one.hasParameterAnnotation(PathVariable.class))
							.allMatch(one -> one.getParameterType() == String.class)) {
				blind.add(route + " is a write with no required body and no typed variable");
			}
		});

		assertThat(blind)
				.as("the sweeps read 404 as the door's refusal, and on these routes it is not; a route"
						+ " added with such a shape fails here, and so does one taken off the list")
				.containsExactlyInAnyOrder(
						"MemberInvitationApi#send is a write with no required body and no typed variable",
						"StatementApi#take is not the handler the dispatcher gives the request the sweeps send",
						"StatementApi#take is a write with no required body and no typed variable",
						"MemberDataWriteApi#correct is not the handler the dispatcher gives the request the sweeps send",
						"MemberDataWriteApi#correct is a write with no required body and no typed variable",
						"MemberDataWriteApi#correctUnnumbered is not the handler the dispatcher gives the request the sweeps send",
						"MemberDataWriteApi#correctUnnumbered is a write with no required body and no typed variable",
						"MemberPictureAndWordsApi#setThePicture is not the handler the dispatcher gives the request the sweeps send",
						"MemberPictureAndWordsApi#setThePicture is a write with no required body and no typed variable",
						"MemberPictureAndWordsApi#setTheWords is not the handler the dispatcher gives the request the sweeps send",
						"MemberPictureAndWordsApi#setTheWords is a write with no required body and no typed variable",
						/* 23.11.2026, V108: a league's mark is sent as multipart, the `consumes` condition the
						   sweeps' JSON request is refused by before the door runs. Its door is measured by
						   `LeagueMarkApiTest`, where a moderator over the teams and a member are answered 404. */
						"LeagueMarkApi#setTheMark is not the handler the dispatcher gives the request the sweeps send",
						/* 24.11.2026: the administration's choice of a member's category on his card „Podaci"
						   reads its body as bytes, the shape of `MemberDataWriteApi#correct` for the same reason.
						   Its door is measured by `MemberCategoryApiTest`, where a moderator over the payments
						   alone and the member himself are answered 404. */
						"MemberCategoryApi#choose is not the handler the dispatcher gives the request the sweeps send",
						"MemberCategoryApi#choose is a write with no required body and no typed variable",
						/* 24.11.2026, V111: a sponsor's logo is sent as multipart, as a league's mark is. Its door is measured
						   by `SponsorLogoApiTest`, where a moderator over the leagues and a member are answered 404. */
						"SponsorLogoApi#setTheLogo is not the handler the dispatcher gives the request the sweeps send",
						/* 27.12.2026, V150: the file of a race's course is sent as multipart too, and what stands at its points is
						   read after the course is found. Both doors are measured by `CoursesApiTest`, where a moderator
						   over the leagues and a member are answered 404. */
						"CourseWriteApi#put is not the handler the dispatcher gives the request the sweeps send",
						/* 25.11.2026, V112: a team's logo set by the administration is sent as multipart, as a league's mark
						   is. Its door is measured by `TeamLogoApiTest`, where a moderator over the teams' queue, a moderator
						   over the leagues and the team's own editor are answered 404. */
						"TeamLogoApi#setTheLogo is not the handler the dispatcher gives the request the sweeps send",
						/* 23.12.2026, V129: the three writes of a written page's draft take the address of the page, which
						   is a text and matches no page in the sweeps, and read their body after the page is found. Their
						   door is measured by `PageWriteApiTest`, where a moderator over the sponsors and a member are
						   answered 404 at the address of a page there is, in the bytes of an address there is not. */
						"PageWriteApi#save is a write with no required body and no typed variable",
						"PageWriteApi#restore is a write with no required body and no typed variable",
						"PageWriteApi#publish is a write with no required body and no typed variable",
						/* 23.12.2026: the English of one section of a draft, asked of the translator. Measured by
						   `PageTranslationApiTest`, where nobody without the right reaches the service. */
						"PageTranslationApi#translate is a write with no required body and no typed variable");
	}

	/**
	 * EVERY KEY A ROUTE TAKES IS AN {@code AKey}, EXCEPT WHERE THE DOOR DECIDES THE ROUTE - AND THERE
	 * IT MAY NOT BE ONE.
	 *
	 * <p><b>This is the floor under {@code AKey}, and the other half of {@link #NOT_AN_ID}.</b> A path
	 * variable typed as a number is bound by Spring before the handler runs, and a word in its place is
	 * answered 400 to everybody who is signed in while a number that matches no row is answered 404:
	 * the oracle ADL A8 forbids (the owner, 13.09.2026: the server need not give away even that an
	 * address exists). A route that arrives tomorrow with a {@code long} key is caught here on the day
	 * it is mapped, whatever its author remembers, and so is a key typed as anything else Spring
	 * converts - a date, an enumeration - because the only types an unguarded route may take are the
	 * text it validates itself and the key that cannot fail.
	 *
	 * <p><b>The routes the door decides are asked the opposite question, and that is the reason this
	 * floor has two halves.</b> The sweep above reads a 400 for {@link #NOT_AN_ID} as the proof that the
	 * door is what answered: the door runs before any variable is bound, so a plain member is told 404
	 * by it while anything downstream is told 400. {@code AKey} would make downstream a 404 too, and a
	 * door knocked out for one of those routes would go on looking shut. What that costs is known and
	 * accepted: somebody who holds the right is told 400 for a word there, and he is entitled to know
	 * the route exists.
	 *
	 * <p><b>Derived from the dispatcher and from the types the handlers declare</b>, so it has no list.
	 * It is not empty on either side, because a floor that found no key to ask about would be true
	 * of every portal.
	 */
	@Test
	void everyKeyARouteTakesIsAnAKeyUnlessTheDoorDecidesTheRoute() {
		List<KeyOf> keys = mappings.getHandlerMethods().values().stream().distinct()
				.flatMap(method -> Stream.of(method.getMethodParameters())
						.filter(p -> p.hasParameterAnnotation(PathVariable.class))
						.map(p -> new KeyOf(method, p.getParameterType())))
				.toList();

		assertThat(keys.stream().filter(one -> !one.guarded() && one.type() == AKey.class).count())
				.as("no route that no right guards takes an AKey, so the first half asks about nothing")
				.isPositive();
		assertThat(keys.stream().filter(one -> one.guarded() && one.type() != String.class).count())
				.as("no route the door decides takes a typed key, so the sweep above reads a 400 for"
						+ " nothing and the second half asks about nothing")
				.isPositive();

		assertThat(keys.stream().filter(one -> !one.guarded())
				.filter(one -> one.type() != AKey.class && one.type() != String.class).toList())
				.as("a route no right guards takes a key Spring converts on its own, so a word in its"
						+ " place is answered 400 before the handler runs while a number that matches no"
						+ " row is answered 404; it takes an AKey, or it takes the text and answers it"
						+ " itself")
				.isEmpty();

		assertThat(keys.stream().filter(KeyOf::guarded).filter(one -> one.type() == AKey.class).toList())
				.as("a route the door decides takes an AKey, which answers a word with the same 404 the"
						+ " door answers a plain member with, so the sweep above can no longer tell a"
						+ " door that answered from a door that was knocked out")
				.isEmpty();
	}

	/** One path variable of one handler, and whether a right decides that handler at the door. */
	private record KeyOf(HandlerMethod method, Class<?> type) {

		boolean guarded() {
			return theDoorDecides(method);
		}

		@Override
		public String toString() {
			return method.getBeanType().getSimpleName() + "#" + method.getMethod().getName()
					+ " takes its key as " + type.getSimpleName();
		}
	}

	/**
	 * NO CLASS THAT ASKS WHICH MEMBER IS ASKING BINDS A BODY AS AN ARGUMENT, EXCEPT WHERE THE DOOR
	 * DECIDES THE ROUTE.
	 *
	 * <p><b>This is the floor under {@code WhatWasSent}, and the other half of
	 * {@code ABodyIsReadAfterTheDoorOverRealHttpTest}.</b> A body bound with {@code @RequestBody} is read
	 * while the arguments are resolved, which is before the first line of the handler, so a handler that
	 * asks „has this account a member" has been told 400 for a body that is not JSON by the time it asks:
	 * a moderator who races for nobody learnt that a write lives at the address (ADL A8, owner,
	 * 13.09.2026: the server need not give away even that an address exists; register 166, nine routes,
	 * measured over a socket by PR 466). The socket case measures what a route ANSWERS; this holds the way
	 * a route is WRITTEN, so a tenth route with the same fault is caught on the day it is mapped, whatever
	 * its author remembers and with no list.
	 *
	 * <p><b>"Asks which member" is the type system answering</b>: {@link MemberOfAccount} is the one home
	 * of that question, so a class that holds one asks it - directly, or through a bean of the portal's
	 * that holds one, which is what {@link #asksWhichMember} reads. {@code MePasswordApi} is such a class
	 * since PDL P8 of 11.10.2026, and is not named: it asks whether the member behind the account HAS
	 * LAPSED, so it reads its body through {@link WhatWasSent} after that question and not as an argument
	 * before it. It asks nothing of an account that names no member, because a password belongs to the
	 * account and not to a member, so every signed in account that may use it is entitled to be told 400
	 * there; {@code ABodyIsReadAfterTheDoorOverRealHttpTest} leaves it out of the comparisons about an
	 * account that names no member by its name on the list of what a member who has never paid may do.
	 *
	 * <p><b>The routes the door decides are asked the opposite question, which is why this has two
	 * halves.</b> A route a right guards is refused by the door, in {@code preHandle}, before any argument
	 * is resolved, so a body bound there is bound only for somebody the door let through. {@code
	 * PaymentApi}'s confirmation is one: its class asks which member, and it binds its body, and that is
	 * right. Each half is not empty, because a floor that found nothing to ask about would be true of every
	 * portal.
	 */
	@Test
	void noClassThatAsksWhichMemberIsAskingBindsABodyAsAnArgumentUnlessTheDoorDecidesTheRoute() {
		List<HandlerMethod> inClassesThatAsk = mappings.getHandlerMethods().values().stream().distinct()
				.filter(method -> asksWhichMember(method.getBeanType()))
				.toList();

		assertThat(inClassesThatAsk.stream().map(HandlerMethod::getBeanType)
				.filter(type -> Stream.of(type.getDeclaredFields())
						.noneMatch(field -> field.getType() == MemberOfAccount.class))
				.count())
				.as("every class that asks which member holds a MemberOfAccount itself, so the half of"
						+ " the predicate that reads through a bean of the portal's asks about nothing")
				.isPositive();

		assertThat(inClassesThatAsk.stream().filter(method -> !theDoorDecides(method))
				.filter(method -> TheBodyOf.type(method).isPresent())
				.filter(method -> Stream.of(method.getMethodParameters())
						.anyMatch(one -> one.getParameterType() == WhatWasSent.class)).count())
				.as("no route in a class that asks which member reads its body after the question, so the"
						+ " first half asks about nothing")
				.isPositive();
		assertThat(inClassesThatAsk.stream().filter(method -> theDoorDecides(method))
				.filter(method -> Stream.of(method.getMethodParameters())
						.anyMatch(one -> one.hasParameterAnnotation(RequestBody.class))).count())
				.as("no route the door decides binds its body in a class that asks which member, so the"
						+ " exception below is an exception to nothing")
				.isPositive();

		assertThat(inClassesThatAsk.stream().filter(method -> !theDoorDecides(method))
				.filter(method -> Stream.of(method.getMethodParameters())
						.anyMatch(one -> one.hasParameterAnnotation(RequestBody.class)))
				.map(method -> method.getBeanType().getSimpleName() + "#" + method.getMethod().getName())
				.toList())
				.as("a route in a class that asks which member binds its body as an argument, so the body"
						+ " is read before the question and an account that names no member is told 400 for"
						+ " a body that is not JSON while a body that reads is told 404; it takes a"
						+ " WhatWasSent and reads it after the question")
				.isEmpty();
	}

	/**
	 * AND EVERY ROUTE UNDER {@code /api} EITHER NEEDS A RIGHT OR IS NAMED ON PURPOSE.
	 *
	 * <p><b>This is the floor under the mechanism itself, and it exists because the
	 * mechanism lets anything through by default.</b> A route written without the
	 * annotation is open to every signed in account, silently: measured on 13.09.2026, a
	 * route added with one happy case passed 1568 cases, and swapping the moderator in that
	 * case for a plain competitor passed too - he really was reading it. Without any case
	 * of its own the build still fell over, but on the coverage threshold and not on a
	 * sentence about permission, which is an objection that disappears the moment somebody
	 * writes the first case.
	 *
	 * <p>That is the same failure {@code ApiSecurity} is written backwards to avoid - shut
	 * unless opened by name - and {@code RightIsNeeded} names it as its own reason for
	 * existing. It cannot be fixed by defaulting to refusal here, because {@code /api/me}
	 * and signing in must answer without a right; so what is derived is the LIST, and the
	 * three that answer without one are named above. A fourth arrives at this line and
	 * asks for a decision once, instead of waiting to be found.
	 *
	 * <p>Compared exactly, both ways, which is what keeps the snapshot from being padded:
	 * a name here that is not a route fails as loudly as a route that is not named.
	 *
	 * <p><b>And it looks at EVERYTHING the controllers map, not at {@code /api}.</b> Written
	 * with that filter it closed the class only under {@code /api}, and one character outside
	 * it there is no interceptor ({@code addPathPatterns("/api/**")}), no chain asking for a
	 * session (the second one ends in {@code permitAll}) and, until this line changed, no
	 * floor either. Measured on 13.09.2026: a route mapped at {@code /cenovnik} without the
	 * annotation answered 200 to a stranger, and all 1572 cases stayed green.
	 *
	 * <p><b>AND "GUARDED" IS NO LONGER THE SAME SENTENCE AS "CARRIES
	 * {@code RightIsNeeded}", which is the correction of 14.09.2026.</b>
	 * {@code /api/moderators} is guarded and declares no right, because there is no tick
	 * that opens it and the owner refused to invent one („Ne treba ni da postoji kolona
	 * moderatori jer samo superadmin ima ta prava", PDL P28a, 13.08.2026, „Moderatori
	 * nemaju kolonu"). Read as before, this floor would have forced that route into the snapshot
	 * above as one that answers WITHOUT a guard, which is the exact opposite of the truth and would
	 * be a lie sitting inside the floor.
	 *
	 * <p><b>And it is not repaired with a list of the two annotation types.</b> That is
	 * the shape the repo measured and rejected on 05.09.2026: a list inside a floor is
	 * another thing somebody has to remember to extend, and the day a third kind of guard
	 * arrived this floor would go on passing while demanding that its routes be declared
	 * unguarded. What the question binds to instead is something the language already
	 * says - {@link #theDoorDecides} asks each annotation whether it is itself marked
	 * {@link AskedAtTheDoor} - so a third kind is counted on the day it is written, and
	 * nothing here names either of the two that exist.
	 *
	 * <p><b>AND IT KEYS BY THE PAIR AND NOT BY THE PATH, which is the correction of
	 * 19.09.2026 and was a hole rather than an untidiness.</b> The excuse used to be
	 * {@code READ_BY_ANYBODY.contains(path)}, which threw away the METHOD - so a route
	 * WRITING to an address anybody may read was excused by the address. Measured before the
	 * correction, on this branch: {@code @RightIsNeeded} taken off {@code POST /api/events},
	 * which is every signed in competitor writing the league's calendar, left this class and
	 * {@code ApiSecurityTest} and {@code OpenRoutesStayReadOnlyTest} all green - 28 cases,
	 * BUILD SUCCESS. Taken off {@code POST /api/races} it did the same.
	 *
	 * <p><b>Where the hole came from is worth a line, because half of it was repaired and
	 * the half in the guard was not.</b> Until 18.09.2026 the open list really did open every
	 * verb, and this filter was a true sentence about it. PR 295 narrowed the chain to
	 * {@code GET}, {@code HEAD} and {@code OPTIONS} on the day {@code /api/events} became the
	 * first address read by anybody and written by somebody. The chain stopped agreeing with
	 * this line that day, and nothing was measuring the difference.
	 *
	 * <p><b>And the verbs are not copied here.</b> {@link #privileges} asks the chain
	 * {@code ApiSecurity} built, so what is excused is exactly what is granted, and a fourth
	 * verb opened tomorrow needs no edit here. What the guard under this one holds is the
	 * other direction: that what the chain grants there is still the two reads and
	 * {@code OPTIONS} that somebody decided to open, and nothing beside them.
	 */
	@Test
	void everyRouteTheControllersMapEitherNeedsARightOrIsNamedHere() {
		List<String> withoutAGuard = mappings.getHandlerMethods().entrySet().stream()
				.filter(one -> !theDoorDecides(one.getValue()))
				.flatMap(one -> declaredMethodsOf(one.getKey())
						.flatMap(how -> pathsOf(one.getKey())
								.filter(path -> !anybodyMayDoThis(how, path))
								.map(path -> how + " " + path)))
				.distinct().sorted().toList();

		assertThat(withoutAGuard)
				.as("every route the portal maps is either open or decided at the door, which"
						+ " cannot be true while the portal serves who is asking")
				.isNotEmpty();

		assertThat(withoutAGuard)
				.as("a route neither opens itself by name nor is decided at the door. Under /api"
						+ " that means every signed in account reads it, a competitor included;"
						+ " OUTSIDE /api it means anybody at all does, signed in or not. If that is"
						+ " meant, it belongs in ANSWERS_WITHOUT_A_RIGHT with the reason beside it")
				.containsExactlyInAnyOrderElementsOf(ANSWERS_WITHOUT_A_RIGHT);
	}

	/**
	 * WHAT EACH OPEN LIST GRANTS, and there is a row here for EVERY list {@code ApiSecurity}
	 * declares rather than for the one somebody remembered.
	 *
	 * <p><b>This is a written snapshot and the floor under it is
	 * {@link #everyListOfOpenRoutes()}</b>, which asks the class for its lists instead of
	 * reading this. A list added to {@code ApiSecurity} with no row here fails on the line
	 * that compares the two sets, in both directions, so a third list cannot arrive
	 * unmeasured and a row for a list that has gone cannot sit here claiming to hold
	 * something.
	 *
	 * <p><b>The verbs themselves cannot be derived and that is the point of writing them.</b>
	 * What the chain grants is read off the chain; what somebody DECIDED to grant exists
	 * nowhere but in a sentence, so this is the sentence. The two lists say different things
	 * and the difference is the decision: {@code READ_BY_ANYBODY} opens {@code OPTIONS} as
	 * well, because „what is open by name has nothing to hide about which verbs it takes",
	 * and {@code READ_BY_ANYBODY_UNDER_A_NAME} does not, because an {@code Allow} answered at
	 * an address made of a digest is a sentence with no reader. Both reasons are written out
	 * in {@code ApiSecurity} beside the lists they belong to.
	 */
	private static final Map<String, List<String>> WHAT_EACH_OPEN_LIST_GRANTS = Map.of(
			"READ_BY_ANYBODY", List.of("GET", "HEAD", "OPTIONS"),
			"READ_BY_ANYBODY_UNDER_A_NAME", List.of("GET", "HEAD"),
			/* 26.12.2026: what is brought there is spent by being asked with, and a HEAD would spend it too. */
			"SPENT_BY_WHOEVER_COMES_BACK", List.of("GET"));

	/**
	 * EVERY LIST OF OPEN ROUTES {@code ApiSecurity} DECLARES, ASKED OF THE CLASS.
	 *
	 * <p><b>Nothing names a list here, and a review on 20.09.2026 is why.</b> Until that day
	 * the floor below ran over {@code READ_BY_ANYBODY} alone, which was true of the portal
	 * exactly while there was one list. B83 added a second, and the mutation that proved the
	 * gap took one line: replacing the two method-bearing rules for that list with a bare
	 * {@code .requestMatchers(openUnderAName).permitAll()} - which opens every verb there is
	 * on {@code /api/photos/&#123;name&#125;} - left 84 cases green and BUILD SUCCESS, while
	 * the same mutation over the FIRST list falls three times. The guard existed; the second
	 * list simply did not get it, and a third would not have got it either.
	 *
	 * <p><b>So the question is asked of the language.</b> Every {@code static final} field
	 * {@code ApiSecurity} declares whose type is {@link List} is a list of open routes, by
	 * the shape of the file: that class holds nothing else. A list added tomorrow is swept
	 * the day it is written, under any name, and one whose rows nobody decided on fails at
	 * the comparison with {@link #WHAT_EACH_OPEN_LIST_GRANTS} rather than passing quietly.
	 *
	 * <p><b>Its boundary, written down rather than left to be found:</b> a list of open
	 * routes kept somewhere other than a field of {@code ApiSecurity} - built inside the
	 * lambda, or read out of a property - is not seen here at all. What makes that visible is
	 * that this floor demands the field's own name in the snapshot, so a list that moved out
	 * of a field takes its row with it and the comparison falls.
	 */
	@SuppressWarnings("unchecked")
	private static Map<String, List<String>> everyListOfOpenRoutes() {
		Map<String, List<String>> lists = new LinkedHashMap<>();

		for (Field field : ApiSecurity.class.getDeclaredFields()) {
			if (!Modifier.isStatic(field.getModifiers()) || field.getType() != List.class) {
				continue;
			}

			field.setAccessible(true);

			try {
				lists.put(field.getName(), (List<String>) field.get(null));
			} catch (IllegalAccessException cannot) {
				throw new AssertionError("ApiSecurity." + field.getName() + " could not be read,"
						+ " so this floor cannot say which routes are open", cannot);
			}
		}

		return lists;
	}

	/**
	 * AND EVERY OPEN LIST GRANTS EXACTLY THE VERBS SOMEBODY DECIDED TO OPEN, WHICH IS THE
	 * FLOOR UNDER THE LINE ABOVE.
	 *
	 * <p>The excuse above asks {@link #privileges} rather than a list, and that is only worth
	 * anything while the evaluator really distinguishes one verb from another. An evaluator
	 * wired to the wrong chain, or answering yes to everything, would excuse every route on
	 * an open list - writes included - and the floor above would go back to passing on the
	 * very mutation it exists for, silently. Measured rather than assumed, and this is the
	 * case that measures it.
	 *
	 * <p><b>{@code OPTIONS} IS IN ONE OF THOSE LISTS AND IT IS NOT A READ, and this case said
	 * otherwise until a review on 19.09.2026.</b> Its name and its note both claimed
	 * „reading", while the line below has always demanded {@code OPTIONS} as well -
	 * {@code ApiSecurity} says so in as many words („AND OPTIONS, which is NOT a read and is
	 * opened anyway"), and the reason to leave it open is that class's own reasoning rather
	 * than a decision either journal records - a citation of the code, not of the journal:
	 * ApiSecurity.java ("nothing to hide about which verbs it takes, and" - one line there,
	 * so {@code grep -c -F} over {@code src/main} finds it once, where the sentence it ends
	 * runs across a line break and cannot be found by a search at all). (Neither journal has a decision saying so: the one place {@code OPTIONS} is
	 * discussed at all is a different case, a moderator route whose own existence leaked
	 * through the same {@code Allow} header, which that entry treats as a problem to close
	 * rather than a reason to leave anything open - a boundary worth naming, not a source
	 * for this one.) So the claim was narrower than the code, which is the shape of thing
	 * this whole branch exists to remove.
	 *
	 * <p><b>AND IT IS NO LONGER A CASE ABOUT ONE LIST, which is the correction of
	 * 20.09.2026</b> and the reason it is named as it is now. The note on
	 * {@link #everyListOfOpenRoutes()} carries the measurement: a second list had no floor at
	 * all, and writing a second case for it would have left a third list in the same place.
	 * What the two lists grant is different, so the snapshot is keyed by the field's name and
	 * not shared.
	 *
	 * <p><b>WHAT THIS FLOOR THEREFORE DOES NOT SEE, named rather than left to be found: a
	 * handler MAPPED for {@code OPTIONS} on an open path.</b> Measured on 19.09.2026 - an
	 * unguarded {@code @RequestMapping(method = OPTIONS)} on {@code /api/events} passes, and
	 * it passes correctly by this file's own rule, because the chain really does grant that
	 * verb there. Nothing maps one today and Spring answers {@code OPTIONS} itself out of the
	 * methods a path maps, so it would take a handler written on purpose; whoever writes one
	 * is deciding that an open path may answer a non-read without a guard, and this note is
	 * where that decision is owed. {@code HEAD} sits in the same list and is NOT a boundary,
	 * because {@code HEAD} is a read.
	 *
	 * <p>The verbs it asks about are {@link HttpMethod#values()}, which is the language's own
	 * enumeration rather than a fourth list; asserted non-trivial first, because a set of
	 * verbs holding no write would make every line below true while asking nothing.
	 */
	@Test
	void everyOpenListGrantsExactlyTheVerbsSomebodyDecidedToOpen() {
		List<String> everyVerbThereIs =
				Stream.of(HttpMethod.values()).map(HttpMethod::name).sorted().toList();

		assertThat(everyVerbThereIs)
				.as("the verbs asked about hold no write, so nothing below could fail")
				.contains("POST", "PUT", "PATCH", "DELETE");

		Map<String, List<String>> declared = everyListOfOpenRoutes();

		/* BOTH WAYS, which is what keeps the snapshot from being padded and from going
		   stale: a list ApiSecurity declares and nobody decided verbs for fails here, and so
		   does a name written here for a list that no longer exists. */
		assertThat(declared.keySet())
				.as("ApiSecurity declares a list of open routes that nobody has decided verbs"
						+ " for, or this snapshot names one it no longer declares. Either way"
						+ " the chain is opening something this floor is not measuring, which"
						+ " is exactly how READ_BY_ANYBODY_UNDER_A_NAME arrived with no floor"
						+ " of its own")
				.containsExactlyInAnyOrderElementsOf(WHAT_EACH_OPEN_LIST_GRANTS.keySet());

		for (Map.Entry<String, List<String>> list : declared.entrySet()) {
			List<String> decided = WHAT_EACH_OPEN_LIST_GRANTS.get(list.getKey());

			assertThat(list.getValue())
					.as("ApiSecurity.%s is empty, so this asks about nothing", list.getKey())
					.isNotEmpty();

			for (String open : list.getValue()) {
				assertThat(everyVerbThereIs.stream()
								.filter(how -> anybodyMayDoThis(how, open)).toList())
						.as("%s is on %s and is open for a verb nobody decided to open, or has"
								+ " stopped being open for one that was decided; whichever it is,"
								+ " the line that excuses routes on an open list is no longer"
								+ " excusing what ApiSecurity grants", open, list.getKey())
						.containsExactlyElementsOf(decided);

				/* AND A MAPPING THAT LIMITS NO VERB IS GRANTED NOTHING, which is the fact
				   `anybodyMayDoThis` leans on since the clause that used to assert it in code
				   was measured to be a belt with no buckle. `LIMITS_NO_VERB` is not a verb any
				   rule in `ApiSecurity` names, so the evaluator falls through to
				   `authenticated()` and denies a stranger. Pinned here rather than assumed: the
				   day that stops holding, `/error` would start borrowing an open path's excuse
				   and this says so first. */
				assertThat(anybodyMayDoThis(LIMITS_NO_VERB, open))
						.as("a mapping that limits no verb was granted %s by the chain, so the"
								+ " floor above would excuse one instead of making it name"
								+ " itself", open)
						.isFalse();
			}
		}
	}

	/**
	 * WHETHER A STRANGER MAY DO THIS VERB AT THIS ADDRESS BECAUSE THE ADDRESS IS OPEN.
	 *
	 * <p>Both halves are needed and each without the other is wrong. Without the list, every
	 * route {@code ApiSecurity} opens by name - signing in, registering, the two links out of
	 * a message - would excuse itself, and the snapshot above would lose the decisions it
	 * exists to hold; outside {@code /api} the second chain permits everything, so
	 * {@code /error} and anything mapped beside it would drop out too, which is exactly the
	 * hole of 13.09.2026 reopened. Without the evaluator, a write to an address anybody may
	 * READ is excused by the address, which is the hole this whole case is about.
	 *
	 * <p><b>A mapping that limits no verb is never excused, and what says so is the CHAIN and
	 * not a word written here.</b> A first draft opened with
	 * {@code !LIMITS_NO_VERB.equals(how)} and a sentence crediting it; a review on 19.09.2026
	 * measured that taking the clause out leaves the whole package green, because
	 * {@link #LIMITS_NO_VERB} is not a verb any rule in {@code ApiSecurity} names, so the
	 * evaluator falls through to {@code anyRequest().authenticated()} and denies it. The
	 * clause was a belt with no buckle beside a sentence crediting the belt, so it is gone
	 * and the fact it was standing in for is PINNED instead, in
	 * {@link #everyOpenListGrantsExactlyTheVerbsSomebodyDecidedToOpen} - which falls the day that
	 * fall-through stops holding, and a clause with no case never would have.
	 *
	 * <p><b>The boundary of reading the list as TEXT, written down because it is not
	 * obvious.</b> {@code contains(path)} compares literal strings, while the same entries
	 * reach the chain as Spring patterns. The day somebody widens an entry to
	 * {@code /api/events/**} - which {@code ApiSecurity}'s own note names as a move that was
	 * considered - the chain would open {@code GET /api/events/{id}} while this line would
	 * not excuse it, and the floor would demand it be named in the snapshot. That is a false
	 * alarm and not a hole: it errs towards asking for a decision, which is the direction
	 * this file is written in, and whoever widens the entry answers it once.
	 *
	 * <p><b>AND B83 IS THAT DAY ARRIVING, BY THE ROAD THE PARAGRAPH ABOVE NAMES.</b>
	 * {@code GET /api/photos/&#123;name&#125;} is read by anybody - it is how a picture is
	 * drawn on a page a visitor reads - and it is an address with a NAME in it, which is a
	 * shape {@link ApiSecurity#READ_BY_ANYBODY} cannot carry: three cases there require each
	 * of its entries to answer 200 as written and to be shut one segment further down, and
	 * this address is nothing as written and is the whole of what is open one segment
	 * further down. So it has a list of its own and this line reads both.
	 *
	 * <p><b>It is still read as TEXT and the boundary above is unchanged</b>, because the
	 * new list is written with the variable exactly as the controller maps it - one string
	 * in two places rather than two spellings of one rule. The alternative was to name the
	 * route in {@link #ANSWERS_WITHOUT_A_RIGHT}, and that would have been a false sentence:
	 * the list says a route „neither opens itself by name nor is decided at the door", while
	 * this one opens itself by name in the file that opens everything else.
	 *
	 * <p><b>AND NEITHER LIST IS NAMED HERE EITHER, which is the correction of 20.09.2026.</b>
	 * Written as two fields read by hand, a THIRD list would have had to be added to this
	 * line by whoever remembered it existed - and the finding of that day was that exactly
	 * such a remembering had already been missed once. {@link #everyListOfOpenRoutes()} asks
	 * {@code ApiSecurity} for its lists instead, so this excuse covers a list on the day it
	 * is declared.
	 */
	private boolean anybodyMayDoThis(String how, String path) {
		return everyListOfOpenRoutes().values().stream().anyMatch(open -> open.contains(path))
				&& privileges.isAllowed(null, path, how, null);
	}

	/** What the routes declare, asked of the dispatcher as objects rather than read as text. */
	private List<String> rightsRoutesAskFor() {
		return mappings.getHandlerMethods().values().stream()
				.map(RightsAtTheDoorTest::rightOf)
				.filter(Objects::nonNull)
				.map(RightIsNeeded::value)
				.distinct().sorted().toList();
	}

	/**
	 * AND THE ROUTES THOSE ARE, each as the METHOD it answers to and the address it
	 * answers at, with a sample value where a variable stands.
	 *
	 * <p><b>The method is part of a route, and until 18.09.2026 this file said it was
	 * not.</b> It gathered paths and asked every one of them with a {@code GET}, which was
	 * true of the portal exactly while no guarded route shared a path with anything else:
	 * the two that existed, {@code /api/moderators} and {@code /api/payments}, each had a
	 * path to themselves. {@code /api/events} is read by anybody and written by somebody,
	 * so a {@code GET} sent at it reaches the CALENDAR - and the two floors below would
	 * have been measuring the open route while reporting on the guarded one. Asked of
	 * {@code /api/events/1}, where only {@code PUT} and {@code DELETE} live, a {@code GET}
	 * is worse than wrong: {@code NothingIsHereRatherThanAlmost} turns the dispatcher's 405
	 * into a 404, which is the very number
	 * {@link #everyRouteTheDoorDecidesIsShutToACompetitorAlthoughHeIsSignedIn} demands, so
	 * that floor would have passed on a route it never reached.
	 *
	 * <p><b>Asked of the dispatcher rather than worked out from the annotation.</b>
	 * {@code RequestMappingInfo} already holds the methods a route answers to; reading
	 * {@code @PostMapping} and friends would be a list of annotation types inside a floor,
	 * which is the shape this file rejected on 05.09.2026 and again in
	 * {@link #theDoorDecides}.
	 */
	/**
	 * WHAT STANDS WHERE A PATH VARIABLE DOES, and it is not a number on purpose.
	 *
	 * <p>The sweep below asks every guarded route what a plain member gets, and reads 404
	 * as the door having refused him. With a NUMBER in that place those are not the same
	 * question: a route that looks the row up and answers 404 because it is not there says
	 * 404 whether the door decided or not, so the assertion is empty for it.
	 *
	 * <p>Measured 18.09.2026, and it was a real hole. Knocking the door out FOR DELETE
	 * ALONE left this whole class green, 17 cases, while every delete on the portal stood
	 * open to any signed-in member. The same mutation for PUT did fall, but by accident:
	 * the probe sends no body, so Spring answers 400 before the handler, which is not this
	 * file measuring anything either.
	 *
	 * <p>A word that cannot be a key changes the question. The door runs in
	 * {@code preHandle}, BEFORE any path variable is bound, so it still answers 404 to
	 * somebody it refuses; everything downstream answers 400, because nothing turns this
	 * into the {@code long} the method asks for. Refused and not-there stop being the same
	 * number, and the sweep goes back to measuring the door.
	 *
	 * <p>That holds for the routes THIS sweep asks about, which are the ones the door decides. A
	 * route no right guards takes an {@code AKey} and answers a word as an item that is not there, so
	 * the 400 is no longer what "downstream" says there - and {@link
	 * #everyKeyARouteTakesIsAnAKeyUnlessTheDoorDecidesTheRoute} is what keeps the two kinds of route
	 * on their own sides of that line.
	 */
	private static final String NOT_AN_ID = "nije-kljuc";

	private List<Route> routesTheDoorDecides() {
		return mappings.getHandlerMethods().entrySet().stream()
				.filter(one -> theDoorDecides(one.getValue()))
				.flatMap(one -> methodsOf(one.getKey())
						.flatMap(how -> pathsOf(one.getKey())
								.map(pattern -> new Route(how, theSweepsAddress(pattern)))))
				.distinct().sorted(Route.BY_ADDRESS).toList();
	}

	/** The address the sweeps send to a route written as this pattern: a word where a variable stands. */
	private static String theSweepsAddress(String pattern) {
		return pattern.replaceAll("\\{[^/}]*\\}", NOT_AN_ID).replace("**", NOT_AN_ID);
	}

	/**
	 * WHETHER THE DISPATCHER GIVES THE REQUEST THE SWEEPS SEND TO THIS HANDLER, asked of the dispatcher.
	 * The request is the sweeps' own: the route's verb, {@link #theSweepsAddress}, no body, no content
	 * type, no parameter and no header. A dispatcher that refuses it (a {@code consumes} it does not meet,
	 * a {@code params} or {@code headers} condition, an address that keeps a brace) or that gives it to
	 * another handler has answered something that is not the door, and the sweeps would read it as one.
	 */
	private boolean theDispatcherGivesTheSweepsRequestTo(HandlerMethod handler, HttpMethod how, String pattern) {
		MockHttpServletRequest asking = new MockHttpServletRequest(how.name(), theSweepsAddress(pattern));
		ServletRequestPathUtils.parseAndCache(asking);

		try {
			HandlerExecutionChain chain = mappings.getHandler(asking);

			return chain != null && ((HandlerMethod) chain.getHandler()).getMethod().equals(handler.getMethod());
		} catch (Exception refused) {
			return false;
		}
	}

	/** One route: the method it answers to and the address it answers at. */
	private record Route(HttpMethod how, String where) {

		private static final Comparator<Route> BY_ADDRESS =
				Comparator.comparing(Route::where).thenComparing(one -> one.how().name());

		@Override
		public String toString() {
			return how + " " + where;
		}
	}

	/**
	 * The methods a route answers to, or {@code GET} for one that limits none.
	 *
	 * <p>A mapping with no method condition answers every verb there is, so any of them
	 * would do and {@code GET} is the one the rest of this file already speaks. It is a
	 * real shape - {@code @RequestMapping} without a method writes it - and no guarded
	 * route on the portal has it today, which is why it is an answer here rather than a
	 * branch somebody has to remember.
	 */
	private static Stream<HttpMethod> methodsOf(RequestMappingInfo info) {
		Set<RequestMethod> declared = info.getMethodsCondition().getMethods();

		return declared.isEmpty() ? Stream.of(HttpMethod.GET)
				: declared.stream().map(one -> HttpMethod.valueOf(one.name()));
	}

	/** What a mapping that limits no verb is called where routes are keyed by one. */
	private static final String LIMITS_NO_VERB = "ANY";

	/**
	 * The verbs a mapping LIMITS ITSELF TO, as names, or {@link #LIMITS_NO_VERB} for one
	 * that limits none.
	 *
	 * <p><b>It is not {@link #methodsOf} and the difference is the whole point.</b> That one
	 * answers "which verb shall I send at this route" and a mapping limiting none may be
	 * asked with any, so it says {@code GET}. This one answers "which verbs does this route
	 * ANSWER", and {@code GET} would be a lie for a mapping that answers eight - the kind of
	 * lie that would let a {@code GET} named in a snapshot excuse the other seven.
	 */
	private static Stream<String> declaredMethodsOf(RequestMappingInfo info) {
		Set<RequestMethod> declared = info.getMethodsCondition().getMethods();

		return declared.isEmpty() ? Stream.of(LIMITS_NO_VERB)
				: declared.stream().map(RequestMethod::name);
	}

	private static RightIsNeeded rightOf(HandlerMethod method) {
		return method.getMethodAnnotation(RightIsNeeded.class);
	}

	/**
	 * WHETHER THIS ROUTE IS ONE THE DOOR DECIDES, ASKED OF THE ANNOTATIONS THEMSELVES.
	 *
	 * <p><b>There is no list of guard annotations here, and that is the whole of this
	 * method.</b> Until 14.09.2026 „guarded" and „carries {@code RightIsNeeded}" were the
	 * same sentence, because there was one kind of guard. {@code OnlyTheSuperadmin} is the
	 * second - {@code /api/moderators} is opened by no tick at all (owner, 13.08.2026,
	 * PDL P28a, 13.08.2026, „Moderatori nemaju kolonu"), so it can declare no right - and the
	 * obvious repair, a list of the two annotation types, is the shape the repo measured and
	 * rejected on 05.09.2026: a list inside a floor is another thing somebody has to remember to
	 * extend, and the day a third kind of guard is written this floor would go on passing while
	 * demanding that its routes be declared as answering WITHOUT a guard.
	 *
	 * <p>So what is asked is what the language already says. Each annotation on the method
	 * is asked whether it is itself marked {@code AskedAtTheDoor}, which is the mark
	 * {@code RightIsNeeded} and {@code OnlyTheSuperadmin} both carry and which a third kind
	 * carries by being written at all. Nothing here names either of them.
	 */
	private static boolean theDoorDecides(HandlerMethod method) {
		return Stream.of(method.getMethod().getAnnotations())
				.anyMatch(one -> one.annotationType().isAnnotationPresent(AskedAtTheDoor.class));
	}

	/**
	 * WHETHER A CLASS ASKS WHICH MEMBER IS BEHIND AN ACCOUNT, answered by the type system and not by a
	 * list of the classes or of the beans that ask it.
	 *
	 * <p>{@link MemberOfAccount} is the one home of the question, so a class that holds one asks it; and
	 * so does a class that holds a bean of the portal's which holds one. Since P8U that second shape is
	 * how a member's own write asks - through {@link ActiveMemberOrAdministration}, which turns away a
	 * member whose fee does not stand as well - and a predicate that read only the class's own fields
	 * let four classes fall out of this floor and out of {@code ABodyIsReadAfterTheDoorOverRealHttpTest}
	 * with nothing failing. One level deep, and only into beans of this portal's own package, because
	 * that is where the question lives.
	 */
	static boolean asksWhichMember(Class<?> controller) {
		return Stream.of(controller.getDeclaredFields()).map(Field::getType)
				.anyMatch(type -> type == MemberOfAccount.class
						|| type.getPackageName().startsWith("com.btl.portal")
						&& Stream.of(type.getDeclaredFields())
								.anyMatch(inner -> inner.getType() == MemberOfAccount.class));
	}

	private static Stream<String> pathsOf(RequestMappingInfo info) {
		PathPatternsRequestCondition patterns = info.getPathPatternsCondition();
		return patterns == null ? info.getDirectPaths().stream() : patterns.getPatternValues().stream();
	}
}
