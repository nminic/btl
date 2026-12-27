package com.btl.portal.web;

import com.btl.portal.domain.category.Category;
import com.btl.portal.domain.event.EventAddress;
import com.btl.portal.domain.event.WhatARaceCarries;
import com.btl.portal.domain.event.WhatARaceCarries.Figures;
import com.btl.portal.domain.event.WhatAnEventCarries;
import com.btl.portal.domain.mail.MailLanguage;
import com.btl.portal.domain.mail.Gender;
import com.btl.portal.domain.mail.WhatAResultChangeSays;
import com.btl.portal.domain.mail.WhatAResultChangeSays.Run;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.scoring.BtlScoreCalculator;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.verification.DecidingOnASubmission;
import com.btl.portal.domain.verification.HoldingAnItem;
import com.btl.portal.mail.WhatFailed;
import com.btl.portal.mail.Postman;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.MailException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * A MODERATOR ANSWERING SOMETHING IN THE QUEUE, AND HOLDING IT WHILE HE READS IT.
 *
 * <p>{@link VerificationApi} serves the queue and nothing could be done with what it
 * served: „Danas se red samo cita." This is the writing half, and it is three routes
 * because the owner's decision of 18.09.2026 is about two different acts - opening
 * something to read it, and answering it - and he attached a cost to each separately.
 *
 * <p><b>THE RIGHT IS ASKED OF THE ROW AND NOT OF THE ROUTE, which is the one thing this
 * file inherits from {@link VerificationApi} and may not lose.</b> That class says why at
 * length: {@link RightIsNeeded} names ONE code, the five queues are worked in THREE sections, and a
 * single code on the route would either shut it to the other two moderators or open every
 * queue to any one of them. So these routes carry no annotation either, they are named in
 * {@code RightsAtTheDoorTest.ANSWERS_WITHOUT_A_RIGHT} with that reason, and what opens an
 * item is {@code verification.right_code} - which the schema GENERATES as the section its tab is
 * worked in (V138) and keys to {@code admin_right(code)}, so the row itself carries the exact privilege that
 * opens it and nothing here re-derives it.
 *
 * <p><b>AND THE QUESTION IS „MAY HE MODERATE THIS ROW'S QUEUE", NEVER „DOES HE HOLD ANY
 * QUEUE AT ALL".</b> These are two sentences that behave identically against a fixture made
 * of a plain competitor, and they are the difference between a portal that works and one
 * where the moderator over the events decides payments. {@code aModeratorMayNotDecideAnItemInA
 * QueueHeDoesNotHold} is written with a moderator who genuinely holds {@code
 * entity:events} and is answered about a {@code profiles} row, because that is the only
 * shape in which the two sentences disagree.
 *
 * <p><b>THE REFUSAL IS 404 AND IT GOES DOWN {@code sendError}.</b> ADL A8, 13.09.2026: the
 * owner decided that a moderator without the privilege is refused with 404 and not 403 - the
 * journal words the entry that way, and it is not a sentence of his - because the
 * administration draws no screen a moderator may not open and the server must not be the
 * one place that says the address is there. {@link VerificationApi} measured what an
 * imitation costs - a status written onto the response came back 262 bytes with {@code
 * Content-Length: 0} while an address that maps nothing came back 412 and chunked, which is
 * an oracle for whether an address exists, one request per guess - so the body, the headers
 * and the length are written by the same code that writes them for an address that is not
 * there. <b>An item that does not exist and an item he may not moderate take the same road
 * for the same reason</b>: told apart, the key becomes an oracle for what is in the queue.
 *
 * <p><b>WHAT IS 409 AND WHY IT IS NOT 404.</b> Three refusals here are about the STATE of
 * something the moderator may perfectly well see, and answering them 404 would be a lie he
 * can catch: he has just been served that row by {@link VerificationApi}. Somebody else
 * reading it, an item already answered, and a queue this route cannot carry out are all
 * „the address is there and the thing you asked for cannot happen now", which is what 409
 * says. {@link PaymentApi} already answers 409 to the same shape of thing.
 *
 * <p><b>THIS ROUTE CARRIES OUT FOUR QUEUES OF THE FIVE NOW, AND THE ONE LEFT IS REFUSED
 * RATHER THAN RECORDED.</b> {@code profiles} and {@code teams} were the only two anything on
 * this server could put a row into; V30 gave {@code comments} a row of its own too
 * ({@code comment_submission}), and ADL A64's A3 is the owner saying this file should carry
 * it out rather than go on only serving its fields. V30 gave {@code schedule} the identical
 * shape ({@code schedule_proposal}) and this file carried that tab out too, from the same day
 * until PDL P10a, 22.09.2026 took the tab away: „Redova je pet, ne šest."
 *
 * <p><b>{@code results} was refused until this increment for a reason that has since been
 * answered, and it is worth saying which reason, because it was never „nobody has written
 * it".</b> It was ADL A36: „sta je unutar transakcije a sta posle nje nije odluceno", and
 * recording a decision while doing nothing else would have been worse than refusing - an
 * approved result that never enters the rankings (PDL P9, „Rezultat ulazi u rang liste tek
 * posle odobrenja") has left the queue for ever and reached nothing, the one outcome a screen
 * cannot undo. The owner answered it on 21.09.2026, choosing among three outcomes offered:
 * the result and the rankings are written inside the transaction and the ducats and the post
 * go after it (that is the journal's wording of the choice, not a sentence of his), by the
 * measure he set the same day - which half
 * outcome can repair itself. So the result is written inside the transaction and the letter
 * goes after it, and the two things V25 and V32 said this increment must carry with it are
 * carried: V47 widens {@code result.distance_km} and {@link
 * com.btl.portal.domain.ranking.Totals} was taught the same width.
 *
 * <p><b>{@code payments} is the one still refused</b>, and for the reason it always was: it
 * waits on the increment that lets a member reach that tab at all.
 *
 * <p><b>A RESULT IS APPROVED AS IT WILL BE COUNTED, AND THE MODERATOR MAY SET THE RUNNER'S
 * FIGURES HIMSELF.</b> Three things decide what an approved run is worth, and each has one
 * home:
 *
 * <ul>
 * <li><b>The race, as it stands now.</b> A figure the race fixes is read off the race at the
 * moment of approval, through {@link WhatARaceCarries#figuresOf} - the same function the
 * member's own report and correction are counted by and the same one
 * {@link VerificationApi} shows the moderator his queue through, so the screen and the
 * standings cannot disagree about it.
 * <li><b>The moderator's own figures, where he sets any</b> ({@link Answered#amended}). PDL
 * P9 lets the administration change „samo činjenične podatke (vreme, dužina, uspon, spust,
 * trka, link), nikad bodove direktno" (the record's wording of a decision that carries no
 * date), and the owner's decision of 30.08.2026 is that a change made at verification is
 * explained once, in the rulebook, and not beside each run. So the figures travel and the
 * points never do. On a race in the calendar the race and its kind are not his to change
 * here - only what the race leaves to the runner, which is all
 * {@link WhatARaceCarries#figuresOf} reads off the amendment.
 * <li><b>Whether the race has been run at all</b> (see {@link #howTheRunIsCounted}).
 * </ul>
 *
 * <p><b>A RUN ON A RACE THE CALENDAR DOES NOT HOLD IS APPROVED INTO THE CALENDAR, AND THE ANSWER
 * SAYS WHICH RACE IT IS COUNTED ON</b> (R3 of the results flows). PDL P9, in the record's
 * wording: „Član sme da unese trku koje nema u kalendaru. Tada administrator kreira događaj i
 * trku uz rezultat, i sve troje nastaje istovremeno." The owner's decision of 30.08.2026 made
 * that a road with two ways along it, in his own words: „Ja kad unesem događaj i trku prilikom
 * verifikacije rezultata prvog člana, kad odem da verifikujem drugom članu mogu da zamenim
 * njegov naziv događaja i izbor trke autocompletom sad već postojeće trke." So:
 *
 * <ul>
 * <li><b>{@link Answered#newRace}</b> makes the event and the race and counts the run on them,
 * with the names and the kind the moderator settled and the time he set: the member's kind was
 * a hint („član nagoveštava vrstu, administrator odlučuje", the record's wording), and on a race
 * to a limit the time is the race's limit („a ja ću lako promeniti njegovo vreme sa recimo
 * 23:23:15 na 24:00:00", the owner).
 * <li><b>{@link Answered#raceId}</b> counts it on a race the calendar already holds, chosen by
 * the moderator, and the race answers for what it fixes, exactly as it does for a run sent
 * from the calendar.
 * <li><b>Neither</b> is refused ({@link #THE_RACE_IS_NOT_IN_THE_CALENDAR}), and so is either one
 * anywhere else - beside a refusal, on another tab, on a run whose race the calendar holds
 * already, or both at once.
 * </ul>
 *
 * <p>The event, the race, the result and the submission pointing at them are written after the
 * row is claimed and inside the one transaction, and the letter after it has committed: ADL O14,
 * the owner's choice of 21.09.2026, in the record's wording, „u transakciji su rezultat, rang
 * liste, trka i događaj ako nastaju". Duplicates are not prevented - ADL, owner, 11.09.2026, the
 * cost he accepted, in the record's wording: „kalendar dobija trke koje niko nije planirao, i
 * duplikati se ne sprečavaju" - <b>but an event is not made a second time: a name and a year
 * that already have an event put the new race on that event</b>, and so does an event the
 * moderator chooses (PDL P9, owner, 19.10.2026, „Isti naziv ne pravi drugi događaj" and „Nova trka
 * na postojećem događaju"; {@link NewRace} carries his words). Until that decision the approval
 * was refused there instead, by his answer of 10.10.2026, which the new one overturns.
 *
 * <p><b>NOR IS A RACE MADE A SECOND TIME, from 23.10.2026.</b> The cost above is overtaken for a race of
 * one name, one day and one measure: when the event the race goes on already has such a race, the run
 * goes on it (PDL P9, owner, 23.10.2026, „„Bez duple trke" važi i kod ODOBRAVANJA prijavljenog rezultata:
 * kad je ime trke otkucano, a trka istog imena, istog dana i iste mere postoji u izdanju, rezultat ide
 * na nju (isti ključ kao PR 637)"). Names that differ still make a race of their own. The key is
 * {@link TheRaceAnEventAlreadyHas}, asked in {@link #aRaceOnTheEvent}.
 *
 * <p><b>THE CONTRADICTION BESIDE {@code comments} IS SETTLED, NOT STILL OPEN.</b> PDL („ne
 * odbija nego brise, a napomena je neobavezna") and V9's {@code verification_refusal_says_why}
 * used to disagree, and it stood recorded in {@code PENDING.md} rather than resolved because
 * the queue held no row to settle it against. V30 resolves it the PDL way, by the owner's own
 * hand (ADL A64 A4): the constraint now carries an exception for {@code queue = 'comments'},
 * and {@link DecidingOnASubmission.Submission#reasonIsOptional} is how this file tells the
 * domain layer which row that is. What follows for THIS class is that a refusal of a comments
 * item never reaches {@link #tell} - see {@link #write} - because PDL P22, „Jedini red bez
 * njega je red komentara, gde se ne odbija nego brise, a napomena je neobavezna i namenjena
 * moderatorima" says the note is not a reason owed to the member the other four
 * queues owe one to.
 *
 * <p><b>THE SEASON A TEAM STARTS IN IS THE ONE ITS PROPOSAL WAS SENT FOR,
 * {@link SeasonClock#seasonAProposedTeamIsOf}, AND NOT THE ONE OF THE DAY IT IS APPROVED.</b> Owner,
 * 22.12.2026 (PDL P13, (e)): „Predlog novog tima poslat do 31. marta, a odobren posle, važi za tekuću
 * sezonu: računa se dan kad je predlog poslat, da član ne trpi zbog čekanja.” The day it was sent is
 * {@code verification.raised_at}, which {@link TeamWriteApi} writes with the moment it let him in.
 * Until that day this read the clock of the approval, on V11's sentence that the season „is decided by
 * when it is APPROVED and not by when it was asked for", which the decision reverses. <b>It is read
 * ONCE here and used for the season the founder must hold, the team and the founder's membership</b>,
 * so the three cannot come apart.
 *
 * <p><b>THE PICTURE IS CLEARED WHATEVER THE ANSWER IS, and the schema is what insists.</b>
 * {@code verification_decided_keeps_no_photo} - „state = 'waiting' or photo_id is null" -
 * means a decided row cannot hold one, so this is not a courtesy but the only way the update
 * succeeds. An approved profile picture is moved onto the member first ({@code
 * competitor.photo_id}), which is what approving one means; a refused one is simply let go,
 * and a {@code photo} row no holder points at is one {@link PhotoApi} does not serve - „a
 * row no holder points at is absent by the same sentence". <b>What is NOT here:</b> the FILE
 * on the disk. V9 says so itself - „that the FILE leaves the disk with it is the deleting
 * code's to do, and it is written down here so nobody reads this constraint as the whole of
 * it" - and the deleting code does not exist yet on either road, so this route would be the
 * first and only place doing it. That is its own work.
 *
 * <p><b>A DECISION ABOUT A PICTURE IS A DECISION ABOUT THE PICTURE THE MODERATOR SAW, and the
 * answer says which that was ({@link Answered#seenPhotoId} and {@link Answered#seenCrop}: the key
 * and the circle).</b> PDL, the owner's answer of
 * 10.10.2026 about approving, in the record's wording: „Odobrava se samo slika koju je moderator
 * video (odluka nosi otisak; promenjena slika se odbija rečenicom)." And his answer of the same
 * day about refusing, which he chose between the outcomes offered: „Obe odluke o profilnoj slici,
 * odobravanje i odbijanje, važe samo za sliku koju je moderator video; ako je slika u međuvremenu
 * promenjena, odluka se odbija istom rečenicom „Slika je promenjena, pogledaj je ponovo." i red
 * ostaje." The cost accepted earlier stands beside it unchanged (PDL, 27.09.2026, the boundary
 * the record names, in its wording and not in a sentence of his): „ako član pregazi sliku dok je
 * moderator gleda, red mu se promeni pod rukom; po pravilu da red ostaje jedan to je
 * prihvatljivo." What is new is only what that costs the moderator: until this decision his press
 * published the NEW picture, which nobody had looked at, and the league has members under age.
 *
 * <p><b>HOW IT IS CARRIED OUT IS MY CHOICE AND NOT THE OWNER'S: he chose the outcome.</b> A decision
 * about a picture TAKES THE ROW AND THEN LOOKS ({@link #whyThePictureIsNotTheOneHeSaw}), before any
 * other statement: one statement locks the waiting row ({@code select ... for update}), and the NEXT
 * one reads the picture the row holds now, its key and its circle, and compares both with what was
 * named. A question asked in Java with no lock taken first would be a check-then-act, the shape
 * {@code VerificationDecisionConcurrencyTest} measured to pass every sequential case and fail only
 * under concurrency. Nothing is asked of the row before the lock except the shape of the request
 * ({@link #whyThePictureIsNotNamedRight}), which needs no lock.
 *
 * <p><b>TWO STATEMENTS AND NOT ONE, AND THAT IS MEASURED AND NOT READ</b> (10.10.2026, a real
 * PostgreSQL, the member's circle moved while the readers were stopped behind the row's lock). One
 * statement that locked the row and read the circle through a join to {@code photo} saw the OLD
 * circle (0.30000000), and an {@code update} that joined {@code photo} and had waited for the same
 * lock updated its row all the same, with the circle moved under it. Under READ COMMITTED a
 * statement that waited re-checks the locked row and not the tables joined to it. The same lock
 * followed by a read in a statement of its own saw the NEW circle (0.12500000), because that
 * statement takes its snapshot after the wait. The key is a column of the locked row and would
 * have survived being compared in the claim, but a print compared half in one place and half in
 * another is two homes for one fact, so both halves are compared here and the claim is the plain
 * claim by state again. The case that holds it is {@code
 * AMemberSendsAnotherPictureWhileTheDecisionWaitsTest#aCircleMovedWhileTheDecisionWaitsForTheRowIsNotDecided}:
 * with the circle read by a join in the locking statement it answers something other than 409.
 *
 * <p><b>THE MEMBER IS HELD BEFORE HIS CARD</b> ({@link #theMemberIsHeldBeforeHisCard}, finding N2 of the review of
 * PR 975), by every decision, and by every other act that takes the two: his deletion, which holds him and takes his
 * cards by cascade, his own change of his profile, his taking down of a picture or of a rating, the administration's
 * change of his picture and words, and the cancellation of his season. Until 23.12.2026 a decision took the card and
 * then the member, and against a deletion that was {@code deadlock detected} for every kind of card and both answers.
 *
 * <p><b>THE ORDER BEHIND THE CARD IS THE MEMBER'S OWN.</b> {@code MePhotoApi.send} takes this row
 * {@code for update} first and writes the picture or the circle after, so a decision that takes
 * this row before anything it reads waits for a send that is in the middle of its work and is never inside one, and
 * the two cannot each hold what the other wants (a send only names the member, which the decision's hold on him lets
 * through). A second moderator meets the first at the same
 * lock and finds the row no longer waiting, which the claim then answers as it always did.
 *
 * <p><b>A DECISION ABOUT A TEXT IS A DECISION ABOUT THE TEXT THE MODERATOR READ, THE SAME WAY</b>
 * ({@link Answered#seenText}). PDL P11, 18.10.2026, recorded as derived from the owner's „isto kao za
 * sliku" and from his answer of 10.10.2026 about the picture (told to him, he may object): „Odluka
 * moderatora o tekstu važi samo za tekst koji je video. Ako je član u međuvremenu poslao nov tekst,
 * odluka se odbija rečenicom da je tekst promenjen i da ga pogleda ponovo." <b>Measured on a real
 * PostgreSQL on 18.10.2026 by the review of PR 560, before this existed:</b> with the row held
 * {@code for update} from a second connection, a decision stood behind it, a correction was written
 * over the row and committed, and the decision then answered 200 with the row {@code approved}
 * carrying the NEW words and the profile carrying the OLD ones - the words this route had read before
 * the wait. Since a new text overwrites the row that waits (the same day), the row is no longer a
 * fixed thing under a decision, and a text is taken and then looked at exactly as a picture is
 * ({@link #whyTheTextIsNotTheOneHeRead}); what is published is the text that was compared.
 *
 * <p><b>WHAT THE MEMBER IS TOLD, AND WHAT HE IS NOT.</b> A refusal reaches his inbox with
 * the reason in it, from every queue and not only from his profile: PDL P22, 15.08.2026,
 * „Poruka o odbijanju ide sa svih redova verifikacije, ne samo sa trkackog profila". The
 * same decision says where it lands - the reason reaches the inbox of whoever sent the item
 * in - but that is a SECOND sentence further down, and joining the two with an ellipsis left
 * a quotation that exists nowhere, which is what the citation floor caught.
 * An approved team reaches him too, which
 * is the owner's own sentence of 03.08.2026: „clanu odmah treba da stigne obavestenje u
 * portal inboks da je njihov tim prihvacen i od tog trenutka imaju Admin prava za svoj tim".
 * An approved PROFILE does not, and that is
 * absence rather than omission - nothing decided that it should, and ADL P-javno's rule is
 * to leave out rather than to serve „za svaki slucaj".
 *
 * <p><b>The message names the PORTAL and not the moderator.</b> Who decided is kept on the
 * row ({@code decided_by_name}, V9) because „a decision is the same shape of fact: it was
 * made, it stays made, and it says by whom"; whether the member is shown that name is a
 * different question and nothing has answered it. Told under the portal's name the answer is
 * complete and no name has been handed out that nobody decided to hand out.
 *
 * <p><b>AND A ROW MAY BE ABOUT NOBODY, which is ordinary rather than a curiosity.</b> V9
 * makes {@code competitor_id} nullable on purpose - „A payment waiting to be recognised may
 * be about a person who is not one yet" - so a decision must not fall over a row that names
 * no member, and there is simply nobody to write to. The same is true of the moderator whose
 * hold the superadmin takes away: V23 says an account naming no member is the ordinary case
 * for a moderator who does not race, so he is told if there is an inbox to tell and the hold
 * is taken away either way. Both are cases rather than branches nobody reaches.
 */
@RestController
class VerificationWriteApi {

	private static final Logger LOG = LoggerFactory.getLogger(VerificationWriteApi.class);

	/** {@code verification.queue} for the four tabs this route can carry out. */
	private static final String PROFILES = "profiles";

	private static final String TEAMS = "teams";

	/** ADL A64, 22.09.2026: the row whose refusal needs no reason (A4) and whose approval
	 *  publishes a row into {@code event_comment} rather than refusing 409 (A3). */
	private static final String COMMENTS = "comments";

	/** V10's own tab, and the one whose approval writes the first {@code result} row this
	 *  server has ever written. */
	private static final String RESULTS = "results";

	/**
	 * THE TABS AN APPROVAL HERE KNOWS WHAT TO DO WITH.
	 *
	 * <p>A written list, and the floor under it asks the DATABASE for every queue there is
	 * (what {@code verification.right_code} is generated from) and requires each one to be either carried
	 * out or refused with the reason below. A sixth tab, or a fifth that grows a
	 * consequence, fails that case until somebody decides what it means - which is the
	 * opposite of a list that quietly goes on being four-fifths right.
	 *
	 * <p>A fourth name stood here from V30 until PDL P10a, 22.09.2026: {@code SCHEDULE}, the
	 * row whose approval moved an event and its races (ADL A64 A3). The tab left „Redova je
	 * pet, ne šest", and {@code moveTheEvent}, {@code scheduleMoveBehind} and
	 * {@code ScheduleMove} left with it rather than standing here unreachable.
	 *
	 * <p><b>{@code RESULTS} joined it on the day ADL A36's boundary stopped being open.</b>
	 * The reason this tab was refused was never that nobody had written the code: it was that
	 * „sta je unutar transakcije a sta posle nje nije odluceno", and an approved result that
	 * never entered the rankings would have left the queue for ever and reached nothing. The
	 * owner answered it on 21.09.2026, choosing among three outcomes offered: the result and
	 * the rankings inside the transaction, the ducats and the post after it (the journal's
	 * wording of the choice, not a sentence of his) - by the measure he set the same day,
	 * which of the half outcomes
	 * can repair itself: a result without its post is repaired by sending it again, a ducat
	 * without its result is not. So this class now writes the result inside and posts outside,
	 * and {@code payments} is the one name left out, still waiting on the increment that lets
	 * a member reach that tab at all.
	 */
	private static final Set<String> CARRIED_OUT_HERE = Set.of(PROFILES, TEAMS, COMMENTS, RESULTS);

	private static final String NOT_DECIDED_ON_THIS_PORTAL_YET =
			"Odluka o ovom redu još nije uvedena.";

	private static final String SOMEBODY_ELSE_IS_READING_IT =
			"Stavku trenutno drži drugi moderator.";

	private static final String SOMEBODY_ANSWERED_IT_ALREADY = "O stavci je već odlučeno.";

	private static final String A_REFUSAL_NEEDS_A_REASON = "Uz odbijanje je razlog obavezan.";

	private static final String THE_FORM_IS_NOT_COMPLETE = "Forma nije popunjena.";

	/**
	 * FIGURES NOBODY RAN: approved, the run would be worth more than any run can be
	 * ({@link PointsOfARun#THE_MOST_A_RUN_IS_WORTH}; PDL P4, owner, 10.10.2026, „Nikad broj bodova nece biti
	 * veci nego trocifren uz jos dve decimale", refused at the approval as the record derives beside it).
	 * Until then the approval met {@code numeric(8,2)} and answered 500 with nothing written. Asked of the
	 * points the approval is about to write, so the moderator's own figures, the runner's and the race's
	 * are one question ({@link TheRunIsImpossible}). The words are the owner's choice of 23.11.2026, made among
	 * those offered (PDL anchor „Nemoguć rezultat").
	 */
	private static final String THE_RUN_IS_IMPOSSIBLE = "Nemoguć rezultat.";

	private static final String THE_NAME_IS_TAKEN = "Tim sa tim nazivom već postoji.";

	private static final String HE_IS_ALREADY_IN_A_TEAM = "Osnivač je već u nekom timu.";

	/**
	 * THE FOUNDER HAS NOT PAID THE SEASON THE TEAM WOULD TAKE HIM IN FOR, SAID TO THE MODERATOR
	 * WHO IS ABOUT TO APPROVE IT.
	 *
	 * <p>PDL, ODLUKA 31.10.2026, owner, on the entry of 30.10.2026 („U prelaznom roku svaki ulaz u
	 * tim traži plaćenu narednu sezonu"): the item stays in the queue, and the moderator reads,
	 * word for word, „Osnivač nije platio članarinu za sezonu [sezona]." It is the member's own
	 * sentence turned toward the person who decides, because the member's („ulaziš kad platiš")
	 * addresses the founder and this reader is not he. A method and not a constant, because it
	 * carries the season, the same way the other sentences of this file that carry a value are
	 * written.
	 */
	static String theFounderHasNotPaidReads(int season) {
		return "Osnivač nije platio članarinu za sezonu " + season + ".";
	}

	/**
	 * THE PICTURE THE MODERATOR SAW IS NOT THE ONE THE ROW HOLDS NOW: NOTHING IS DECIDED AND THE ROW
	 * STAYS.
	 *
	 * <p>The owner's sentence, PDL 10.10.2026, said whole: „Slika je promenjena, pogledaj je
	 * ponovo." The same one for both answers, the approval and the refusal („odluka se odbija
	 * istom rečenicom"). 409 for the reason the head of this class gives: he can see the row, and
	 * what he asked for cannot happen as he asked it.
	 *
	 * <p><b>A sentence of the server, like every refusal of this route, and not a code the screen
	 * looks up</b> (the head of {@code admin/verificationWrites.ts} says why this route answers in
	 * words). So the dictionary has no key for it and there is no English one: every other sentence
	 * of this route is Serbian only as well. The words are the ones of the outcome he chose, so
	 * they are written here as the record has them, full stop included.
	 */
	private static final String THE_PICTURE_WAS_CHANGED = "Slika je promenjena, pogledaj je ponovo.";

	/**
	 * THE CHANGE OF A TEAM THE MODERATOR SAW IS NOT THE ONE THE CARD HOLDS NOW: NOTHING IS DECIDED AND
	 * THE CARD STAYS.
	 *
	 * <p>The sentence is <b>mine, in the shape of the picture's and the text's</b> ({@link
	 * #THE_PICTURE_WAS_CHANGED}, {@link #THE_TEXT_WAS_CHANGED}), and there is no sentence of the owner's
	 * for it: the owner decided that a second change of a team replaces the first that waits (PDL P13,
	 * [ODLUKA 23.11.2026], „nova zamenjuje staru"), and the moderator who has the older one open must not
	 * be able to approve it over the newer one nobody showed him. 409, for the reason the head of this
	 * class gives. One sentence for the approval and for the refusal, as the picture's is.
	 */
	private static final String THE_CHANGE_OF_THE_TEAM_WAS_CHANGED =
			"Izmena tima je promenjena, pogledaj je ponovo.";

	/**
	 * THE WORDS OF A TEAM BESIDE A DECISION THAT IS NOT ABOUT ONE: a form fault, so 400, as the picture's
	 * and the text's are.
	 */
	private static final String A_SEEN_TEAM_GOES_WITH_A_DECISION_ABOUT_ONE =
			"Viđen tim se zadaje samo uz odluku o timu.";

	/**
	 * THE KEY OR THE CIRCLE OF A SEEN PICTURE BESIDE A DECISION THAT HAS NO PICTURE: a form fault,
	 * so 400.
	 *
	 * <p>The rule this route keeps for every field that rides with one kind of decision only
	 * ({@link #AN_AMENDMENT_GOES_WITH_AN_APPROVED_RUN}, {@link
	 * #A_RACE_IS_NAMED_ONLY_FOR_A_RUN_NOT_IN_THE_CALENDAR}): taken and quietly dropped, it would
	 * tell whoever sent it that it was kept. Nothing on the portal sends one there; the sentence is
	 * for a request that did not come from the screen.
	 */
	private static final String A_SEEN_PICTURE_GOES_WITH_A_DECISION_ABOUT_ONE =
			"Viđena slika se zadaje samo uz odluku o slici.";

	/**
	 * THE CIRCLE THE MODERATOR SET BESIDE ANYTHING BUT AN APPROVAL OF A PICTURE: a form fault, so 400, for
	 * the reason {@link #A_SEEN_PICTURE_GOES_WITH_A_DECISION_ABOUT_ONE} gives. A refusal publishes nothing,
	 * so a circle sent with one would be dropped, and a row with no picture has nothing to cut. <b>And a proof
	 * of a run is no picture to cut either</b> (PDL: „Slika uz rezultat (dokaz sa sata) se zato ni ne
	 * kropuje"): an approval of a results row writes no circle, so one sent beside it would be taken and
	 * dropped, which is what the sentence above refuses. The sentence is mine, in the shape of the others of
	 * this route; nothing on the portal sends one there.
	 */
	private static final String A_CIRCLE_GOES_WITH_AN_APPROVED_PICTURE =
			"Krug se zadaje samo uz odobravanje slike.";

	/**
	 * THE TEXT THE MODERATOR READ IS NOT THE ONE THE ROW HOLDS NOW: NOTHING IS DECIDED AND THE ROW
	 * STAYS, WAITING WITH THE NEW TEXT.
	 *
	 * <p>PDL P11, 18.10.2026, derived from the owner's „isto kao za sliku" and from his answer of
	 * 10.10.2026 about the picture and recorded as such (rečeno vlasniku, može da prigovori): „Odluka
	 * moderatora o tekstu važi samo za tekst koji je video. Ako je član u međuvremenu poslao nov
	 * tekst, odluka se odbija rečenicom da je tekst promenjen i da ga pogleda ponovo." The sentence
	 * below is the assistant's wording of that, in the form of the picture's
	 * ({@link #THE_PICTURE_WAS_CHANGED}), not a sentence of the owner's. The same one for both
	 * answers, as the picture's is, and 409 for the reason the head of this class gives.
	 *
	 * <p>Like every refusal of this route it is a sentence the screen draws as it came back, so the
	 * dictionary has no key for it.
	 */
	private static final String THE_TEXT_WAS_CHANGED = "Tekst je promenjen, pogledaj ga ponovo.";

	/**
	 * THE SEEN TEXT BESIDE A DECISION THAT HAS NO TEXT: a form fault, so 400, for the reason {@link
	 * #A_SEEN_PICTURE_GOES_WITH_A_DECISION_ABOUT_ONE} gives.
	 */
	private static final String A_SEEN_TEXT_GOES_WITH_A_DECISION_ABOUT_ONE =
			"Viđeni tekst se zadaje samo uz odluku o tekstu.";

	/**
	 * THE RUN THE MODERATOR SAW IS NOT THE ONE THE ROW HOLDS NOW: NOTHING IS DECIDED AND THE ROW STAYS,
	 * WAITING AS THE MEMBER LEFT IT.
	 *
	 * <p>A member may change a run of his that waits ({@link ResultWriteApi}; the owner, 27.12.2026: „Zasto to
	 * ne bi odmah radio?"), and a moderator must not approve figures he has not seen: PDL, 27.08.2026, gives
	 * it as the reason a corrected result goes to the end of the queue, „jer bi ga inače moderator koji je već
	 * pročitao stare brojeve mogao odobriti sa novima koje nije video". The sentence is mine, in the shape of
	 * the picture's, the text's and the team's, and 409 for the reason the head of this class gives.
	 */
	private static final String THE_RUN_WAS_CHANGED = "Prijava je promenjena, pogledaj je ponovo.";

	/**
	 * THE MOMENT OF A SEEN RUN BESIDE A DECISION THAT IS NOT ABOUT ONE: a form fault, so 400, for the reason
	 * {@link #A_SEEN_PICTURE_GOES_WITH_A_DECISION_ABOUT_ONE} gives.
	 */
	private static final String A_SEEN_RUN_GOES_WITH_A_DECISION_ABOUT_ONE =
			"Viđena prijava se zadaje samo uz odluku o prijavi rezultata.";

	/**
	 * A RUN ON A RACE THE CALENDAR DOES NOT HOLD IS NOT APPROVED BY A PLAIN YES: THE ANSWER HAS
	 * TO SAY WHICH RACE IT IS COUNTED ON.
	 *
	 * <p>Since R3 of the results flows such a run is approved here, on one of two roads the
	 * answer names ({@link Answered#newRace} or {@link Answered#raceId}, see the head of this
	 * class). An approval that names neither is refused, which is the owner's answer of
	 * 10.10.2026, choosing between the outcomes offered and in the record's wording: „red NOVO se
	 * odobrava samo kroz panel u kom se upisuje ili bira trka". Until that answer it was a choice
	 * made with the plan of R3, for a reason that still holds: an approval that wrote an event and
	 * a race into the public calendar out of what the member typed, with nobody having said so,
	 * would be a field left out that quietly changed something (ADL A8, owner, 19.09.2026:
	 * „Izostavljeno polje nikad ne sme tiho da promeni vrednost"). It is 409 for the reason the
	 * head of this class gives: he can see the row, and what he asked for cannot happen as he
	 * asked it.
	 *
	 * <p><b>{@code result.race_id} is {@code not null}</b>, so the approval this refuses could
	 * not be carried out as sent: left unsaid, it would either fall over as a server fault or,
	 * worse, be recorded while writing nothing.
	 */
	private static final String THE_RACE_IS_NOT_IN_THE_CALENDAR =
			"Trke nema u kalendaru: uz odobrenje upiši novu trku ili izaberi postojeću.";

	/**
	 * THE RACE IS NAMED BY THE ANSWER ONLY WHERE THE CALENDAR DOES NOT HOLD IT, AND ONLY BESIDE
	 * AN APPROVAL.
	 *
	 * <p>Beside a refusal nothing is counted, on another tab there is no run, and a run on a race
	 * the calendar holds already has its race, which an approval here does not change (R1, „On a
	 * race in the calendar the race and its kind are not his to change here"). Taken and quietly
	 * dropped, any of the three would tell the moderator his race was kept, which is the reason
	 * {@link #AN_AMENDMENT_GOES_WITH_AN_APPROVED_RUN} gives for the figures. A form fault and not
	 * a state, so 400.
	 */
	private static final String A_RACE_IS_NAMED_ONLY_FOR_A_RUN_NOT_IN_THE_CALENDAR =
			"Trka se zadaje samo uz odobrenje prijave sa trke van kalendara.";

	/** A new race and a race of the calendar named in one answer, which no row could be. */
	private static final String THE_RACE_IS_NAMED_TWICE =
			"Trka je zadata dvaput: ili nova ili postojeća.";

	/**
	 * THE ANSWER CHOOSES AN EVENT AND TYPES ONE AT ONCE ({@link NewRace}), which no event could be:
	 * {@link #THE_RACE_IS_NAMED_TWICE} one level up. 400, a form that said two things.
	 */
	private static final String THE_EVENT_IS_NAMED_TWICE =
			"Događaj je zadat dvaput: ili postojeći ili nov.";

	/**
	 * THE EVENT THE ANSWER CHOSE IS NOT IN THE CALENDAR ANY MORE, by the key no event answers to:
	 * a form fault about what the form carries, the shape {@link #THE_RACE_IS_NOT_KNOWN} has for a
	 * race. 400 before the row is claimed. Met after the claim, when the event went in between, the
	 * same sentence comes back as 409 ({@link TheCalendarMovedMeanwhile}).
	 */
	private static final String THE_EVENT_IS_NOT_KNOWN =
			"Izabrani događaj više ne postoji u kalendaru. Osveži stranu i izaberi ga ponovo.";

	/**
	 * THE EVENT THE RACE WOULD GO ON IS NOT A RACE, and an event that is not a race holds no races
	 * (owner, 23.08.2026, {@code RaceWriteApi.THE_EVENT_HOLDS_NO_RACES}, the administration's own
	 * refusal of the same thing). Reached by an event the moderator chose, or by the name and year
	 * he typed when they already belong to such an event (PDL P9, 19.10.2026: „Isti naziv ne pravi
	 * drugi događaj"). 409 for the reason the head of this class gives.
	 */
	private static final String THE_EVENT_HOLDS_NO_RACES = "Taj događaj nije trka."
			+ " Izaberi drugi događaj ili upiši nov naziv.";

	/**
	 * THE EVENT OR THE RACE THE ANSWER PUTS THE RUN ON IS OF THE OTHER KIND THAN THE ONE THE MEMBER SENT IT
	 * UNDER: a scored race where he sent an unscored one, or the other way round.
	 *
	 * <p>Owner, PDL, 15.11.2026, overturning „a moderator to sme da promeni pri odobravanju": „Racunaj da
	 * nikad ne sme da promeni", with the outcome he chose: „moderator vrstu ne menja. Vrsta je onakva kakvu
	 * je član izabrao; ako je pogrešio, moderator odbija prijavu uz razlog, a član je ponovo šalje sa
	 * tačnom vrstom." Putting the run on an event of the other kind would change it all the same, so it is
	 * refused, whichever of the three ways the answer names one: a race of the calendar, an event chosen,
	 * or a name typed that the event of that name already answers to in the year of the run. 409 for the
	 * reason the head of this class gives. <b>The words are the owner's</b> (PDL, 15.11.2026, after the
	 * review of PR 733, (2)): they replaced a proposal of the author of step 3.
	 */
	private static final String THE_KIND_IS_THE_MEMBERS = "Član je ovu trku prijavio kao drugu vrstu"
			+ " od ovog događaja. Ako je pogrešio, odbij prijavu uz razlog, pa će je poslati ponovo.";

	/**
	 * THE RACE WOULD MOVE ITS EVENT TO AN ADDRESS ANOTHER EVENT HOLDS.
	 *
	 * <p>A race on an earlier day moves its event to that day (PDL P9, owner, 19.10.2026: „ako
	 * pomerim datum trke unutar dogadjaja na ranije, menja se i njemu datum"), and an event moved
	 * into another year moves to that year's address ({@link TheDayOfAnEvent#addressFor}). Where
	 * another event answers there already, {@code RaceWriteApi} refuses the same move with
	 * {@code THE_ADDRESS_IS_TAKEN}, and so does this. The sentence names the way out, which is the
	 * other event: it is the one that name has in that year. 409.
	 */
	private static final String THE_EVENT_WOULD_MOVE_ONTO_ANOTHER = "Trka bi pomerila događaj u"
			+ " godinu u kojoj događaj sa istim nazivom već postoji. Izaberi taj događaj.";

	/**
	 * THE RACE WOULD PULL AN EVENT THAT IS STILL AHEAD BACK INTO THE YEAR JUST ENDED.
	 *
	 * <p>PDL P9, owner, 06.11.2026: „U prozoru 1. januara od 00:00 do 10:00 server odbija trku iz stare
	 * godine na događaju koji još predstoji", widened on 07.11.2026 to every time of the year, which
	 * narrows his decision of 20.10.2026 to the events that are not ahead ({@link TheDayOfAnEvent#pullsAnEventStillAheadIntoTheYearJustEnded}). {@code RaceWriteApi}
	 * refuses the same move; the sentence names the way out. 409.
	 */
	private static final String AN_EVENT_STILL_AHEAD_WOULD_MOVE_INTO_THE_YEAR_JUST_ENDED =
			"Događaj tek predstoji, a trka je iz prošle godine, pa bi se događaj pomerio u prošlu godinu"
					+ " i izgubio najave dolaska. Izaberi događaj iz prošle godine ili upiši nov naziv.";

	/**
	 * A NEW EVENT WOULD BE MADE OF A RUN THAT NAMES NO TOWN, and an event of the calendar stands in one
	 * ({@code btl_event_town_is_from_the_codebook_or_typed}, V7).
	 *
	 * <p>Reachable in one state only: the run was sent on an event the member chose, which since V67
	 * carries the town in its place, and that event has been deleted since ({@code on delete set null},
	 * V66). Every other run names a town, its own or its chosen event's ({@link #submissionBehind}).
	 * The moderator's panel asks for the place of a new event (PDL P9, 19.10.2026: „Na moderatorovom
	 * ekranu nov događaj traži naziv, datum i mesto”), so this answers only an approval that names no
	 * place either ({@link NewRace#city}); it is refused before anything is written. 409 for the reason
	 * the head of this class gives. The words are the owner's choice of 19.10.2026.
	 */
	private static final String THE_RUN_NAMES_NO_TOWN = "Prijava ne nosi mesto, pa nov događaj ne može"
			+ " da nastane. Izaberi postojeći događaj.";

	/*
	 * Here stood until 19.10.2026 the refusal of an approval whose event's address was taken:
	 * „Događaj sa tim nazivom u toj godini već postoji. Trku u njemu dodaj kroz Administraciju, pa je
	 * izaberi ovde." It carried the owner's answer of 10.10.2026, „ako događaj postoji a trke nema,
	 * odobrenje se odbija, a moderator trku dodaje kroz Administraciju", and that answer is overturned
	 * by his choice of 19.10.2026 (PDL P9, „Nova trka na postojećem događaju", in the record's words:
	 * „Obara deo odluke od 10.10.2026 (odobrenje se tada odbijalo)").
	 */

	/**
	 * A race of the calendar named by a key no race answers to: a form fault about the race the
	 * form carries, the shape {@code ResultWriteApi.THE_RACE_IS_NOT_KNOWN} answers the member's
	 * own report with, and 400 for the reason {@code RaceWriteApi} gives for an event nobody has -
	 * the run being decided is not the thing that is missing.
	 */
	private static final String THE_RACE_IS_NOT_KNOWN = "Te trke nema u kalendaru.";

	/**
	 * AND A ROW IN THE RESULTS TAB THAT NAMES NO SUBMISSION AT ALL, which the schema permits
	 * on purpose and this route therefore may not fall over.
	 *
	 * <p>V10 says so in as many words beside the constraint, and says it is one-directional
	 * deliberately: „A results row without a submission is a real thing... so the other
	 * direction would be false." Nothing on this server writes such a row today -
	 * {@link ResultWriteApi#queue} always names the submission it just made - but a route that
	 * read the pointer without asking would answer a state the schema allows with a server
	 * fault, and a 500 tells the moderator nothing he can act on.
	 */
	private static final String THE_ITEM_CARRIES_NO_RUN =
			"Stavka ne nosi prijavljen rezultat.";

	/**
	 * A RUN ON A RACE THAT HAS NOT BEEN RUN YET, which the calendar can make of a run that was
	 * sent on the right day by moving the race afterwards, and which a moderator choosing a race
	 * for a run the calendar did not hold can name (see {@link #howTheRunIsCounted}). 409,
	 * because the moderator can see the row and what he asked for cannot happen now.
	 */
	private static final String THE_RACE_HAS_NOT_BEEN_RUN_YET =
			"Trka još nije održana.";

	/**
	 * FIGURES OF THE MODERATOR'S OWN, SENT WHERE NOTHING COUNTS THEM: beside a refusal, or on a
	 * tab whose items are not runs. A form fault and not a state, so 400.
	 */
	private static final String AN_AMENDMENT_GOES_WITH_AN_APPROVED_RUN =
			"Izmena vrednosti ide samo uz odobrenje rezultata.";

	/**
	 * THE MEMBER ALREADY HAS A RESULT ON THE RACE THIS RUN WOULD BE COUNTED ON: THE APPROVAL IS
	 * REFUSED AND THE RUN WAITS.
	 *
	 * <p>PDL P6, 09.09.2026, the owner: „Član ima najviše jedan rezultat na jednoj trci, ali sme imati
	 * više rezultata na istom događaju." And what an approval does about it, PDL P6, 18.10.2026, the
	 * owner choosing among the outcomes offered: „Odobrenje prijave kad član već ima rezultat na toj
	 * trci se odbija, a prijava čeka: moderator dobija rečenicu [this one] i prijavu odbija sam,
	 * svojim razlogom. Odbijeno: automatsko odbijanje i odobrenje kao ispravka postojećeg." The words
	 * are the owner's.
	 *
	 * <p><b>Asked once, by the database, when the result is written</b> ({@link #countTheResult}),
	 * and not before the row is claimed as the refusals above are. A question asked first could not
	 * see a result another request is writing at the same moment, so the insert would have to ask
	 * again; and asked twice, the first asking changes nothing anybody can see, because the second
	 * one gives the same answer with the same sentence after rolling the claim back. So the rule has
	 * one home on this road, V65's {@code result_one_per_member_on_a_race}.
	 *
	 * <p><b>The race is the one the run is COUNTED on</b>, which for a run on a race the calendar did
	 * not hold is the one the moderator chose ({@link Answered#raceId}), not the race the submission
	 * names (none). A race this approval makes is new and holds nobody's result. A correction writes
	 * over the result it amends and never meets this.
	 *
	 * <p>409 for the reason the head of this class gives: he can see the row, and what he asked for
	 * cannot happen.
	 */
	private static final String HE_HAS_A_RESULT_ON_THIS_RACE =
			"Član već ima rezultat na toj trci, pa prijava ne može da se odobri. Odbij je uz razlog.";

	/* PDL P10b, owner 22.09.2026: an event with a result already written may not be moved
	   across 1 January on the race that result was run at. This route asked that question
	   of its own approvals, over a schedule proposal's move, from V30 until PDL P10a,
	   22.09.2026 took the queue away the same day: „Ovo nikad nije bilo o prijavi termina...
	   bilo bi dostizno i da prijave nikad nije bilo." The guard itself is untouched and
	   lives where it always did, {@code EventWriteApi.wouldStrandAResultInAnotherYear},
	   asked from the event's own screen; only the second road to it, through an approval
	   here, is gone. */

	/** Who the member hears from, which is the league and never the moderator by name. */
	private static final String THE_PORTAL = "Verifikacija";

	private final JdbcClient db;

	private final DucatsFollowTheResults ducats;

	private final WhatHeMayDo mayHe;

	private final TransactionTemplate inOneTransaction;

	/**
	 * @param clock the bean and never {@code Instant.now()}, which is what makes the
	 *              difference between a hold of three minutes and one of sixteen something a
	 *              case can state instead of wait for ({@code WhatTimeItIs})
	 */
	private final Clock clock;

	/**
	 * ONE HOME FOR „WHICH MEMBER IS BEHIND THIS ACCOUNT", rather than a second statement
	 * here saying the same thing.
	 *
	 * <p>{@link MemberOfAccount} already answers it and already carries the reason it is
	 * written the way it is: {@code JdbcClient.single()} refuses a null result outright even
	 * when exactly one row came back, which is precisely the ordinary case an account naming
	 * no member is (V23). A copy of that query here would be the same fact in two places, and
	 * the copy is the one that gets it wrong.
	 */
	private final MemberOfAccount memberOfAccount;

	/**
	 * THE ONE PLACE THAT ANSWERS „HAS HE FINISHED AN OFFICIAL SEASON OVER THE THRESHOLD",
	 * asked here rather than written again.
	 *
	 * <p>Its own note says why an approval needs nothing else: „Nothing here is triggered BY a
	 * verification - the answer simply changes the moment the row it approved exists, which is
	 * why the right is never stored". So this class does not write a category anywhere and
	 * there is no column for it to get wrong. What it asks this for is the one thing that does
	 * NOT follow by itself: whether the answer moved, so the member can be told (PDL,
	 * 27.09.2026).
	 */
	private final BestOfficialSeason bestOfficialSeason;

	private final Postman postman;

	/**
	 * The one the rest of this application reads bodies with, asked for rather than made, so that a
	 * body read here is read exactly as {@code @RequestBody} would have read it and the only thing
	 * that changed about reading it is WHEN.
	 */
	private final ObjectMapper json;

	/** What makes a team with its founder in it, and what stops it: the one home both doors share. */
	private final FoundingATeam founding;

	/** The league's own address, which the letter about an approved run is blind-copied to
	 *  ({@link #post} carries why). Configured rather than written here for the reason
	 *  {@code application.properties} gives beside it. */
	private final String theLeague;

	VerificationWriteApi(JdbcClient db, WhatHeMayDo mayHe, TransactionTemplate inOneTransaction,
			Clock clock, MemberOfAccount memberOfAccount, BestOfficialSeason bestOfficialSeason,
			Postman postman, ObjectMapper json, FoundingATeam founding,
			@Value("${btl.mail.league}") String theLeague, DucatsFollowTheResults ducats) {
		this.db = db;
		this.ducats = ducats;
		this.founding = founding;
		this.mayHe = mayHe;
		this.inOneTransaction = inOneTransaction;
		this.clock = clock;
		this.memberOfAccount = memberOfAccount;
		this.bestOfficialSeason = bestOfficialSeason;
		this.postman = postman;
		this.json = json;
		this.theLeague = theLeague;
	}

	/** Why something was refused, the shape every writing route on this server answers with. */
	record Refused(String reason) {
	}

	/**
	 * @param id         the item he now holds
	 * @param secondsLeft how long he has, which follows from the quarter of an hour the owner
	 *                    chose (PDL, 18.09.2026) and which the journal derives as an obligation
	 *                    rather than a nicety: the portal must tell the moderator how much is
	 *                    left before he decides - the journal's derivation, not his sentence
	 */
	record Held(long id, long secondsLeft) {
	}

	/**
	 * @param approved what he pressed
	 * @param reason   what he typed, which only a refusal uses and which
	 *                 {@link DecidingOnASubmission#reasonAsItGoesIn} rather than this route
	 *                 decides the fate of
	 * @param amended  the figures the moderator puts in place of the runner's, on an approved
	 *                 run and nowhere else. <b>Left out, it means „do not touch": the run is
	 *                 counted at the figures it was sent with.</b> It never means „put them
	 *                 back to anything" (ADL A8, 19.09.2026: „Izostavljeno polje nikad ne sme
	 *                 tiho da promeni vrednost", and a route has to say which of the two
	 *                 readings its omission has - this is that sentence for this field)
	 * @param newRace  the event and the race an approval writes into the calendar, on a run
	 *                 whose race the calendar does not hold. Left out, nothing is written into
	 *                 the calendar at all: see {@link #THE_RACE_IS_NOT_IN_THE_CALENDAR}
	 * @param raceId   the race of the calendar such a run is counted on instead, named by its
	 *                 key (PDL P9, owner, 30.08.2026: „kad odem da verifikujem drugom članu mogu
	 *                 da zamenim njegov naziv događaja i izbor trke autocompletom sad već
	 *                 postojeće trke"). How the races to choose from are offered is the screen's
	 *                 to settle, not this route's: the route takes a key and answers for it. Never
	 *                 beside {@code newRace}: a run is counted on one race
	 * @param seenPhotoId the key of the picture the moderator had in front of him when he
	 *                    answered, which is {@code verification.photo_id} as the queue served it
	 *                    ({@code photoId}). <b>Asked of EVERY decision about a row that holds a
	 *                    picture, the refusal as much as the approval</b> (PDL, 10.10.2026: „I
	 *                    odbijanje slike traži viđenu sliku."), and refused beside any other
	 *                    ({@link #A_SEEN_PICTURE_GOES_WITH_A_DECISION_ABOUT_ONE}). Left out of a
	 *                    decision about a picture it is a form not filled in, never „do not
	 *                    check": a field whose absence switched the check off would be a check
	 *                    anybody could skip (ADL A8, owner, 19.09.2026: „Izostavljeno polje nikad
	 *                    ne sme tiho da promeni vrednost").
	 *                    <p><b>The key and not a digest of the bytes, and that is a technical
	 *                    choice of mine</b> (the owner chose the outcome: „odluka nosi otisak
	 *                    viđene slike"). It needs nothing new on the queue's answer, because
	 *                    {@code photoId} is already served and is already what decides that a card
	 *                    draws a picture at all. And it is the stricter of the two: a key is issued
	 *                    once and never again, so a picture replaced and then replaced back by the
	 *                    same bytes is a different picture to it, which a digest would call
	 *                    unchanged. <b>Its one cost, named so it is not found:</b> the same file
	 *                    sent again is a new key too, so a decision about the old one is refused
	 *                    ({@link #THE_PICTURE_WAS_CHANGED}), which is the safe direction.
	 *                    <p><b>The key is half of the print and {@code seenCrop} is the other
	 *                    half</b>: a circle moved over the same picture is NOT a change of key
	 *                    ({@code MePhotoApi.send} moves it on the row that is there)
	 * @param seenCrop    the three fractions of the circle over that picture, as the queue served
	 *                    them ({@code crop}). <b>The two together are the print the owner asked
	 *                    for</b> („odluka nosi otisak viđene slike", PDL, 10.10.2026), because the
	 *                    key does not move when the member sends the same picture with the circle
	 *                    moved: the record of 27.09.2026 has him overwrite the waiting row in that
	 *                    case as in the case of a new picture („da pomerim krug da gadja drugi deo
	 *                    slike, opet se salje na verifikaciju i gazi trenutan red kod verifikatora").
	 *                    That the circle belongs in the print is the journal's derivation from the
	 *                    two records and not a sentence of the owner's: a decision is only about what
	 *                    the moderator saw, and a circle moved over the same picture is a change the
	 *                    record itself puts beside a new picture. <b>Measured on 10.10.2026 on the route as it
	 *                    stood, before this field existed:</b> a send with no file and the circle
	 *                    0.125/0.875/0.625 over a picture whose circle was 0.30/0.70/0.45 answered
	 *                    200 with the key 1 before and 1 after, and a decision naming the old key
	 *                    answered 200 and published the moved circle.
	 *                    <p>Asked wherever {@code seenPhotoId} is and refused where it is not
	 *                    ({@link #A_SEEN_PICTURE_GOES_WITH_A_DECISION_ABOUT_ONE}); all three
	 *                    fractions must be there, a missing part being a form not filled in
	 *                    ({@link #THE_FORM_IS_NOT_COMPLETE}). <b>Compared by value and not by
	 *                    spelling</b>: the column keeps eight decimals ({@code 0.30000000}) and the
	 *                    number the screen sends back is one it read off the queue's answer
	 *                    ({@code 0.3}), so the two are the same circle
	 * @param seenText    the words of the text the moderator had in front of him when he answered,
	 *                    which is {@code verification.body} as the queue served it ({@code body}).
	 *                    <b>Asked of EVERY decision about a row that holds a text</b> (the profiles
	 *                    queue, {@code photo_id is null}), the refusal as much as the approval, and
	 *                    refused beside any other ({@link #A_SEEN_TEXT_GOES_WITH_A_DECISION_ABOUT_ONE}).
	 *                    Left out of a decision about a text it is a form not filled in
	 *                    ({@link #THE_FORM_IS_NOT_COMPLETE}), never „do not check": a field whose
	 *                    absence switched the check off would be a check anybody could skip (ADL A8,
	 *                    owner, 19.09.2026: „Izostavljeno polje nikad ne sme tiho da promeni
	 *                    vrednost").
	 *                    <p><b>The words themselves and not a digest of them, and that is a technical
	 *                    choice of mine</b> (the owner chose the outcome, by deriving it from the
	 *                    picture's). A picture's print is its key and its circle because a picture is
	 *                    a file and its key is what the queue already serves; a text has no key of its
	 *                    own to name, since a new text OVERWRITES the row that waits (PDL P11,
	 *                    18.10.2026) and the row keeps its {@code id}. A text is at most {@link
	 *                    MeWriteApi#AS_LONG_AS_THE_FORM_ALLOWS} characters, the queue already sends it,
	 *                    and comparing the words exactly needs no hash on either side. <b>Its one cost, named so it is not found:</b> a member
	 *                    who sends the very same words again leaves the row as the moderator read it,
	 *                    and the decision goes through, which is right: it IS the text he saw.
	 *                    <p>Compared as it is, character for character ({@link String#equals}): the
	 *                    stored text is what the member sent, stripped, and the screen sends back what
	 *                    it read
	 * @param crop        THE CIRCLE AS THE MODERATOR LEFT IT, on an approval of a picture and nowhere
	 *                    else: what the approval writes onto the picture in place of the member's circle.
	 *                    Owner, 23.11.2026, PDL „Administracija sama podešava krug na članovoj slici":
	 *                    „kad takmičar pošalje sliku na validaciju, ja kao Admin hoću da mogu da se poigram
	 *                    krugom pre nego što mu je odobrim." <b>Never the print</b>: {@code seenCrop} is
	 *                    what the member's row held when the card was served, and is still compared as it
	 *                    was, so a member who moves his circle while the moderator moves his is refused
	 *                    with {@link #THE_PICTURE_WAS_CHANGED} like any other change under his hand.
	 *                    <b>Absent is the member's circle</b>, as an absent {@code team} is the proposal as
	 *                    sent: the approval publishes what the member chose. Beside a refusal or a row with
	 *                    no picture it is 400 ({@link #A_CIRCLE_GOES_WITH_AN_APPROVED_PICTURE}); a circle with
	 *                    a part missing, or one the column cannot hold, is a form not filled in. Nobody is
	 *                    told: the approval of a picture writes no message, and the circle adds none
	 *                    („Član ne dobija poruku kad administracija pomeri krug.", the same decision)
	 * @param seenRunSentAt THE MOMENT OF THE RUN THE MODERATOR HAD IN FRONT OF HIM, as the queue served it
	 *                    ({@code runSentAt}). <b>Asked of EVERY decision about a row that carries a run</b>, the
	 *                    refusal as much as the approval, and refused beside any other
	 *                    ({@link #A_SEEN_RUN_GOES_WITH_A_DECISION_ABOUT_ONE}); left out of one about a run it is a
	 *                    form not filled in, never „do not check".
	 *                    <p><b>The moment and not the figures, and that is a technical choice of mine.</b> A run is
	 *                    fifteen columns, four of which are read off the race and move when the race is corrected,
	 *                    which is not a change of the member's. Every change of his moves {@code raised_at}
	 *                    ({@code ResultWriteApi}, never to a moment it has held), so one value the queue already
	 *                    keeps says that something he sent is not what was seen. <b>Its one cost, named so it is not
	 *                    found:</b> a run sent again with nothing changed is a change too, and the decision about the
	 *                    old one is refused, which is the safe direction
	 */
	record Answered(Boolean approved, String reason, Amended amended, NewRace newRace, Long raceId,
			Long seenPhotoId, VerificationApi.Crop seenCrop, String seenText, TeamAsCorrected team,
			TeamAsCorrected seenTeam, VerificationApi.Crop crop, Instant seenRunSentAt) {
	}

	/**
	 * A TEAM AS THE MODERATOR LEFT IT ON THE CARD, which is what an approval on the queue of teams
	 * makes or changes when it is sent.
	 *
	 * <p>PDL P13, owner 03.08.2026: „Moderator sa adekvatnim pravima ili administrator mogu da
	 * menjaju ili ne menjaju podatke tima i ako ga prihvate", and 11.08.2026: „mogu ga odobriti,
	 * editovati i odobriti ili odbiti". Since 23.11.2026 the card carries the description and the
	 * link as well (PDL P13, „[ODLUKE 23.11.2026 ...]", point 3).
	 *
	 * <p><b>Absent is "as the member sent it"</b>, so an approval that corrects nothing is the
	 * proposal copied across, as it was before this record existed. <b>Never written back into the
	 * proposal</b>: the row stays what the member asked for, and the correction is applied to the
	 * team the approval makes, inside the claim, so a correction nobody won writes nothing.
	 *
	 * @param city    the town as typed; a corrected town is always the typed one, as on the
	 *                administration's own form ({@link TeamAdministrationWriteApi})
	 * @param country its country, as a code
	 */
	record TeamAsCorrected(String name, String city, String country, String bio, String link) {
	}

	/**
	 * THE EVENT AND THE RACE AN APPROVAL WRITES INTO THE CALENDAR, as the moderator settles them.
	 *
	 * <p>PDL P9, the owner's decision of 30.08.2026 in the record's wording: „Verifikacija menja
	 * naziv događaja, naziv trke, vrstu i vreme, i upisuje događaj i trku u kalendar." The names
	 * and the kind are here; the time is the amendment's ({@link Answered#amended}), because it
	 * is one of the four figures and they travel together. <b>The day is not here</b>: it is what
	 * the member gave (V10 collects it „at the moment somebody knows it"), and that decision does not
	 * name it among what verification changes (PDL „[IZVEDENO 19.10.2026, moje, PR za 7b]”, (3)).
	 * <b>The place of a NEW event is</b> ({@link #city}), since 19.10.2026: „Na moderatorovom ekranu
	 * nov događaj traži naziv, datum i mesto”.
	 *
	 * <p><b>The race's name and kind and one way to the event are asked for, and none of them falls
	 * back on what the member typed.</b> A blank one is a form not filled in. A default here would be the second meaning of an omitted
	 * field that ADL A8 forbids, „vrati na podrazumevano". What the moderator is offered to start
	 * from is the screen's to show, because the screen is the one place that knows what he saw.
	 *
	 * <p><b>THE EVENT, CHOSEN OR TYPED, AND NEVER MADE TWICE.</b> PDL P9, owner, 19.10.2026: „Nova
	 * trka na postojećem događaju: moderator pri odobrenju odlučuje vrstu i dužinu, i trka nastaje
	 * na postojećem događaju zajedno sa rezultatom" (the outcome he chose, with my recommendation),
	 * and of a name typed: „Isti naziv ne pravi drugi događaj: Pa ne moze da se desi jer ce
	 * autocomplete odmah povezati sa postojecim dogadjajem [...] Ukoliko unesem naziv koji ne
	 * postoji, pravi se novi." So the race goes on the event {@code eventId} names, or on the event
	 * the typed name already has in the year of the run (its address, {@link EventAddress#of}), and
	 * only where it has none is an event made. The member's own choice is not read here: what he
	 * chose is what the moderator's screen starts from, and this is what the moderator decided
	 * („moderator ga pri odobrenju sme promeniti").
	 *
	 * @param eventId  the event of the calendar the race goes on, by its key, and never beside
	 *                 {@code eventName} ({@link #THE_EVENT_IS_NAMED_TWICE})
	 * @param eventName the event's name where none was chosen: the event it already names in the
	 *                 year of the run, or a new one
	 * @param raceKind one of {@link WhatARaceCarries#KINDS}: the member's choice was a hint, and
	 *                 this is the decision (PDL P9, 30.08.2026, „član nagoveštava vrstu,
	 *                 administrator odlučuje")
	 * @param city     THE PLACE OF A NEW EVENT, typed, as the moderator's panel names it (PDL P9,
	 *                 19.10.2026: „Na moderatorovom ekranu nov događaj traži naziv, datum i mesto”,
	 *                 and the panel's field „Mesto novog događaja”, approved the same day). Only
	 *                 beside a typed event: an event chosen by its key stands where it stands, and a
	 *                 place beside it is {@link #THE_EVENT_IS_NAMED_TWICE}. Left out, the new event
	 *                 stands in the run's town, or in the town of the event the member chose
	 *                 ({@link #submissionBehind}), which is how an approval read it before the panel
	 *                 asked (PDL „[IZVEDENO 19.10.2026, moje, PR 581]”).
	 * @param country  the code of the country of {@code city}, which a typed town names (V7)
	 */
	record NewRace(Long eventId, String eventName, String raceName, String raceKind, String city,
			String country) {
	}

	/**
	 * THE FOUR FIGURES OF A RUN AS THE MODERATOR SETS THEM, in the shape and under the names
	 * the member's own correction carries them ({@code ResultWriteApi.Correction}).
	 *
	 * <p><b>All four may travel, and the ones the race fixes are not read</b>, which is that
	 * same route's rule and its reason: which figures a race fixes is
	 * {@link WhatARaceCarries#figuresOf}'s answer and not the caller's, so the screen sends what
	 * it holds and one place decides. A figure the race leaves to the runner and the amendment
	 * leaves out is not a figure at all, and the approval is refused as a form not filled in
	 * rather than counted with nothing in it.
	 */
	record Amended(BigDecimal distanceKm, Integer ascentM, Integer descentM, Integer seconds) {

		Figures figures() {
			return new Figures(distanceKm, ascentM, descentM, seconds);
		}
	}

	/**
	 * @param id    the item
	 * @param state what it now is, read back from the row and not from the request
	 */
	record Decided(long id, String state) {
	}

	/**
	 * HE OPENS SOMETHING TO READ IT, AND NOBODY ELSE MAY TOUCH IT FOR FIFTEEN MINUTES.
	 *
	 * <p>Renewing is the same act as taking: a moderator still reading asks again and his
	 * spell starts over, which is what keeps a long read from losing the item under his
	 * hand. Written as two routes, „take" would have to refuse the holder his own item.
	 *
	 * @param response asked for so a refusal can go down the same road an address that is
	 *                 not there takes, exactly as {@link VerificationApi#verification} does
	 */
	@PostMapping("/api/verification/{id}/hold")
	ResponseEntity<?> hold(@PathVariable AKey id,
			@AuthenticationPrincipal WhoIsAsking.Member asking,
			HttpServletResponse response) throws IOException {

		Optional<Item> item = itemHeMayModerate(id, asking);

		if (item.isEmpty()) {
			return away(response);
		}

		/* AND NOTHING IS HELD IN A TAB THIS ROUTE CANNOT ANSWER. Without this a moderator
		   of payments could take an item and watch fifteen minutes count down
		   towards a decision that is refused 409 whatever he presses, which is a worse
		   answer than the refusal itself: it is the refusal, fifteen minutes late. */
		if (!CARRIED_OUT_HERE.contains(item.get().queue())) {
			return no(HttpStatus.CONFLICT, NOT_DECIDED_ON_THIS_PORTAL_YET);
		}

		Instant now = clock.instant();

		/* NOTHING IS HELD IN ORDER TO BE READ ONCE IT HAS BEEN ANSWERED. Asked after the
		   hold below it would let a moderator take a spell on a row nobody can do anything
		   with, and the screen would count down fifteen minutes towards a refusal. */
		if (!DecidingOnASubmission.WAITING.equals(item.get().state())) {
			return no(HttpStatus.CONFLICT, SOMEBODY_ANSWERED_IT_ALREADY);
		}

		if (HoldingAnItem.mayTouch(item.get().hold(), asking.account(), now)
				!= HoldingAnItem.Answer.GO_AHEAD) {
			return no(HttpStatus.CONFLICT, SOMEBODY_ELSE_IS_READING_IT);
		}

		Instant until = HoldingAnItem.endOfAQuietSpell(now);

		/* THE CLAIM ITSELF, AND THE CHECK ABOVE IS NOT IT.
		 *
		 * Measured on 21.09.2026, two moderators on a barrier against a free item: BOTH were
		 * answered 200 twelve times out of twelve. The Java check passed for both - nothing
		 * held the row when either of them looked - and `on conflict do update` with no
		 * condition then let the second overwrite the first and reported success. One row in
		 * the table, which the old note here said and was right about, and two men told the
		 * item was theirs, which it did not say and which is what a moderator sees.
		 *
		 * So the condition is written where the row is locked. `insert ... on conflict` takes
		 * the conflicting row's lock, so the second statement evaluates its WHERE against
		 * what the first really wrote, and the answer is a count rather than a belief. It
		 * updates only when the hold is HIS (renewing, which must go on working) or when the
		 * one there has run out. Otherwise nought rows, and nought rows is 409.
		 *
		 * The edge is the one `HoldingAnItem.stillRunning` writes - strictly after - so
		 * `held_until <= now` is „run out" on both sides and neither can move without the
		 * other. This is the shape `JoiningATeam` already names: a question answered a moment
		 * earlier for the sake of a sentence the caller can read, with the database behind it
		 * as the one that actually decides. */
		int taken;

		try {
			taken = db.sql("insert into verification_lock (verification_id, held_by, held_until)"
							+ " values (?, ?, ?)"
							+ " on conflict (verification_id) do update"
							+ " set held_by = excluded.held_by, held_until = excluded.held_until"
							+ " where verification_lock.held_by = excluded.held_by"
							+ "    or verification_lock.held_until <= ?")
					.params(item.get().id(), asking.account(), Timestamp.from(until),
							Timestamp.from(now))
					.update();
		}
		catch (DataIntegrityViolationException theRowWasTakenBack) {
			/* THE ROW IS GONE BETWEEN THE READ AT THE TOP AND THIS INSERT, and `verification_lock_verification_fk`
			   is what says so. Since the removal of a waiting picture deletes its row (PDL 27.09.2026,
			   „red odlazi zajedno sa njom") a member can do that to a moderator who has opened the card
			   a moment before, and the insert then stops at the key of the row being taken and fails
			   when the removal commits. A row somebody took out from under the hold is a row that is
			   not waiting any more, which is the answer the check above gives for a row somebody
			   decided, and the one a decision stopped behind the same removal is given
			   (`APictureTakenBackWhileItIsBeingDecidedOrSentTest`). It is not a server fault: nothing
			   is wrong with the moderator's request and nothing was written. */
			return no(HttpStatus.CONFLICT, SOMEBODY_ANSWERED_IT_ALREADY);
		}

		if (taken == 0) {
			return no(HttpStatus.CONFLICT, SOMEBODY_ELSE_IS_READING_IT);
		}

		return ResponseEntity.ok(new Held(item.get().id(), HoldingAnItem.leftOf(
				new HoldingAnItem.Hold(asking.account(), until), now).toSeconds()));
	}

	/**
	 * HE IS DONE WITH IT, OR THE SUPERADMIN TAKES IT OFF SOMEBODY WHO IS NOT.
	 *
	 * <p><b>The second half is the owner's choice, with its cost priced and accepted</b>
	 * (PDL, 18.09.2026, among the outcomes offered): the superadmin may take another's hold
	 * away and the one it is taken from is told, so that a stuck item always has a way out that
	 * does not need the database. The cost he accepted, as the journal records it: one route
	 * more and one message in the inbox, so that a moderator does not find out only when his
	 * decision is refused. This is that one route, and the message is written below.
	 *
	 * <p><b>It is the SUPERADMIN and not „a moderator holding everything".</b>
	 * {@link WhatHeMayDo#holdsEveryRightThereIs} reads V5's {@code rights_mode = 'all'} off
	 * the ROLE, which a partial unique index makes at most one role carry;
	 * {@link OnlyTheSuperadmin} sets out at length why a fully ticked moderator must still
	 * be refused, and asking the mode is what refuses him.
	 *
	 * <p>Letting go of nothing answers the same as letting go of your own, because both
	 * leave the item free and a moderator closing a screen twice has done nothing wrong.
	 */
	@DeleteMapping("/api/verification/{id}/hold")
	ResponseEntity<?> letGo(@PathVariable AKey id,
			@AuthenticationPrincipal WhoIsAsking.Member asking,
			HttpServletResponse response) throws IOException {

		Optional<Item> item = itemHeMayModerate(id, asking);

		if (item.isEmpty()) {
			return away(response);
		}

		HoldingAnItem.Hold hold = item.get().hold();

		if (hold == null) {
			return ResponseEntity.noContent().build();
		}

		boolean his = HoldingAnItem.mayTouch(hold, asking.account(), clock.instant())
				== HoldingAnItem.Answer.GO_AHEAD;

		if (!his && !mayHe.holdsEveryRightThereIs()) {
			return no(HttpStatus.CONFLICT, SOMEBODY_ELSE_IS_READING_IT);
		}

		return inOneTransaction.execute(committing -> {
			db.sql("delete from verification_lock where verification_id = ?")
					.param(item.get().id()).update();

			/* AND HE LEARNS IT, which is the half of the owner's answer that costs the
			   message. Only when it was somebody else's and only when there is an inbox to
			   write to: a moderator who does not race has no `competitor` row (V23) and
			   `message.to_id` points at one. */
			if (!his) {
				tellBySex(memberOfAccount.competitorId(hold.heldBy()), "Stavka ti je oduzeta",
						"Superadmin je preuzeo stavku koju si držao u redu za verifikaciju.",
						"Superadmin je preuzeo stavku koju si držala u redu za verifikaciju.");
			}

			return ResponseEntity.noContent().build();
		});
	}

	/**
	 * HE ANSWERS IT, AND IT LEAVES THE QUEUE FOR EVERYBODY AT ONCE.
	 *
	 * <p>That last part needs no code and is the point: {@link VerificationApi} serves only
	 * {@code state = 'waiting'}, so the moment this writes a state the row is gone from
	 * every moderator's screen. The owner asked for exactly that - „kad moderator odluci,
	 * automatski se skida svim ostalima" - and a second mechanism that removed it would be a
	 * second home for what „waiting" means.
	 *
	 * @param request  the request, whose body is not touched until „may he" is answered
	 * @param response asked for so a refusal can go down the same road an address that is
	 *                 not there takes
	 */
	@PostMapping(path = "/api/verification/{id}/decision", consumes = MediaType.APPLICATION_JSON_VALUE)
	ResponseEntity<?> decide(@PathVariable AKey id, @AuthenticationPrincipal WhoIsAsking.Member asking,
			HttpServletRequest request, HttpServletResponse response) throws IOException {

		/* THE DOOR FIRST, AND NOTHING ABOUT THE BODY BEFORE IT. Measured on a real socket
		   on 21.09.2026: asked the other way round, a plain competitor holding nothing sent
		   `{}` and got 400 in 348 bytes, while the same body on a sibling address that maps
		   nothing got 404 in 425. One request, and he has learnt that an administrative
		   action lives at that address - which is the whole of what ADL A8 forbids (the owner's
		   own words in that section, of 30.07.2026: „Ne treba ni da budu svesni moderatori da
		   postoje akcije koje im nisu dodeljene."). It did not leak WHICH items exist; it leaked that
		   the route does, which is the same oracle one level up. A refusal about the form is
		   a refusal only somebody who may decide is entitled to hear.

		   AND THE BODY IS READ BY THIS METHOD, which is why it takes the request and not
		   `@RequestBody`. Measured over a socket on 02.10.2026: with the body bound as an argument,
		   a body that is not JSON, or none at all, was answered 400 in 427 bytes to a competitor
		   holding nothing, where the address that maps nothing answers 404 in 425. The same
		   oracle, because arguments are bound before the first line of this method and the door
		   below never ran. Taking the request leaves `consumes` asking about the type before
		   anything is dispatched, and nothing is read until the door has said yes. The shape is
		   `InboxWriteApi.write`'s.

		   AND NOTHING ABOUT THE KEY EITHER, which is why it arrives as an `AKey`. A word in the
		   key's place used to be answered 400 by Spring before this method ran, to EVERY signed-in
		   asker, while a number was 404 for him; now it is the key no row has, and it is answered as
		   an item that is not there, by the one line that answers that (`itemHeMayModerate`).
		   `hold` and `letGo` take it the same way. */
		Optional<Item> found = itemHeMayModerate(id, asking);

		if (found.isEmpty()) {
			return away(response);
		}

		Item item = found.get();

		/* AN EMPTY OBJECT, A BODY THAT IS NOT JSON AND NO BODY AT ALL ARE ONE ANSWER, which is the
		   one `InboxWriteApi` gives the same three: none of them carries a value this route could
		   act on, and the caller who sees it is by now somebody who may take this item. */
		Answered typed = read(request);

		if (typed == null || typed.approved() == null) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		/* FIGURES OF HIS OWN TRAVEL WITH AN APPROVED RUN AND WITH NOTHING ELSE. On a refusal they
		   would be figures nobody counts, and on another tab figures for a thing that has none;
		   taken and quietly dropped, either would tell the moderator his numbers were kept, which
		   is the reason `EventWriteApi` refuses a country beside a codebook town rather than
		   dropping it. */
		if (typed.amended() != null && !(typed.approved() && RESULTS.equals(item.queue()))) {
			return no(HttpStatus.BAD_REQUEST, AN_AMENDMENT_GOES_WITH_AN_APPROVED_RUN);
		}

		/* AND THE RACE A RUN IS COUNTED ON THE SAME WAY, for the same reason. Whether the run's
		   race is one the calendar holds is the row's to answer and is asked in `write`; what can
		   be answered from the request alone is answered here, before anything else is asked. */
		if ((typed.newRace() != null || typed.raceId() != null)
				&& !(typed.approved() && RESULTS.equals(item.queue()))) {
			return no(HttpStatus.BAD_REQUEST, A_RACE_IS_NAMED_ONLY_FOR_A_RUN_NOT_IN_THE_CALENDAR);
		}

		if (typed.newRace() != null && typed.raceId() != null) {
			return no(HttpStatus.BAD_REQUEST, THE_RACE_IS_NAMED_TWICE);
		}

		/* AND THE CIRCLE THE MODERATOR SET THE SAME WAY: with an approval of a picture that is cut and nothing
		   else, and only a circle the column holds (`Answered#crop`). The proof of a run is a picture that is
		   never cut, so an approval of a results row writes no circle and one sent beside it is refused here
		   rather than dropped (review of PR 845). */
		if (typed.crop() != null
				&& !(typed.approved() && item.photoId() != null && !RESULTS.equals(item.queue()))) {
			return no(HttpStatus.BAD_REQUEST, A_CIRCLE_GOES_WITH_AN_APPROVED_PICTURE);
		}

		if (typed.crop() != null && asTheColumnHolds(typed.crop()) == null) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		/* WHETHER THIS ROUTE CAN CARRY THE ANSWER OUT AT ALL, asked before anything about
		   the answer itself. The one tab it still cannot, {@code payments}, is refused rather
		   than recorded; the note at the head of this class says why. {@code results} stood
		   beside it until the owner's choice of 21.09.2026 settled what an approval writes. */
		if (!CARRIED_OUT_HERE.contains(item.queue())) {
			return no(HttpStatus.CONFLICT, NOT_DECIDED_ON_THIS_PORTAL_YET);
		}

		if (HoldingAnItem.mayTouch(item.hold(), asking.account(), clock.instant())
				!= HoldingAnItem.Answer.GO_AHEAD) {
			return no(HttpStatus.CONFLICT, SOMEBODY_ELSE_IS_READING_IT);
		}

		DecidingOnASubmission.Answer answer =
				new DecidingOnASubmission.Answer(typed.approved(), typed.reason());

		/* COMMENTS IS THE ONE QUEUE WHOSE REFUSAL NEEDS NOTHING IN THE BOX (ADL A64 A4): PDL
		   P22, „ne odbija nego brise, a napomena je neobavezna", the same sentence stated
		   twice in the diary, and the note beside it,
		   where there is one, is a trace for a moderator and never a reason the member is
		   owed. Asked of `item.queue()` rather than remembered as a second list: the schema
		   already names this queue by the same literal in `verification_refusal_says_why`. */
		return switch (DecidingOnASubmission.decide(new DecidingOnASubmission.Submission(
				item.state(), COMMENTS.equals(item.queue())), answer)) {
			case ALREADY_DECIDED -> no(HttpStatus.CONFLICT, SOMEBODY_ANSWERED_IT_ALREADY);
			case A_REFUSAL_NEEDS_A_REASON -> no(HttpStatus.BAD_REQUEST, A_REFUSAL_NEEDS_A_REASON);
			case APPROVE_IT, REJECT_IT -> {
				Carried carried;
				List<TheEditionsOfAName.Edition> stood = new ArrayList<>();

				try {
					carried = inOneTransaction.execute(committing -> write(item, answer, asking, typed, stood));
				}
				catch (TheCalendarMovedMeanwhile moved) {
					/* A REFUSAL MET AFTER THE ROW WAS CLAIMED, and the exception is what took the claim
					   back: thrown out of the transaction, it rolled back everything the answer had
					   written, so the row waits as it did and nothing of the answer is left. The
					   sentence is the one the same refusal gets before the claim. */
					yield no(HttpStatus.CONFLICT, moved.getMessage());
				}
				catch (TheDayOfAnEvent.TheAddressWasTakenMeanwhile taken) {
					/* AND THE ADDRESS THE EVENT WAS MOVING TO, taken after it was asked about: the same sentence
					   again, and the claim goes back with the transaction. */
					yield no(HttpStatus.CONFLICT, THE_EVENT_WOULD_MOVE_ONTO_ANOTHER);
				}
				catch (TheRunIsImpossible impossible) {
					/* FIGURES NOBODY RAN, met where the points are worked out, after the claim, and taken
					   back the same way; 400, because what is wrong is the figures and not the calendar. */
					yield no(HttpStatus.BAD_REQUEST, THE_RUN_IS_IMPOSSIBLE);
				}
				catch (HeHasAResultOnThisRace already) {
					/* AND THE ONE MET AT THE RESULT ITSELF, the same way and for the same reason: the
					   result is written after the claim, so a refusal there is thrown out of the
					   transaction and takes the claim back with it, and the run waits for the
					   moderator to refuse it with his own reason (PDL P6, 18.10.2026). */
					yield no(HttpStatus.CONFLICT, HE_HAS_A_RESULT_ON_THIS_RACE);
				}

				/* AND THE POST GOES AFTER THE TRANSACTION HAS COMMITTED, never inside it.
				   ADL A36, the owner's choice of 21.09.2026 for this very tab, among three outcomes
				   offered: the result and the rankings inside the transaction, the ducats and the post
				   after it (the journal's wording, not a sentence of his). The cost of the other
				   order is measured rather than supposed - B58, 14.09.2026: with sending
				   inside, one request held a pool connection 5,15 s when the relay hung, ten
				   at once took the whole pool, and a member's legitimate sign-in failed after
				   thirty seconds. The line in his inbox is a ROW and stays inside with
				   everything else the answer writes; only what leaves the building waits. */
				postAfterwards(carried);

				/* AND THE LINK OF AN EVENT THE RACE OF THIS APPROVAL MOVED TO ANOTHER DAY
				   ({@link TheEditionsOfAName#afterTheDayMoved}, which says why after the commit). */
				TheEditionsOfAName.followTheDaysThatMoved(db, inOneTransaction, stood);

				/* AND THE DUCATS AFTER IT, for the same reason and from the same place: an approved run,
				   new or a correction, and nothing for a refusal, which moves no result. What the message
				   names is read off the result that carried him over (V97, PDL 12.11.2026), not off this
				   act, so it is not handed over from here. */
				if (carried.approved() != null) {
					ducats.follow(carried.member());
				}

				yield carried.answer();
			}
		};
	}

	/**
	 * WHAT WAS SENT, TURNED INTO THE RECORD, OR NOTHING AT ALL.
	 *
	 * <p>The application's own {@link ObjectMapper}, so a body is read exactly as
	 * {@code @RequestBody} would have read it and the only thing that changed about reading it is
	 * WHEN. Read off the stream and not into an array first, so a body is never held whole: a
	 * parser stops at the first byte it cannot use, which is all a body that is not JSON costs.
	 *
	 * <p>Absent, empty and unreadable are one answer and not three, for the reason
	 * {@code InboxWriteApi} gives for the same shape: none of them carries a single value this
	 * route could act on. Written with no condition of its own, on purpose: Jackson refuses empty
	 * input exactly as it refuses input it cannot parse, so a check for one would be a branch
	 * beside a road that already goes where it should.
	 */
	private Answered read(HttpServletRequest request) throws IOException {
		try {
			return json.readValue(request.getInputStream(), Answered.class);
		}
		catch (JacksonException cannot) {
			return null;
		}
	}

	/**
	 * EVERYTHING ONE ANSWER CHANGES, IN ONE TRANSACTION.
	 *
	 * <p>What an approval MEANS comes first and the row is marked after it, so a
	 * consequence that cannot be carried out - a name taken since the proposal was sent, a
	 * founder who joined a team in the meantime - leaves the item standing in the queue
	 * rather than answered and unfulfilled. Both of those are real: PDL P13 says a name „ne
	 * sme biti zauzet nekim vec odobrenim timom" and that a member may not found a second
	 * team while he is in one, and {@link TeamWriteApi} names both as the decider's to
	 * enforce, „koja je gde napisana i merena" on the portal's own side.
	 */
	private Carried write(Item item, DecidingOnASubmission.Answer answer,
			WhoIsAsking.Member asking, Answered typed, List<TheEditionsOfAName.Edition> stood) {

		/* THE FREEZE IS HELD STILL FIRST, before any row and before the clock, when an approval makes a team:
		   the season of a team made out of a proposal is „Never a season whose tables have frozen”
		   (`SeasonClock.seasonAProposedTeamIsOf`), and that is read off the clock below. Without this an
		   approval that read 15:59:59 could commit after the job of 1 January took its snapshot, and write a
		   team and its founder into the season the job had just closed. The same first statement every road
		   that writes a membership has (`ASeasonBegins.holdTheFreezeStill`). A refusal writes no season, and
		   the change of a team that exists keeps the one it has. */
		if (answer.yes() && isATeam(item)) {
			ASeasonBegins.holdTheFreezeStill(db);
		}

		/* A RUN FIRST, before its picture: a run that has been changed may have been given a picture it did not
		   have, and the moderator who has the older one open is told that it changed and not that his form is
		   missing a picture nobody showed him. */
		Optional<ResponseEntity<?>> runUnnamed = whyTheRunIsNotNamedRight(item, typed);

		if (runUnnamed.isPresent()) {
			return new Carried(runUnnamed.get(), null, null);
		}

		/* WHAT THE DECISION IS ABOUT IS SETTLED BEFORE ANYTHING IS READ FOR IT, from the request and
		   the row alone and writing nothing: a decision about a picture names the picture the
		   moderator saw and the circle over it, and a decision about anything else names neither.
		   Whether the row STILL holds that picture is not asked here but by the next call, which is
		   the first thing in this transaction to touch the row and takes its lock before it looks. */
		Optional<ResponseEntity<?>> unnamed = whyThePictureIsNotNamedRight(item, typed);

		if (unnamed.isPresent()) {
			return new Carried(unnamed.get(), null, null);
		}

		/* AND THE SAME FOR A TEXT: a decision about one names the words the moderator read, and a
		   decision about anything else names none. */
		Optional<ResponseEntity<?>> textUnnamed = whyTheTextIsNotNamedRight(item, typed);

		if (textUnnamed.isPresent()) {
			return new Carried(textUnnamed.get(), null, null);
		}

		/* AND FOR A TEAM: a decision about a proposal or a change names the words the moderator had in
		   front of him (`seenTeam`), the same for an approval and a refusal, and a decision about
		   anything else names none. */
		Optional<ResponseEntity<?>> teamUnnamed = whyTheTeamIsNotNamedRight(item, typed);

		if (teamUnnamed.isPresent()) {
			return new Carried(teamUnnamed.get(), null, null);
		}

		/* THE RACE A RUN IS COUNTED ON BEFORE EVERYBODY, held as it is until the result is written. */
		if (answer.yes() && RESULTS.equals(item.queue())) {
			theEventOfADescribedRunIsHeld(item, typed);
			theRaceOfTheRunIsHeld(item, typed);

			/* WHOEVER WAITED THERE MAY HAVE WAITED FOR THE ONE WHO ANSWERED THIS CARD: every approval that names an event by
			   words takes the one turn of the links. The run is then on a race already, and what this answer names for it would
			   be refused as a form filled wrong, where the truth is that somebody was first. */
			if (!db.sql("select exists(select 1 from verification where id = ? and state = 'waiting')")
					.param(item.id()).query(Boolean.class).single()) {
				return new Carried(no(HttpStatus.CONFLICT, SOMEBODY_ANSWERED_IT_ALREADY), null, null);
			}
		}

		/* AND THE EVENT A RATING IS WRITTEN ONTO, for the same reason: before the man who sent it and before the card. */
		if (answer.yes() && COMMENTS.equals(item.queue())) {
			theEventOfTheRatingIsHeld(item);
		}

		/* THE MEMBER, AND THEN HIS CARD. One who is gone has taken his cards with him, so there is nothing left to answer,
		   and the sentence is the one the claim below gives to a card that is not waiting any more. */
		if (!theMemberIsHeldBeforeHisCard(item)) {
			return new Carried(no(HttpStatus.CONFLICT, SOMEBODY_ANSWERED_IT_ALREADY), null, null);
		}

		/* THE ROW OF A RUN IS TAKEN AND THEN LOOKED AT, before its picture is and before anything of the run is
		   read: a member's change of it is written on THIS row and takes it first ({@link ResultWriteApi}), so
		   everything read of the run below is the run the moderator saw. */
		Optional<ResponseEntity<?>> notTheRunHeSaw = whyTheRunIsNotTheOneHeSaw(item, typed);

		if (notTheRunHeSaw.isPresent()) {
			return new Carried(notTheRunHeSaw.get(), null, null);
		}

		/* THE ROW IS TAKEN HERE, FIRST, AND THEN LOOKED AT, for a decision about a picture (every other
		   decision passes through this line without touching the database). See the head of this class
		   for why it is two statements and what was measured. For a picture everything below this line
		   runs with the row held, so the picture and the circle compared here are the ones the claim
		   below acts on. */
		Optional<ResponseEntity<?>> notTheOneHeSaw = whyThePictureIsNotTheOneHeSaw(item, typed);

		if (notTheOneHeSaw.isPresent()) {
			return new Carried(notTheOneHeSaw.get(), null, null);
		}

		/* THE ROW IS TAKEN AND THEN LOOKED AT FOR A TEXT TOO (every other decision passes through this
		   line without touching the database). A member's correction is an upsert on THIS row
		   (`MeWriteApi.queued`), so the words it holds can change under a decision that has read the
		   row and not yet claimed it: the claim below would then match the row all the same (it is
		   still waiting) and publish the words read BEFORE the wait, which is not what the row holds
		   and not what the moderator saw. */
		Optional<ResponseEntity<?>> notTheTextHeRead = whyTheTextIsNotTheOneHeRead(item, typed);

		if (notTheTextHeRead.isPresent()) {
			return new Carried(notTheTextHeRead.get(), null, null);
		}

		/* THE ROW IS TAKEN AND THEN LOOKED AT FOR A TEAM TOO. A second change of a team is written over
		   the card that waits (`TeamWriteApi.replaceTheChangeThatWaits`, which takes the same row
		   first), so the words it holds can change under a decision that has read the card and not
		   yet claimed it; the claim below would then match all the same and make the team out of the
		   words read BEFORE the wait. */
		Optional<ResponseEntity<?>> notTheChangeHeSaw = whyTheChangeIsNotTheOneHeSaw(item, typed);

		if (notTheChangeHeSaw.isPresent()) {
			return new Carried(notTheChangeHeSaw.get(), null, null);
		}

		/* WHAT AN APPROVAL WOULD RUN INTO, ASKED FIRST AND WRITING NOTHING. It has to be
		   settled before the row is claimed: asked afterwards it would need the transaction
		   rolled back, and a rollback inside a test-managed transaction poisons the outer one
		   instead. Nothing here writes, so there is nothing to undo.
		   A schedule proposal's own day asked the identical question of PDL P10b here, read
		   once and carried to a write further down for the same reason team proposals are -
		   from V30 until PDL P10a, 22.09.2026 took the queue away with the question still
		   answered where it always was, {@code EventWriteApi.wouldStrandAResultInAnotherYear},
		   just no longer asked a second time from this route. */
		/* A PROPOSAL IS BEHIND A TEAMS ROW THAT POINTS AT ONE, and a team's logo (V112) points at none: the teams
		   tab holds both since 25.11.2026, told apart by the pointer and never by the tab. */
		Proposal proposal = isATeam(item) ? proposalBehind(item) : null;

		/* AND AS THE MODERATOR CORRECTED IT, where he did and only on an approval: a refusal makes
		   nothing, so nothing it carries can be wrong. Asked here, with the refusals, and writing
		   nothing (`TeamAsCorrected` says why the correction never goes back into the proposal). */
		if (proposal != null && answer.yes() && typed.team() != null) {
			Optional<Proposal> corrected = corrected(proposal, typed.team());

			if (corrected.isEmpty()) {
				return new Carried(no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE), null, null);
			}

			proposal = corrected.get();
		}

		/* AND WHAT A RESULT ROW IS ABOUT, read the same way and for the same reason. It is
		   read for a REFUSAL too and not only for an approval, because {@link #tell} on a
		   refused result says nothing about the run - the reason the moderator typed is the
		   whole of that message - so nothing here depends on the answer. */
		boolean namesARun = RESULTS.equals(item.queue()) && item.resultSubmissionId() != null;
		Submission sent = namesARun ? submissionBehind(item).orElse(null) : null;

		/* A RUN THAT WENT WHILE THIS WAITED, with its race, its event or the result it corrects, has taken its card with it:
		   the sentence is the one the claim below gives to a card that is not waiting any more. */
		if (namesARun && sent == null) {
			return new Carried(no(HttpStatus.CONFLICT, SOMEBODY_ANSWERED_IT_ALREADY), null, null);
		}

		/* THE SEASON, READ ONCE AND USED BY BOTH HALVES, off the day the proposal was SENT (see the
		   head of this class). Read twice - once to refuse and once to write - it would be the same
		   fact with two homes, which is the thing this file spends most of its words avoiding. */
		int season = SeasonClock.seasonAProposedTeamIsOf(item.raisedAt().atZone(SeasonClock.ZONE),
				clock.instant().atZone(SeasonClock.ZONE));

		if (answer.yes() && proposal != null) {
			Optional<ResponseEntity<?>> refused = whyTheTeamCannotBeMade(proposal, season);

			if (refused.isPresent()) {
				return new Carried(refused.get(), null, null);
			}
		}

		/* AND THE SAME FOR A RESULT: asked before the row is claimed, writing nothing, so a
		   run this route cannot count leaves the item standing in the queue rather than
		   answered and unfulfilled. Asked of the QUEUE and not of `sent`, because `sent` is
		   empty for two different reasons - a row in another tab, and a results row naming no
		   submission - and only the second is a refusal.

		   WHAT IS COUNTED AND ON WHICH RACE is worked out here too, once, and carried to the
		   writing half: the race a run on a race the calendar does not hold will be counted on is
		   decided by the answer, and the race and the figures must be the same ones the refusals
		   above them were asked about. */
		Counting counting = null;

		if (answer.yes() && RESULTS.equals(item.queue())) {
			counting = howTheRunIsCounted(sent, typed);

			if (counting.refused() != null) {
				return new Carried(counting.refused(), null, null);
			}
		}

		String state = answer.yes() ? DecidingOnASubmission.APPROVED : DecidingOnASubmission.REJECTED;

		/* THE STATE, THE MOMENT, THE ACCOUNT AND THE NAME IT WAS DECIDED UNDER, plus the
		   picture let go - all in one statement, because V9 ties them together with three
		   biconditionals and a row that satisfied two of them would be refused anyway.

		   THE NAME COMES OFF THE ACCOUNT AND NOT OFF THE MEMBER, and those are two different
		   values rather than the same one read twice: PDL P21 has a parent holding the
		   account of a competitor under sixteen, so `account.first_name` is the parent's and
		   `competitor.first_name` is the child's. Selected inside the statement, there is no
		   variable in between for the other one to arrive in.

		   `decided_at` is the DATABASE's `now()`, which is V9's own default for `raised_at`
		   and the same sentence: a moment read off this server would be a second home for
		   what time it is. The Clock bean above decides nothing about when a decision was
		   made; it decides whether a fifteen minute spell has run out, which season has frozen
		   by now and whether a race has been run yet, which are questions a case has to be
		   able to move. */
		/* AND THE CONDITION ON THE STATE IS THE WHOLE OF WHAT MAKES THIS ONE DECISION.
		 *
		 * Measured on 21.09.2026 over real sockets, two moderators released by a barrier:
		 * without it BOTH were answered 200, twelve times out of twelve. Worse than a
		 * duplicate: with one approving and one refusing, six times out of six the team was
		 * made, the founder was written into it, and he was ALSO sent a message saying his
		 * item had been refused, while the row settled on `approved`. Two messages in one
		 * inbox contradicting each other, and no fault anywhere.
		 *
		 * `DecidingOnASubmission.decide` had already been asked and had answered - it read
		 * the state OUTSIDE this transaction, which is a check-then-act, and the portal's own
		 * precedent says what that is worth: `PaymentNumberConcurrencyTest` exists because a
		 * check-then-act written in Java passes every sequential case and fails only under
		 * concurrency (a paraphrase of that class's own note, not a sentence of the owner's).
		 *
		 * So the claim is the UPDATE and the answer is the COUNT. `where state = 'waiting'`
		 * makes the statement take the row's lock and re-read it after the other transaction
		 * commits; the loser matches nothing, writes nothing, and is told 409, which is what
		 * follows from the owner's answer about the shared queue (PDL P9, 18.09.2026, as the journal
		 * derives it: a second moderator who meets an item that is held gets a refusal, not a
		 * silent failure). It is also why every consequence below
		 * happens AFTER this line and not before it. */
		/* AND THE PICTURE HE SAW IS NOT ASKED HERE. For a decision about a picture the row was taken
		 * and compared at the top of this method and is held until this transaction ends, so this
		 * claim cannot lose it to a member's send, and the key and the circle it acts on are the ones
		 * that were compared. A miss therefore means one thing for every kind of decision: somebody
		 * decided the row first. */
		int claimed = db.sql("update verification set state = ?, decided_at = now(),"
						+ " decided_by = a.id,"
						+ " decided_by_name = a.first_name || ' ' || a.last_name,"
						+ " reason = ?, photo_id = null"
						+ " from account a where verification.id = ? and verification.state = ?"
						+ " and a.id = ?")
				.params(state, DecidingOnASubmission.reasonAsItGoesIn(answer), item.id(),
						DecidingOnASubmission.WAITING, asking.account())
				.update();

		if (claimed == 0) {
			return new Carried(no(HttpStatus.CONFLICT, SOMEBODY_ANSWERED_IT_ALREADY), null, null);
		}

		/* AND THE HOLD GOES WITH THE ANSWER. Nothing is being read any more, and a decided
		   row carrying a hold would be the one shape V28 says it cannot refuse by itself. */
		db.sql("delete from verification_lock where verification_id = ?").param(item.id()).update();

		/* FOUR QUEUES, FOUR MEANINGS, and the chain ends on an unconditional `else` rather
		   than on a fourth named check: `item.queue()` is one of exactly the four
		   `CARRIED_OUT_HERE` names by the time this runs - `decide` above already refused
		   anything else - so asking a fourth time would be a branch nothing can ever take
		   the other way, which is the shape this file removes rather than writes (V29's own
		   trigger function says why in as many words). PROFILES is the one left as the
		   catch, because it is the one queue this method already reads straight off `item`
		   with no proposal of its own to fetch. A fourth branch stood here for SCHEDULE,
		   calling {@code moveTheEvent}, from V30 until PDL P10a, 22.09.2026 took the queue
		   away the same day: „Redova je pet, ne šest." */
		Run approved = null;

		if (answer.yes()) {
			if (proposal != null) {
				makeTheTeam(proposal, season);
			} else if (TEAMS.equals(item.queue())) {
				publishTheLogo(item, typed);
			} else if (COMMENTS.equals(item.queue())) {
				publishTheComment(item);
			} else if (RESULTS.equals(item.queue())) {
				approved = countTheResult(item, sent, counting, stood);
			} else {
				publishTheProfile(item, typed);
			}
		} else if (!COMMENTS.equals(item.queue())) {
			/* COMMENTS NEVER REACHES HERE (ADL A64 A4). PDL P22, „Jedini red bez njega je red
			   komentara, gde se ne odbija nego brise, a napomena je neobavezna i namenjena
			   moderatorima" says the note beside a deleted comment - where there is one - is
			   not a reason owed to the member, unlike the other two that reach this
			   branch, which PDL P22 requires the opposite of: „razlog stize u sanduce onome
			   ko je stavku poslao". */
			tell(item.competitorId(), "Stavka je odbijena",
					DecidingOnASubmission.reasonAsItGoesIn(answer));
		}

		return new Carried(ResponseEntity.ok(new Decided(item.id(), state)), item.competitorId(),
				approved);
	}

	/**
	 * THE MEMBER A CARD IS ABOUT, HELD BEFORE THE CARD (the class note), and whether he is still there. A card about
	 * nobody holds nobody, and that is no reason to refuse it.
	 *
	 * <p><b>{@code for no key update}</b>, because an approval writes his row (his words, his picture) and every
	 * decision then names him in a message; the share a message or a send of his takes goes through it, and a rating of
	 * his, which holds him {@code for update}, takes turns with it.
	 *
	 * <p><b>A card of a run he DESCRIBED is the one kind held only {@code for key share} here</b>, which is all that his
	 * deletion has to meet. An approval of such a run may have to hold an event after the card ({@link #aRaceOnTheEvent}:
	 * one that is there when the answer comes is held before him, {@link #theEventOfADescribedRunIsHeld}, and one made
	 * between then and the insert is not),
	 * and an edit of a race holds the event, the race and then every member whose run it counts again
	 * ({@link RaceWriteApi}); held harder here, he would come before the event and the two would be a cycle.
	 * {@link #countTheResult} takes him at that strength once the event is held. A run on a race of the calendar holds no
	 * event, its race is held before him ({@link #theRaceOfTheRunIsHeld}), and he is held here as for every other card.
	 */
	private boolean theMemberIsHeldBeforeHisCard(Item item) {
		boolean describedRun = Boolean.TRUE.equals(db.sql("select exists(select 1 from result_submission where id = ?"
						+ " and race_id is null)")
				.param(item.resultSubmissionId()).query(Boolean.class).single());

		return item.competitorId() == null || db.sql("select id from competitor where id = ? "
						+ (describedRun ? "for key share" : "for no key update"))
				.param(item.competitorId()).query(Long.class).optional().isPresent();
	}

	/**
	 * THE EVENT THE ANSWER NAMES FOR A RUN HE DESCRIBED, WHERE IT IS THERE ALREADY, HELD BEFORE THE MEMBER AND THE CARD:
	 * the order an edit of a race keeps (the event, the race, everybody who ran). Held after them, the approval stood with
	 * his row and his card while it waited for the event, and an edit of a race that held the event and waited behind
	 * another writer of his row closed the circle, which the database broke with a 500 (review of PR 980, round 2,
	 * N1). The event is found as {@link #howTheRunIsCounted} finds it, by its key or by the address its name has in the
	 * year of the run, and nothing is judged here: an answer that is refused is refused by the questions below.
	 */
	private void theEventOfADescribedRunIsHeld(Item item, Answered typed) {
		NewRace asked = typed.newRace();

		if (asked == null) {
			return;
		}

		db.sql("select race_date from result_submission where id = ? and race_id is null")
				.param(item.resultSubmissionId()).query(LocalDate.class).optional()
				.ifPresent(day -> {
					if (asked.eventId() != null) {
						TheDayOfAnEvent.theEventHeldForThisWrite(db, asked.eventId());
					} else if (!isNothing(asked.eventName())) {
						String name = asked.eventName().strip();

						TheEditionsOfAName.oneWriterOfTheLinksAtATime(db);
						TheDayOfAnEvent.theEventAt(db, EventAddress.of(name, day)).ifPresentOrElse(
								there -> TheDayOfAnEvent.theEventHeldForThisWrite(db, there.id()),
								() -> TheEditionsOfAName.theEventsItCouldJoinAreHeld(db, name, null));
					}
				});
	}

	/**
	 * THE EVENT A RATING IS ABOUT, HELD BEFORE THE MAN WHO SENT IT AND BEFORE THE CARD, by an approval, which writes the
	 * rating onto it ({@link #publishTheComment}). The deletion of an event holds the event and then everybody who had rated
	 * it, and comes to their cards by cascade. A man who sends his rating after the deletion has read them is held by
	 * nobody, so an approval of it took his card and then wanted the event, against the deletion that held the event and
	 * wanted the card ({@code deadlock detected}, review of PR 996, N1).
	 *
	 * <p><b>{@code for no key update} and not the share the insert takes</b>: the deletion takes the event that way first and
	 * harder at its end, so two that shared it would each wait for the other.
	 *
	 * <p>An event that is gone has taken the card with it, and the claim below answers that.
	 */
	private void theEventOfTheRatingIsHeld(Item item) {
		db.sql("select e.id from btl_event e join comment_submission cs on cs.event_id = e.id where cs.id = ?"
						+ " for no key update of e")
				.param(item.commentSubmissionId()).query(Long.class).optional();
	}

	/**
	 * THE RACE THE RUN WILL BE COUNTED ON, HELD AS IT IS ({@code for share}) UNTIL THE RESULT IS WRITTEN: the run's own, or
	 * the one the answer names for a run he described. {@link ResultsByTheLeagueApi} holds it the same way at its save and
	 * says why; read plainly, a race whose length was being changed gave an approved run the points of the old length, and an
	 * approved correction was written over by a recount that had read the run before it.
	 *
	 * <p><b>Before the member and before the card</b>: an edit of the race holds it and then the members it counts again,
	 * and a deletion of the race holds it and takes the submissions on it, with their cards, by cascade.
	 *
	 * <p>A run on a race named by words holds no race here: it goes on an event, the event is held
	 * ({@link #theEventOfADescribedRunIsHeld}, {@link #aRaceOnTheEvent}), and every edit of a race holds its event
	 * first.
	 */
	private void theRaceOfTheRunIsHeld(Item item, Answered typed) {
		db.sql("select id from race where id = coalesce((select race_id from result_submission where id = ?),"
						+ " cast(? as bigint)) for share")
				.params(item.resultSubmissionId(), typed.raceId()).query(Long.class).optional();
	}

	/**
	 * THE TEXT BECOMES HIS BIOGRAPHY, OR THE PICTURE BECOMES HIS PORTRAIT.
	 *
	 * <p>One tab and two kinds of item, told apart by {@code photo_id} exactly as
	 * {@link MeWriteApi} tells them apart: „the profiles tab carries both (PDL P28a,
	 * 06.08.2026), and a picture waiting is not a text waiting". The schema is what offers
	 * the distinction and nothing here invents a second mark for it.
	 *
	 * <p>A row about nobody cannot be published onto anybody, and it is not a fault: the
	 * statements simply match no member and the decision is still recorded. That is a state
	 * V9 allows on purpose and this is what it does here.
	 */
	private void publishTheProfile(Item item, Answered typed) {
		if (item.photoId() == null) {
			/* THE WORDS THE ROW WAS FOUND TO HOLD WHEN IT WAS TAKEN, and not `item.body()`: that was read
			   before the lock, and a correction that landed while this request waited for the row has
			   changed it since. `typed.seenText()` is equal to what the row held under the lock
			   (`whyTheTextIsNotTheOneHeRead`, which refuses every other case), so this is the text
			   that was read, compared and is now published - one text, not three. */
			db.sql("update competitor set bio = ? where id = ?")
					.params(typed.seenText(), item.competitorId()).update();
		} else {
			/* THE CIRCLE THE MODERATOR LEFT, where he moved it, written onto the picture before it goes onto
			   the profile (`Answered#crop`). On the row's own picture, which the claim above has let go of
			   and the profile is about to hold: the database deletes a `photo` row nobody holds only at the
			   end of the transaction (V54), so the row is there to be written. */
			VerificationApi.Crop set = typed.crop() == null ? null : asTheColumnHolds(typed.crop());

			if (set != null) {
				db.sql("update photo set crop_x = ?, crop_y = ?, crop_diameter = ? where id = ?")
						.params(set.x(), set.y(), set.size(), item.photoId()).update();
			}

			db.sql("update competitor set photo_id = ? where id = ?")
					.params(item.photoId(), item.competitorId()).update();
		}
	}

	/**
	 * THE PICTURE BECOMES THE TEAM'S LOGO (owner, PDL 25.11.2026, „Urednik tima postavlja znak tima slikom”, and the
	 * derivation of the same day: „Znak koji pošalje urednik tima ide moderatoru na odobrenje i ne vidi se dok nije
	 * odobren”). {@link #publishTheProfile}'s picture half, onto {@code team.logo_id}: the circle the moderator left
	 * is written onto the picture first, then the team holds it, and whatever logo it held before is let go and goes
	 * at the end of the transaction (V54). <b>Nobody is told</b> (the owner's answer of 25.11.2026: „odobren logo ne
	 * šalje poruku”); a refusal tells the sender its reason, as every refusal of this route does.
	 *
	 * <p>The row names its team (V112) and goes with it ({@code verification_team_fk}), so the team is there.
	 */
	private void publishTheLogo(Item item, Answered typed) {
		VerificationApi.Crop set = typed.crop() == null ? null : asTheColumnHolds(typed.crop());

		if (set != null) {
			db.sql("update photo set crop_x = ?, crop_y = ?, crop_diameter = ? where id = ?")
					.params(set.x(), set.y(), set.size(), item.photoId()).update();
		}

		db.sql("update team set logo_id = ? where id = ?").params(item.photoId(), item.teamId()).update();
	}

	/**
	 * A circle as the column holds it (V21, {@code numeric(9, 8)}), or nothing where one of its three is
	 * missing or is not a fraction the column takes: the same test a circle sent with a picture passes
	 * ({@link MePhotoApi#fractionOf(BigDecimal, boolean)}), so a circle the moderator sets is held to what
	 * the member's is.
	 */
	private static VerificationApi.Crop asTheColumnHolds(VerificationApi.Crop crop) {
		BigDecimal x = MePhotoApi.fractionOf(crop.x(), true);
		BigDecimal y = MePhotoApi.fractionOf(crop.y(), true);
		BigDecimal size = MePhotoApi.fractionOf(crop.size(), false);

		return x == null || y == null || size == null ? null : new VerificationApi.Crop(x, y, size);
	}

	/**
	 * WHETHER THE REQUEST NAMES A PICTURE WHERE THERE IS ONE AND NONE WHERE THERE IS NOT, asked of
	 * the request and the row alone and writing nothing.
	 *
	 * <p>A picture is named by TWO things, the key and the circle, and both or neither: the key
	 * alone is not the print (see {@link Answered#seenCrop}). Two of the four combinations are a
	 * refusal, and neither is about the state of anything, which is why they are answered here: a
	 * row that holds a picture and a request that names it incompletely (neither, or the key without
	 * the circle, or the circle with a part missing) is a form not filled in
	 * ({@link #THE_FORM_IS_NOT_COMPLETE}, the sentence every body that carries no decision gets), and a
	 * request that names ANY part of one beside a row that holds none is a field that rides with the
	 * wrong decision ({@link #A_SEEN_PICTURE_GOES_WITH_A_DECISION_ABOUT_ONE}). Both are 400. Of the
	 * other two, neither names a picture beside a row that holds none and needs nothing, and both
	 * naming one is the picture itself, which this does not ask: {@link #whyThePictureIsNotTheOneHeSaw}
	 * does, with the row held.
	 *
	 * <p><b>Asked of the ROW and not of the queue.</b> {@code PendingQueue.tsx} draws a picture on
	 * any card whose {@code photoId} is not null, "whichever tab it stands in" (the note on
	 * {@code WaitingPicture}), and the screen asks the same fact to decide what it sends, so the
	 * two cannot come apart. Two tabs hold one since 25.11.2026: the profiles tab ({@code MePhotoApi})
	 * and the teams tab, where a team's logo waits ({@code TeamLogoApi}, V112), decided the same way
	 * (owner, 12.08.2026: „Prolazi kroz isto odobravanje kao profilna slika”). A third since 28.11.2026: the
	 * results tab, where a picture sent as the proof of a run waits ({@code ResultWriteApi}), whose queue
	 * ({@code ReviewQueue.tsx}) names it the same way.
	 *
	 * <p><b>The same answer for the approval and the refusal</b> (PDL, 10.10.2026: „I odbijanje
	 * slike traži viđenu sliku."), which is why this takes no {@code answer}: a version that asked
	 * it only of an approval would leave a refusal that rejects a picture nobody looked at, and
	 * the owner refused exactly that outcome („Odbijeno: da otisak traži samo odobravanje").
	 */
	private static Optional<ResponseEntity<?>> whyThePictureIsNotNamedRight(Item item,
			Answered typed) {

		if (item.photoId() == null) {
			return typed.seenPhotoId() == null && typed.seenCrop() == null ? Optional.empty()
					: Optional.of(no(HttpStatus.BAD_REQUEST, A_SEEN_PICTURE_GOES_WITH_A_DECISION_ABOUT_ONE));
		}

		return typed.seenPhotoId() == null || !isWhole(typed.seenCrop())
				? Optional.of(no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE))
				: Optional.empty();
	}

	/** A circle with all three of its fractions, which is the only kind a decision can name. */
	private static boolean isWhole(VerificationApi.Crop crop) {
		return crop != null && crop.x() != null && crop.y() != null && crop.size() != null;
	}

	/**
	 * WHETHER THE ROW STILL HOLDS THE PICTURE THE MODERATOR SAW, THE CIRCLE INCLUDED, asked of the
	 * row WHILE HOLDING IT. Writes nothing, and the first thing a decision about a picture does to
	 * the database.
	 *
	 * <p><b>Two statements, in this order, and the order is the whole of it</b> (the head of this
	 * class has the measurement). The first locks the waiting row and waits for any send of the
	 * member's that is in the middle of its work; it returns the key the row holds AFTER that wait,
	 * because a statement that waited re-checks the locked row. The second reads the circle of that
	 * picture in a statement of its own, which takes its snapshot after the wait and so sees what
	 * the send committed. Folded into one statement by a join the circle would be the one the
	 * statement saw before it waited, and the decision would go through on a circle the moderator
	 * never had in front of him.
	 *
	 * <p><b>Nothing here when the row is not waiting any more</b>: somebody decided it while this
	 * request stood behind the lock, and the claim below then answers what it always did for that,
	 * {@link #SOMEBODY_ANSWERED_IT_ALREADY}. A moderator who lost a race is never told the picture
	 * was changed.
	 *
	 * <p><b>The circle is compared by value</b> ({@code compareTo}), not by {@code equals}, which
	 * on a {@code BigDecimal} compares the scale as well: the column keeps eight decimals and the
	 * screen sends back the number it read, {@code 0.3} for {@code 0.30000000}.
	 */
	private Optional<ResponseEntity<?>> whyThePictureIsNotTheOneHeSaw(Item item, Answered typed) {

		if (typed.seenPhotoId() == null) {
			return Optional.empty();
		}

		Optional<Long> held = db.sql("select photo_id from verification where id = ? and state = ?"
						+ " for update")
				.params(item.id(), DecidingOnASubmission.WAITING)
				.query(Long.class)
				.optional();

		if (held.isEmpty()) {
			return Optional.empty();
		}

		VerificationApi.Crop now = db.sql("select crop_x, crop_y, crop_diameter from photo"
						+ " where id = ?")
				.param(held.get())
				.query((row, number) -> new VerificationApi.Crop(row.getBigDecimal(1),
						row.getBigDecimal(2), row.getBigDecimal(3)))
				.single();

		VerificationApi.Crop saw = typed.seenCrop();

		boolean theSame = held.get().equals(typed.seenPhotoId())
				&& now.x().compareTo(saw.x()) == 0
				&& now.y().compareTo(saw.y()) == 0
				&& now.size().compareTo(saw.size()) == 0;

		return theSame ? Optional.empty()
				: Optional.of(no(HttpStatus.CONFLICT, THE_PICTURE_WAS_CHANGED));
	}

	/**
	 * WHETHER THE REQUEST NAMES THE RUN WHERE THERE IS ONE AND NONE WHERE THERE IS NOT, asked of the request and
	 * the row alone and writing nothing: {@link #whyTheTextIsNotNamedRight} for a run. And a run that had been
	 * changed before this request read its row is answered here already, with what {@link
	 * #whyTheRunIsNotTheOneHeSaw} answers for one changed since.
	 */
	private static Optional<ResponseEntity<?>> whyTheRunIsNotNamedRight(Item item, Answered typed) {

		if (item.resultSubmissionId() == null) {
			return typed.seenRunSentAt() == null ? Optional.empty()
					: Optional.of(no(HttpStatus.BAD_REQUEST, A_SEEN_RUN_GOES_WITH_A_DECISION_ABOUT_ONE));
		}

		if (typed.seenRunSentAt() == null) {
			return Optional.of(no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE));
		}

		return item.raisedAt().equals(typed.seenRunSentAt()) ? Optional.empty()
				: Optional.of(no(HttpStatus.CONFLICT, THE_RUN_WAS_CHANGED));
	}

	/**
	 * WHETHER THE ROW STILL HOLDS THE RUN THE MODERATOR SAW, asked of the row WHILE HOLDING IT: the shape of
	 * {@link #whyTheTextIsNotTheOneHeRead}, one statement because the moment is a column of the locked row, and
	 * nothing where the row is not waiting any more, which the claim answers.
	 */
	private Optional<ResponseEntity<?>> whyTheRunIsNotTheOneHeSaw(Item item, Answered typed) {

		if (typed.seenRunSentAt() == null) {
			return Optional.empty();
		}

		Optional<Instant> held = db.sql("select raised_at from verification where id = ? and state = ?"
						+ " for update")
				.params(item.id(), DecidingOnASubmission.WAITING)
				.query((row, number) -> row.getTimestamp(1).toInstant())
				.optional();

		return held.isEmpty() || held.get().equals(typed.seenRunSentAt()) ? Optional.empty()
				: Optional.of(no(HttpStatus.CONFLICT, THE_RUN_WAS_CHANGED));
	}

	/**
	 * A CARD OF A TEAM, WHICH IS ONE THAT HAS A PROPOSAL BEHIND IT (a new team or the change of one).
	 */
	private static boolean isATeam(Item item) {
		/* A proposal is on the teams tab and nowhere else (`verification_only_the_teams_queue_carries_a_proposal`),
		   so the proposal is the whole question. */
		return item.teamProposalId() != null;
	}

	/**
	 * WHETHER THE REQUEST NAMES THE WORDS OF A TEAM WHERE THERE ARE SOME AND NONE WHERE THERE ARE NOT,
	 * asked of the request and the row alone and writing nothing: {@link #whyTheTextIsNotNamedRight}
	 * for a team.
	 *
	 * <p>The name, the town and its country are the three things a team cannot be made without, so a
	 * request that leaves one out is a form not filled in; the description and the link may be empty
	 * and are read as empty when absent. <b>The same for the approval and the refusal</b>, which is
	 * what {@code seenPhotoId} and {@code seenText} do and for the same reason: a reason typed about
	 * one change would otherwise reach the member as the verdict on another.
	 */
	private static Optional<ResponseEntity<?>> whyTheTeamIsNotNamedRight(Item item, Answered typed) {
		TeamAsCorrected seen = typed.seenTeam();

		if (isATeam(item)) {
			return seen == null || TeamWriteApi.isNothing(seen.name()) || TeamWriteApi.isNothing(seen.city())
					|| TeamWriteApi.isNothing(seen.country())
					? Optional.of(no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE))
					: Optional.empty();
		}

		return seen == null ? Optional.empty()
				: Optional.of(no(HttpStatus.BAD_REQUEST, A_SEEN_TEAM_GOES_WITH_A_DECISION_ABOUT_ONE));
	}

	/**
	 * WHETHER THE CARD STILL HOLDS THE WORDS THE MODERATOR SAW, asked of the card WHILE HOLDING IT.
	 * Writes nothing, and the first thing a decision about a team does to the database.
	 *
	 * <p><b>Two statements, in this order</b>, the picture's shape and for its reason: the first takes the
	 * row of the card ({@code for update}, {@code state = 'waiting'}) and waits for any change of the team
	 * that is in the middle of being written over it; the second reads the words in a statement of its
	 * own, which takes its snapshot after the wait. The words live on {@code team_proposal}, another table
	 * than the row that was locked, and a statement that waited does not re-read another table: folded
	 * into one statement by a join, the words would be the ones it saw BEFORE it waited.
	 *
	 * <p><b>What is compared is what the card is served as</b> (the same expressions as
	 * {@link VerificationApi}: the town typed or the codebook's, the description or, for a proposal sent
	 * before 23.11.2026, the note in {@code body}), so the screen can send back what it drew and nothing
	 * else. Compared as written, stripped, with an absent description or link read as empty.
	 *
	 * <p><b>Nothing here when the card is not waiting any more</b>: somebody decided it while this
	 * request stood behind the lock, and the claim then answers what it always did,
	 * {@link #SOMEBODY_ANSWERED_IT_ALREADY}. A moderator who lost a race is never told the change was
	 * changed.
	 */
	private Optional<ResponseEntity<?>> whyTheChangeIsNotTheOneHeSaw(Item item, Answered typed) {
		/* Words beside a card that is not a team were refused above ({@link #whyTheTeamIsNotNamedRight}), so a
		   request that names them and gets here is about a team. */
		if (typed.seenTeam() == null) {
			return Optional.empty();
		}

		Optional<Long> held = db.sql("select id from verification where id = ? and state = ? for update")
				.params(item.id(), DecidingOnASubmission.WAITING)
				.query(Long.class)
				.optional();

		if (held.isEmpty()) {
			return Optional.empty();
		}

		List<String> now = db.sql("select p.name, coalesce(town.name, p.city, ''),"
						+ " coalesce(town_country.code, typed_country.code, ''),"
						+ " case when p.bio <> '' then p.bio else v.body end, p.link"
						+ " from verification v join team_proposal p on p.id = v.team_proposal_id"
						+ " left join place town on town.id = p.place_id"
						+ " left join country town_country on town_country.id = town.country_id"
						+ " left join country typed_country on typed_country.id = p.country_id"
						+ " where v.id = ?")
				.param(item.id())
				.query((row, number) -> List.of(row.getString(1).strip(), row.getString(2).strip(),
						row.getString(3).strip(), row.getString(4).strip(), row.getString(5).strip()))
				.single();

		TeamAsCorrected saw = typed.seenTeam();
		List<String> seen = List.of(saw.name().strip(), saw.city().strip(), saw.country().strip(),
				TeamWriteApi.orEmpty(saw.bio()), TeamWriteApi.orEmpty(saw.link()));

		return now.equals(seen) ? Optional.empty()
				: Optional.of(no(HttpStatus.CONFLICT, THE_CHANGE_OF_THE_TEAM_WAS_CHANGED));
	}

	/**
	 * A TEXT, WHICH IS A ROW OF THE PROFILES QUEUE THAT HOLDS NO PICTURE: the same distinction {@link
	 * #publishTheProfile} and {@code VerificationApi} (kind {@code bio}) make, read off the row the
	 * request already has.
	 */
	private static boolean isAText(Item item) {
		return PROFILES.equals(item.queue()) && item.photoId() == null;
	}

	/**
	 * WHETHER THE REQUEST NAMES THE WORDS WHERE THERE ARE SOME AND NONE WHERE THERE ARE NOT, asked of
	 * the request and the row alone and writing nothing: {@link #whyThePictureIsNotNamedRight} for a
	 * text.
	 *
	 * <p>A row that holds a text and a request that names no words is a form not filled in
	 * ({@link #THE_FORM_IS_NOT_COMPLETE}), and a request that names words beside a row that holds
	 * none is a field that rides with the wrong decision
	 * ({@link #A_SEEN_TEXT_GOES_WITH_A_DECISION_ABOUT_ONE}). Both are 400. <b>The same for the
	 * approval and the refusal</b>, as the picture's is: a reason typed about one text would reach the
	 * member as the verdict on another otherwise.
	 */
	private static Optional<ResponseEntity<?>> whyTheTextIsNotNamedRight(Item item, Answered typed) {

		if (isAText(item)) {
			return typed.seenText() == null
					? Optional.of(no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE))
					: Optional.empty();
		}

		return typed.seenText() == null ? Optional.empty()
				: Optional.of(no(HttpStatus.BAD_REQUEST, A_SEEN_TEXT_GOES_WITH_A_DECISION_ABOUT_ONE));
	}

	/**
	 * WHETHER THE ROW STILL HOLDS THE WORDS THE MODERATOR READ, asked of the row WHILE HOLDING IT.
	 * Writes nothing, and the first thing a decision about a text does to the database.
	 *
	 * <p><b>The row is taken first and looked at after</b> ({@code select ... for update}, then the
	 * comparison in Java), the shape {@link #whyThePictureIsNotTheOneHeSaw} has and for the same
	 * reason: a comparison in Java of words read before any lock is a check-then-act, which passes
	 * every sequential case and fails only under concurrency. <b>One statement and not two</b>, unlike
	 * the picture's, because the words are a column of the locked row itself: a statement that waited
	 * for the lock re-reads the locked row (READ COMMITTED), so the {@code body} it returns is the
	 * one the member's correction has just committed. The picture's circle lives in another table,
	 * which a statement that waited does NOT re-read, and that is why that check needs two.
	 *
	 * <p><b>Nothing here when the row is not waiting any more</b>: somebody decided it while this
	 * request stood behind the lock, and the claim then answers what it always did,
	 * {@link #SOMEBODY_ANSWERED_IT_ALREADY}. A moderator who lost a race is never told the text was
	 * changed.
	 */
	private Optional<ResponseEntity<?>> whyTheTextIsNotTheOneHeRead(Item item, Answered typed) {

		if (typed.seenText() == null) {
			return Optional.empty();
		}

		Optional<String> held = db.sql("select body from verification where id = ? and state = ?"
						+ " for update")
				.params(item.id(), DecidingOnASubmission.WAITING)
				.query(String.class)
				.optional();

		if (held.isEmpty()) {
			return Optional.empty();
		}

		return held.get().equals(typed.seenText()) ? Optional.empty()
				: Optional.of(no(HttpStatus.CONFLICT, THE_TEXT_WAS_CHANGED));
	}

	/**
	 * THE PROPOSAL BECOMES A TEAM, AND THE MEMBER WHO SENT IT IS IN IT.
	 *
	 * <p>Owner, 03.08.2026 (PDL P13): „ako ga prihvate, clanu odmah treba da stigne
	 * obavestenje u portal inboks da je njihov tim prihvacen i od tog trenutka imaju Admin
	 * prava za svoj tim", and the entry of 05.09.2026 (PDL), which is not his sentence: it was
	 * written after a review of PR 186 found that approval wrote only the team and the
	 * founder could go on to found another, and it says that approval writes the founder into
	 * the team.
	 *
	 * <p><b>The address is made HERE and nowhere earlier</b>, which is why
	 * {@code team_proposal} has no {@code slug}: „a proposal standing in the queue is not a
	 * team, it has no address". {@link EventAddress#written} is the rule the whole portal
	 * runs on, so the address this makes is the one the team's page will answer at.
	 *
	 * <p><b>Nothing of the proposal's picture survives</b>: a proposal of a new team carries no
	 * logo (owner, 22.09.2026, kept on 25.11.2026), so {@code logo_id} is not copied. A team's logo
	 * is its own item on the teams tab ({@link #publishTheLogo}).
	 */
	private Proposal proposalBehind(Item item) {
		return db.sql("select competitor_id, name, bio, link, place_id, city,"
						+ " country_id, team_id from team_proposal where id = ?")
				.param(item.teamProposalId())
				.query((row, one) -> new Proposal(row.getLong(1), row.getString(2), row.getString(3),
						row.getString(4), row.getObject(5, Long.class), row.getString(6),
						row.getObject(7, Long.class), row.getObject(8, Long.class)))
				.single();
	}

	/**
	 * THE PROPOSAL WITH THE MODERATOR'S CORRECTION LAID OVER IT, or nothing where the correction is
	 * not a team the portal could carry.
	 *
	 * <p>The questions the administration's own form is asked ({@link TeamAdministrationWriteApi}):
	 * a name, a town and its country filled in, a name that makes an address, a country the codebook
	 * knows, a link shaped as one and a description no longer than
	 * {@link TeamWriteApi#THE_LONGEST_DESCRIPTION}. All are answered with ONE sentence, the route's
	 * own „Forma nije popunjena.", because the card asks every one of them before it sends and a
	 * request that fails one went round the card. <b>My reasoning, not a decision.</b>
	 */
	private Optional<Proposal> corrected(Proposal sent, TeamAsCorrected team) {
		if (TeamWriteApi.isNothing(team.name()) || TeamWriteApi.isNothing(team.city())
				|| TeamWriteApi.isNothing(team.country())
				|| EventAddress.written(team.name()).isEmpty()
				|| TeamWriteApi.orEmpty(team.bio()).length() > TeamWriteApi.THE_LONGEST_DESCRIPTION
				|| !WhatAnEventCarries.linkIsShaped(TeamWriteApi.orEmpty(team.link()))) {
			return Optional.empty();
		}

		return db.sql("select id from country where code = ?").param(team.country().strip())
				.query(Long.class).optional()
				.map(country -> new Proposal(sent.competitorId(), team.name().strip(),
						TeamWriteApi.orEmpty(team.bio()), TeamWriteApi.orEmpty(team.link()), null,
						team.city().strip(), country, sent.teamId()));
	}

	/**
	 * THE SUBMISSION BECOMES A COMMENT, under the event it was written about (ADL A64 A1
	 * and A3).
	 *
	 * <p>THE EVENT, THE THREE MARKS AND THE TEXT ARE A STRAIGHT COPY, exactly what
	 * {@code comment_submission} already holds, because A1 built that table in the shape
	 * {@code event_comment} takes rather than in a shape this method would have to
	 * translate. {@code published_at} is the one column not copied - it is the instant
	 * this statement runs.
	 *
	 * <p><b>{@code who} is NOT a straight copy (ADL A64 A5, 22.09.2026).</b> V7 says
	 * {@code event_comment.who} is „the name as it was when the comment went out", and
	 * *went out* means published rather than sent in - a review of PR 354 found the two
	 * reading apart, because the moderator's own card already draws the CURRENT name
	 * ({@link VerificationApi#waitingIn}) while this statement copied the one captured at
	 * submission. So this reads {@code competitor.first_name || ' ' || competitor.last_name}
	 * FRESH, at the moment it runs, off the same {@code competitor_id} the submission
	 * carries. {@code comment_submission} carries no name of its own to fall back to (ADL
	 * A64 A6, 22.09.2026): {@code competitor_id} is {@code not null} there and its foreign
	 * key is {@code on delete cascade}, so a submission still waiting for a decision can
	 * never point at a member who is gone - the row would have gone with him.
	 *
	 * <p><b>Nothing is deleted here, and that is on purpose and not an omission.</b> PDL
	 * says a REFUSED comment „se ne odbija nego brise" (3267, 4255); an APPROVED one is
	 * published, which is the opposite outcome, and the row in {@code comment_submission}
	 * is left standing exactly as {@code result_submission} and {@code team_proposal} are
	 * left standing after their own decisions. Deleting it would in any case cascade the
	 * {@code verification} row away with it ({@code verification_comment_submission_fk}),
	 * which ADL A36 O11 forbids for a decided row regardless of which way it was decided.
	 *
	 * <p><b>What IS deleted is the member's earlier PUBLISHED rating of the same event</b> (owner,
	 * 19.10.2026, chose with the recommendation: one rating per member per event, a new one replaces
	 * the old; a rating with words waits for a moderator and the old one stands until he approves
	 * it). Keyed by this submission's member AND its event, and by nothing else: another member's
	 * rating of the event stays, and so does this member's rating of another event. Not decided and
	 * so not done: a waiting submission of the same member is not touched.
	 */
	private void publishTheComment(Item item) {
		/* THE MEMBER'S ROW IS HELD ALREADY, from before the card (`theMemberIsHeldBeforeHisCard`), and a rating of his
		   holds it `for update` (`CommentWriteApi.write`): an approval and a rating of the same member at one
		   instant meet there and not in two published rows. */
		db.sql("delete from event_comment where (competitor_id, event_id) ="
						+ " (select cs.competitor_id, cs.event_id from comment_submission cs"
						+ " where cs.id = ?)")
				.param(item.commentSubmissionId())
				.update();

		db.sql("insert into event_comment (event_id, competitor_id, who, published_at,"
						+ " rating_organisation, rating_value, rating_ambience, body)"
						+ " select cs.event_id, cs.competitor_id,"
						+ " c.first_name || ' ' || c.last_name, now(),"
						+ " cs.rating_organisation, cs.rating_value, cs.rating_ambience, cs.body"
						+ " from comment_submission cs"
						+ " left join competitor c on c.id = cs.competitor_id"
						+ " where cs.id = ?")
				.param(item.commentSubmissionId())
				.update();
	}

	/**
	 * WHAT THE MEMBER SENT IN, AND THE NAME OF THE RACE HE SENT IT FOR.
	 *
	 * <p><b>The race is joined OUTER and the name may be absent, and that is a described race
	 * rather than a missing row.</b> {@code result_submission_race_is_from_the_calendar_or
	 * _described} (V10) makes {@code race_id} and {@code race_name} exclusive, so a row that
	 * names no race in the calendar carries its own name instead and has no {@code race} to
	 * join to. An inner join would simply not return such a row and {@code single()} would
	 * throw, which would turn a refusal the moderator is entitled to make into a server
	 * fault.
	 *
	 * <p><b>What is NOT done here is to fall back to {@code race_name} when the join finds
	 * nothing.</b> That would be a name arriving from two places, and this portal has paid
	 * for that shape before. A described race is never counted under the name the member
	 * typed: it is counted on the race the answer names, new or chosen, and that race's name is
	 * the one {@link #howTheRunIsCounted} carries ({@link CountedOn#raceName}). The name read
	 * here is used only where the join found its row.
	 *
	 * <p><b>And the town the member gave, which only a described race carries</b> (V10's
	 * {@code result_submission_described_race_names_its_town}): it is the town of the event an
	 * approval makes, PDL P9, 30.08.2026, in the record's wording: „Događaj u kalendaru nosi
	 * grad i državu, a forma ih nije tražila, pa bi događaj napravljen pri verifikaciji ostao
	 * bez mesta." Read as the keys the row holds, the codebook's or the typed one with its
	 * country, and written into the event the same way, so nothing is resolved twice.
	 *
	 * <p>{@code race_date} is taken off the SUBMISSION and not off the race, because V10's
	 * composite key {@code (race_id, race_date)} with {@code on update cascade} is what makes
	 * the two the same fact: the database refuses a day that is not that race's and rewrites
	 * the submission the moment a race moves.
	 *
	 * <p><b>The race's own figures are read as well, as it stands NOW.</b> The figures a race
	 * fixes were copied into the submission on the day it was sent, and a race corrected since
	 * is the race the run is counted on ({@link WhatARaceCarries#figuresOf} says why); the copy
	 * is what the RUNNER sent, and the race is what the race says today. Nothing for a race the
	 * calendar does not hold, and on that road nothing here is read.
	 */
	private Optional<Submission> submissionBehind(Item item) {
		return db.sql("select rs.id, rs.race_id, rs.race_date, ra.name, rs.distance_km,"
						+ " rs.ascent_m, rs.descent_m, rs.seconds, rs.amends_result_id, ra.kind,"
						+ " ra.distance_km, ra.ascent_m, ra.descent_m, ra.limit_seconds,"
						/* THE TOWN: the run's own, or, on a run sent on an event the member chose, that
						   event's, which since V67 is the only home a town has on such a run
						   (`result_submission_a_chosen_event_brings_its_town`, so the two never both
						   answer). An event the approval makes stands in it where the moderator names
						   no place of his own (`NewRace.city`): the member said he ran there. That
						   fallback is the coordinator's reading (PDL „[IZVEDENO 19.10.2026, moje, PR
						   581]”). */
						+ " coalesce(rs.place_id, chosen.place_id), coalesce(rs.city, chosen.city),"
						+ " coalesce(rs.country_id, chosen.country_id),"
						/* THE KIND THE RUN WAS SENT UNDER (V101): the member's on a run he described,
						   and the event's of its race on a run from the calendar, which is the one
						   kind such a run can be (PDL, 15.11.2026, „Vrsta je onakva kakvu je član
						   izabrao"). */
						+ " coalesce(rs.event_kind, own.kind)"
						+ " from result_submission rs"
						+ " left join race ra on ra.id = rs.race_id"
						+ " left join btl_event own on own.id = ra.event_id"
						+ " left join btl_event chosen on chosen.id = rs.event_id"
						+ " where rs.id = ?")
				.param(item.resultSubmissionId())
				.query((row, one) -> new Submission(row.getLong(1), row.getObject(2, Long.class),
						row.getDate(3).toLocalDate(), row.getString(4),
						new Figures(row.getBigDecimal(5), row.getInt(6), row.getInt(7),
								row.getInt(8)),
						row.getObject(9, Long.class),
						row.getString(10) == null ? null
								: new WhatARaceCarries.ARace(row.getString(10), row.getBigDecimal(11),
										row.getInt(12), row.getInt(13), row.getInt(14)),
						row.getObject(15, Long.class), row.getString(16),
						row.getObject(17, Long.class), row.getString(18)))
				.optional();
	}

	/**
	 * THE RACE AN APPROVED RUN IS COUNTED ON AND THE FIGURES IT IS COUNTED AT, OR WHY IT CANNOT BE
	 * COUNTED, ASKED WITHOUT WRITING ANYTHING.
	 *
	 * <p>Every refusal here is a state the schema permits and this route cannot carry out, and all
	 * are settled before the queue row is claimed for the reason {@link #whyTheTeamCannotBeMade}
	 * gives from its own side: asked afterwards they would need the transaction rolled back, and a
	 * rollback inside a test-managed transaction poisons the outer one instead.
	 *
	 * <p><b>THE RACE, ONE OF THREE WAYS.</b> A run sent from the calendar is counted on its own
	 * race, and an answer that names another one is refused rather than dropped. A run on a race
	 * the calendar does not hold is counted on the race the ANSWER names: one of the calendar,
	 * which a moderator chooses for the second member who ran a race the first member's approval
	 * put into the calendar (PDL P9, owner, 30.08.2026: „kad odem da verifikujem drugom članu mogu
	 * da zamenim njegov naziv događaja i izbor trke autocompletom sad već postojeće trke"), or a
	 * new one this approval makes, on the day the member gave. Neither named is the refusal
	 * {@link #THE_RACE_IS_NOT_IN_THE_CALENDAR} says why it is.
	 *
	 * <p><b>A race that has not been run yet is refused whichever way it was named.</b> PDL P9,
	 * owner, 11.08.2026: „Ne sme, ne može biti rezultata u budućnosti." {@code ResultWriteApi}
	 * refuses such a run when it is sent, but a race may be moved after that - the administration
	 * moves it through {@code EventWriteApi} and {@code RaceWriteApi}, and V10's
	 * {@code on update cascade} carries the waiting run's day along - and a race the moderator
	 * chooses may be one still to come. Asking it here as well is my reading of that decision,
	 * carried to the moment the run would become a result, and not a sentence of the owner's about
	 * approvals. The day of the race itself counts as run, exactly as it does on the member's side.
	 * On a race this approval makes the day is the one the member's own route judged when he sent
	 * it, so the question is asked of it too rather than skipped for one of three roads.
	 *
	 * <p><b>THE FIGURES, ONE WAY FOR EVERY RACE THAT STANDS IN THE CALENDAR, AND THE ONES THE
	 * RACE IS MADE OF FOR ONE THAT DOES NOT YET.</b> A race of the calendar, chosen or the run's
	 * own, is asked through {@link WhatARaceCarries#figuresOf} as it stands now, and the runner's
	 * figures are the moderator's where he set any. A race this approval makes is made OF the run
	 * ({@link #theRaceThisApprovalMakes} puts on it exactly the figures its kind fixes), so the run
	 * is counted at the four figures as sent or as amended - which is what {@code figuresOf} would
	 * answer about that race once it existed. Judged either way by the same three checks the
	 * member's own report is judged by, because these numbers go into the same columns; a figure
	 * the race leaves to the runner and the amendment leaves out fails them as a form not filled in.
	 *
	 * @param sent  what the row names, or empty where it names nothing
	 * @param typed the answer, whose race and figures this reads
	 * @return the refusal, or what the run is counted on and at
	 */
	private Counting howTheRunIsCounted(Submission sent, Answered typed) {
		if (sent == null) {
			return Counting.notCounted(no(HttpStatus.CONFLICT, THE_ITEM_CARRIES_NO_RUN));
		}

		CountedOn on;

		if (sent.raceId() != null) {
			if (typed.newRace() != null || typed.raceId() != null) {
				return Counting.notCounted(no(HttpStatus.BAD_REQUEST,
						A_RACE_IS_NAMED_ONLY_FOR_A_RUN_NOT_IN_THE_CALENDAR));
			}

			on = new CountedOn(sent.raceId(), sent.raceName(), sent.raceDate(), sent.race(), null);
		} else if (typed.raceId() != null) {
			Optional<CountedOn> chosen = theRaceChosen(typed.raceId());

			if (chosen.isEmpty()) {
				return Counting.notCounted(no(HttpStatus.BAD_REQUEST, THE_RACE_IS_NOT_KNOWN));
			}

			/* AND OF THE KIND THE MEMBER SENT THE RUN UNDER (THE_KIND_IS_THE_MEMBERS). */
			if (!TheDayOfAnEvent.theEventOfTheRace(db, typed.raceId()).orElseThrow().kind()
					.equals(sent.eventKind())) {
				return Counting.notCounted(no(HttpStatus.CONFLICT, THE_KIND_IS_THE_MEMBERS));
			}

			on = chosen.get();
		} else if (typed.newRace() != null) {
			NewRace asked = typed.newRace();

			/* THE KIND IS ASKED FOR ITSELF BEFORE THE LIST IS ASKED ABOUT IT, because
			   `WhatARaceCarries.KINDS` is a `Set.of(...)` and an immutable set THROWS on
			   `contains(null)` rather than answering false - `ResultWriteApi.described` measured it
			   as a 500 where the form was owed a sentence. */
			if (asked.eventId() != null && (!isNothing(asked.eventName()) || !isNothing(asked.city())
					|| !isNothing(asked.country()))) {
				return Counting.notCounted(no(HttpStatus.BAD_REQUEST, THE_EVENT_IS_NAMED_TWICE));
			}

			if ((asked.eventId() == null && isNothing(asked.eventName())) || isNothing(asked.raceName())
					|| asked.raceKind() == null || !WhatARaceCarries.KINDS.contains(asked.raceKind())) {
				return Counting.notCounted(no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE));
			}

			/* THE EVENT THE RACE GOES ON, IF THERE IS ONE ALREADY: the one chosen, or the one the
			   name has in the year of the run (`NewRace` carries the owner's words). Asked here,
			   before the row is claimed, so a refusal needs nothing undone; the same questions are
			   asked again after the claim (`aRaceOnTheEvent`), where only a change made in between
			   can answer differently. */
			Optional<TheDayOfAnEvent.Standing> there = asked.eventId() != null
					? TheDayOfAnEvent.theEvent(db, asked.eventId())
					: TheDayOfAnEvent.theEventAt(db, EventAddress.of(asked.eventName().strip(),
							sent.raceDate()));

			if (asked.eventId() != null && there.isEmpty()) {
				return Counting.notCounted(no(HttpStatus.BAD_REQUEST, THE_EVENT_IS_NOT_KNOWN));
			}

			String noRace = there.map(event -> whyNoRaceGoesOn(event, sent.raceDate())).orElse(null);

			if (noRace != null) {
				return Counting.notCounted(no(HttpStatus.CONFLICT, noRace));
			}

			/* WHETHER AN EVENT THAT IS THERE IS OF THE KIND THE MEMBER SENT THE RUN UNDER is asked once, of the
			   event as it is HELD (aRaceOnTheEvent), and not here as well: asked here it changed nothing anybody
			   could see, since the refusal there is the same 409 and the same sentence and takes the claim back
			   (measured: taking a question here away left every case green). A new event is made of that
			   kind (theRaceThisApprovalMakes). */

			/* THE PLACE THE MODERATOR NAMED, judged before the row is claimed. A town typed is a town
			   of the length and the characters a typed town may hold, beside a country there is
			   (`ResultWriteApi`'s own rules for a typed town); anything else is a form not filled in. */
			Optional<Long> namedCountry = Optional.empty();

			if (!isNothing(asked.city()) || !isNothing(asked.country())) {
				String town = isNothing(asked.city()) ? "" : asked.city().strip();

				namedCountry = isNothing(asked.country()) ? Optional.empty()
						: db.sql("select id from country where code = ?").param(asked.country())
								.query(Long.class).optional();

				if (town.isEmpty() || town.length() > ResultWriteApi.A_TYPED_TOWN_HOLDS_AT_MOST
						|| town.codePoints().anyMatch(ResultWriteApi::nobodySees)
						|| namedCountry.isEmpty()) {
					return Counting.notCounted(no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE));
				}
			}

			/* A NEW EVENT NEEDS A TOWN: the one the moderator named, or else the run's or its chosen
			   event's, and a run whose chosen event is gone names none (`THE_RUN_NAMES_NO_TOWN` says
			   when). Asked here, before the row is claimed, so the refusal needs nothing undone and
			   never reaches the insert as a server fault. */
			if (there.isEmpty() && namedCountry.isEmpty() && sent.placeId() == null
					&& sent.city() == null) {
				return Counting.notCounted(no(HttpStatus.CONFLICT, THE_RUN_NAMES_NO_TOWN));
			}

			Town where = namedCountry.isPresent()
					? new Town(null, asked.city().strip(), namedCountry.get())
					: new Town(sent.placeId(), sent.city(), sent.countryId());

			on = new CountedOn(null, asked.raceName().strip(), sent.raceDate(), null,
					new Made(there.map(TheDayOfAnEvent.Standing::id).orElse(null),
							there.isPresent() ? null : asked.eventName().strip(), asked.raceKind(),
							where));
		} else {
			return Counting.notCounted(no(HttpStatus.CONFLICT, THE_RACE_IS_NOT_IN_THE_CALENDAR));
		}

		if (on.day().isAfter(today())) {
			return Counting.notCounted(no(HttpStatus.CONFLICT, THE_RACE_HAS_NOT_BEEN_RUN_YET));
		}

		Figures given = typed.amended() == null ? sent.figures() : typed.amended().figures();
		/* THE CLIMB AND THE FALL MAY BE LEFT OUT AT AN UNSCORED RACE, and are nought then
		   (PointsOfARun#withTheClimbOptional). Asked of the kind the run was sent under, which is the kind
		   of the race it goes on: every way above that names another kind has been refused. */
		Figures counted = PointsOfARun.withTheClimbOptional(sent.scored(),
				on.made() == null ? WhatARaceCarries.figuresOf(on.race(), given) : given);

		if (ResultWriteApi.notADistance(counted.distanceKm())
				|| ResultWriteApi.notAClimb(counted.ascentM())
				|| ResultWriteApi.notAClimb(counted.descentM())
				|| ResultWriteApi.notATime(counted.seconds())) {
			return Counting.notCounted(no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE));
		}

		return new Counting(null, on, counted);
	}

	/**
	 * A RACE OF THE CALENDAR AS IT STANDS NOW, BY ITS KEY AND BY NOTHING ELSE.
	 *
	 * <p><b>By the key and never by the name</b>, which is what makes it the race the moderator
	 * chose: two races carry one name as a matter of course, since a race starts out with its
	 * event's (PDL, owner, 23.08.2026: „ja mogu da u okviru Beogradskog maratona imam dve trke, od
	 * 42.2 i 21.1, i obe će dobiti default naziv Beogradski maraton."), and a race found by its
	 * name would be whichever the database met first.
	 */
	private Optional<CountedOn> theRaceChosen(long id) {
		return db.sql("select id, name, date, kind, distance_km, ascent_m, descent_m, limit_seconds"
						+ " from race where id = ?")
				.param(id)
				.query((row, one) -> new CountedOn(row.getLong(1), row.getString(2),
						row.getDate(3).toLocalDate(),
						new WhatARaceCarries.ARace(row.getString(4), row.getBigDecimal(5), row.getInt(6),
								row.getInt(7), row.getInt(8)),
						null))
				.optional();
	}

	/** Absent, blank and a run of spaces are one state, {@code TeamWriteApi#isNothing}'s own
	 *  reasoning: a guard written against one shape of „not there" lets the others through to a
	 *  column whose {@code check} refuses them as a server fault instead of an answer. */
	private static boolean isNothing(String value) {
		return value == null || value.isBlank();
	}

	/** Today in the league's own zone and never the machine's, {@code ResultWriteApi}'s own
	 *  reading of the same question: a server kept in UTC would call a race run this morning
	 *  in Belgrade a race still to come for the first hour of the day. */
	private LocalDate today() {
		return LocalDate.now(clock.withZone(SeasonClock.ZONE));
	}

	/**
	 * THE SUBMISSION BECOMES A RESULT, AND FROM THIS MOMENT IT COUNTS.
	 *
	 * <p>PDL P9: „Rezultat ulazi u rang liste tek posle odobrenja. Ne prikazuje se pre
	 * verifikacije, pa ne postoji ni oznaka „nepotvrđen" u tabelama." This statement is that
	 * sentence: nothing anywhere reads a submission for a standing, and the row this writes is
	 * the only thing that does.
	 *
	 * <p><b>THE POINTS ARE COMPUTED HERE AND NEVER COPIED, and there is nowhere to copy them
	 * from.</b> {@code result_submission} has no points column at all - V10 gave it the four
	 * figures the formula is fed and nothing else - which is the schema saying the same thing
	 * ADL A12a says in words: „Bodovi i mere trke se preračunavaju na serveru."
	 * {@link BtlScoreCalculator} is the one home for the formula and its golden set is
	 * untouchable, so this hands it the four numbers and stores what it answers.
	 *
	 * <p><b>A CORRECTION UPDATES THE OLD ROW AND DOES NOT REPLACE IT, and that is forced
	 * rather than chosen.</b> {@code result_submission_amends_fk} is {@code on delete
	 * cascade} (V32), so deleting the result being corrected would take THIS VERY SUBMISSION
	 * away with it inside this transaction, and the {@code verification} row after it through
	 * {@code verification_result_submission_fk} - the row this method was reached by. Writing
	 * over it keeps the one fact that follows from the outcome the owner chose on 28.08.2026
	 * (the journal's wording of what follows, not his sentence): the approval replaces the
	 * result, so the old one leaves and the new one enters in the same moment, with no moment in
	 * between in which the member has no result.
	 *
	 * <p><b>The race is not written again on a correction, and the owner is why.</b> On
	 * 27.08.2026 he answered the questions about correcting one's own result (the journal words
	 * the answer, it does not quote him): everything is changed except the race, and whoever
	 * got the race wrong deletes the result and enters a new one. V32's
	 * own check says the same from the schema's side. So the statement names the four figures
	 * and the points and nothing else.
	 *
	 * <p><b>Nothing is said here about the OLD figures, because there are none to say.</b> The
	 * owner corrected himself on 04.09.2026: „Nakon odobrene ispravke, nigde ne stoji stara
	 * vrednost, niti se prikazuje", which struck out both the sentence of 01.09.2026 that the
	 * old value is kept and the history table it would have needed.
	 *
	 * <p>{@code item.competitorId()} is read without a check and cannot be null on this road:
	 * V9 allows the column to be empty for a payment about somebody who is not a member yet,
	 * but the only thing that ever writes a {@code results} row is
	 * {@link ResultWriteApi#queue}, which writes the member it is acting for. If that ever
	 * stopped being true, {@code result.competitor_id not null} refuses the insert loudly
	 * rather than writing a result belonging to nobody.
	 *
	 * <p><b>WHAT IS COUNTED IS {@code counted}, NOT WHAT WAS SENT, and the two part company in
	 * two ways.</b> A figure the race fixes is the race's as it stands now, and a figure the
	 * runner gives is the moderator's where he set one at approval. The second is the owner's
	 * decision of 30.08.2026, in the journal's wording: verification changes what the member
	 * reported, and that is explained once, in the rulebook, „a ne beleška uz svaku izmenjenu
	 * prijavu i ne čuvanje poslate vrednosti pored upisane". So nothing beside the result says
	 * what was sent, and <b>the decided submission is written over with what was counted</b>:
	 * left as it was, the database would keep the value sent beside the value written, which is
	 * the outcome that decision was not. The member keeps what he sent where the record of it
	 * belongs, in the line in his inbox written when he sent it, and for a correction in the
	 * letter that carried the old figures and the new ones as well. That last step is my reading
	 * of the decision, not a sentence of the owner's. A run sent in fresh has had no letter of its
	 * own since 09.10.2026, which is a decision and not a reading ({@link ResultWriteApi} carries
	 * it).
	 *
	 * <p><b>AND THE RACE IT IS COUNTED ON IS THE ONE {@link #howTheRunIsCounted} SETTLED, which
	 * for a run on a race the calendar does not hold is made here, first.</b> The decided
	 * submission is written over with that race too, by the same reading and in the same
	 * statement as its figures: the name, the kind and the town the member typed are what a run
	 * carries „samo pre verifikacije; posle nje svaki rezultat ima svoju trku" (PDL P9,
	 * 30.08.2026, in the record's wording of the owner's answer), and V10 does not let one row
	 * hold a race of the calendar and a described one at once - so the four described columns are
	 * emptied in the statement that names the race. It follows the write-back of R1 and stands or
	 * falls with it: whether the submission keeps what was sent is still before the owner, asked
	 * after the review of PR 495, and if it is to be kept, both go together.
	 *
	 * @param counting the race and the four figures as they are counted, worked out and checked
	 *                 by {@link #write} before the row was claimed
	 * @return the run as it is approved, which the member is told about by post once this has
	 *         committed. The run and not the letter: the letter is written in HIS language, and
	 *         that is read off his account in the statement that reads where it goes
	 *         ({@link #post}), never off the moderator deciding
	 */
	private Run countTheResult(Item item, Submission sent, Counting counting,
			List<TheEditionsOfAName.Edition> stood) {
		CountedOn on = counting.on();
		Figures counted = counting.counted();

		/* THE RACE IT GOES ON, MADE FIRST WHERE THE CALENDAR DOES NOT HOLD IT YET. After the claim
		   and never before it, which is ADL O14, the owner's choice of 21.09.2026 among the
		   outcomes offered, in the record's wording: „u transakciji su rezultat, rang liste, trka i
		   događaj ako nastaju; van nje su dodela dukata, obaveštenje i sve što ide spolja." So a
		   moderator who lost the race to decide this row makes nothing, and the event, the race,
		   the result and the submission pointing at them are one commit or none (PDL P9,
		   30.08.2026, the cost the owner accepted in the record's wording: „prevezivanje mora da
		   bude atomsko sa upisom trke, inače nastane trka bez rezultata ili rezultat koji pokazuje
		   na trku koje nema"). */
		long race;

		if (on.made() == null) {
			race = on.raceId();
		} else {
			/* A RACE THE EVENT ALREADY HAS UNDER THE NAME TYPED IS THE RACE THE RUN IS COUNTED ON, and
			   then it is counted at that race as it stands (see {@link #aRaceOnTheEvent}): the figures
			   and the name below are the found race's, not the typed ones. */
			Placed placed = theRaceThisApprovalMakes(sent, on, counted, stood);

			race = placed.race();
			on = placed.on();
			counted = placed.counted();
		}

		/* HIS COMPETITOR ROW IS TAKEN BEFORE THE FIRST QUESTION ABOUT HIS RESULTS, AS HARD AS THE LEAGUE'S SAVE TAKES IT
		   ({@link ResultsByTheLeagueApi}), so whichever of the two is second waits here, before it has written anything
		   of his, and then meets the other's result: this one answers 409, and the save names the row; and of two that
		   only together pass the threshold of the category, the second sees the first. The share the insert takes by
		   itself (`result_competitor_fk`) lets the save through. A run on a race of the calendar has held him since
		   before the card; a run he DESCRIBED takes him here, after the event and never before it
		   (`theMemberIsHeldBeforeHisCard`). */
		db.sql("select 1 from competitor where id = ? for no key update")
				.param(item.competitorId()).query(Integer.class).optional();

		/* WAS THE BEGINNERS' CATEGORY STILL OPEN TO HIM, ASKED BEFORE THE ROW EXISTS.
		 *
		 * THE SEASON IS THE ONE AFTER THE RUN'S, NEVER THE RUN'S OWN, and that distinction is
		 * the whole of the owner's decision of 26.09.2026, in the journal's wording and not in a
		 * sentence of his: if the approval takes the member's total for the current season to
		 * twelve or more, the beginners' category is closed for the NEXT season at once. A season's
		 * category was decided off the seasons before it, and a season
		 * is never before itself - `BestOfficialSeason` carries the day the portal got exactly
		 * this wrong, when a season's own growing total closed it on him from the inside.
		 *
		 * Asked twice around the write rather than computed from the points, because the rule
		 * is „the best SINGLE official season" and not „this result's points": a member three
		 * points short whose best season is another one entirely is not moved by this run at
		 * all. Both readings go through the one home that owns the question. */
		int theSeasonAfterTheRun = on.day().getYear() + 1;
		boolean wasOpen = beginnersCategoryIsOpenFor(item.competitorId(), theSeasonAfterTheRun);

		/* AND NOTHING AT AN UNSCORED RACE (PointsOfARun, PDL 14.11.2026), asked of the race the run is
		   counted on, which is the one made just above where the calendar did not hold it. */
		BigDecimal points = PointsOfARun.at(db, race, on.kind(), counted);

		/* AND NOT A RUN ANYBODY RAN, which is refused here and not before the claim: only here are the
		   figures the ones the run is counted at on the race it goes on, a race found under the name
		   typed included, and a throw takes the claim back with everything else (TheRunIsImpossible). */
		if (PointsOfARun.beyondAnyRun(points)) {
			throw new TheRunIsImpossible();
		}

		/* THE MOMENT OF THIS APPROVAL, which the result keeps with the word „approval” (V97): a ducat this
		   result carries him over to is told because of it, now or at night (PDL, 12.11.2026). */
		Timestamp approvedAt = Timestamp.from(clock.instant());

		/* THE RUN AS IT IS APPROVED, BUILT ONCE. The letter about this approval and the line in his
		   inbox about what it did to his category are two messages about one run, and they cannot
		   name two different runs if both are written from this one value. It names the race the run
		   is COUNTED on, which for a race the calendar did not hold is the one the moderator named
		   and not the words the member typed. */
		Run run = new Run(on.raceName(), on.day(), counted.distanceKm(), counted.ascentM(),
				counted.descentM(), counted.seconds(),
				PointsOfARun.toTell(PointsOfARun.scored(db, race), points));

		if (sent.amendsResultId() == null) {
			/* ONE RESULT OF HIS ON ONE RACE, said by the database (V65) and answered here
			   ({@link #HE_HAS_A_RESULT_ON_THIS_RACE} says whose decision that is). `do nothing`
			   and not a fault: a row he already has, or one another request is writing at this
			   moment, leaves nothing written, and the exception takes the claim back. */
			int written = db.sql("insert into result (competitor_id, race_id, race_date, distance_km,"
							+ " ascent_m, descent_m, seconds, points, brought_at, brought_by)"
							+ " values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
							+ " on conflict (competitor_id, race_id) do nothing")
					.params(item.competitorId(), race, on.day(),
							counted.distanceKm(), counted.ascentM(), counted.descentM(),
							counted.seconds(), points, approvedAt, AwardingDucats.Brought.APPROVAL.word())
					.update();

			if (written == 0) {
				throw new HeHasAResultOnThisRace();
			}
		} else {
			/* AN APPROVED CORRECTION IS AN APPROVAL, and the result carries its moment from now on: a ducat
			   the corrected figures carry him over to is a ducat of a result approved now (PDL, 12.11.2026),
			   whatever the row said before, history included. */
			db.sql("update result set distance_km = ?, ascent_m = ?, descent_m = ?, seconds = ?,"
							+ " points = ?, brought_at = ?, brought_by = ? where id = ?")
					.params(counted.distanceKm(), counted.ascentM(), counted.descentM(),
							counted.seconds(), points, approvedAt, AwardingDucats.Brought.APPROVAL.word(),
							sent.amendsResultId())
					.update();
		}

		/* AND THE DECIDED SUBMISSION SAYS WHAT WAS COUNTED, AND ON WHICH RACE (see the note on this
		   method). After the claim and never before it, so a moderator who lost the race to decide
		   this row writes nothing here either. On a run from the calendar the race and its day are
		   the ones the row already names and the four described columns are already empty, so the
		   one statement serves every road rather than a second one written for one of them. The
		   event the member named goes with the description (V66: only a described run names one),
		   since the race the run is now counted on has its own. */
		db.sql("update result_submission set race_id = ?, race_date = ?, race_name = null,"
						+ " race_kind = null, place_id = null, city = null, country_id = null,"
						+ " event_id = null, event_name = null, event_kind = null,"
						+ " distance_km = ?, ascent_m = ?, descent_m = ?, seconds = ? where id = ?")
				.params(race, on.day(), counted.distanceKm(), counted.ascentM(), counted.descentM(),
						counted.seconds(), sent.id())
				.update();

		if (wasOpen && !beginnersCategoryIsOpenFor(item.competitorId(), theSeasonAfterTheRun)) {
			tellHimHisCategoryMoved(item.competitorId(), theSeasonAfterTheRun, run);
		}

		return run;
	}

	/**
	 * THE RACE A RUN ON A RACE THE CALENDAR DOES NOT HOLD IS COUNTED ON, WRITTEN INTO THE CALENDAR BY
	 * THE APPROVAL ITSELF: ON THE EVENT THAT IS THERE, OR ON ONE THIS APPROVAL MAKES.
	 *
	 * <p>PDL P9, in the record's wording: „Član sme da unese trku koje nema u kalendaru. Tada
	 * administrator kreira događaj i trku uz rezultat, i sve troje nastaje istovremeno." And ADL,
	 * owner, 11.09.2026, in the record's wording: „Odobrena prijava rezultata sa trke koje nema u
	 * kalendaru pravi javnu trku". So this is an ordinary event of the calendar and nothing marks
	 * it as having grown out of a run; whoever may moderate the results tab writes it, the way an
	 * approved team proposal makes a team ({@link #makeTheTeam}) for whoever may moderate that one.
	 *
	 * <p><b>AN EVENT THAT IS THERE TAKES THE RACE, AND ONE IS MADE ONLY WHERE THERE IS NONE.</b> The
	 * owner, 19.10.2026 ({@link NewRace} carries his words): a race goes on the event the moderator
	 * chose, or on the event the name he typed already has in the year of the run, and a new event is
	 * made only for a name that has none. {@link #howTheRunIsCounted} found which before the row was
	 * claimed ({@link Made#eventId}); what this meets is only what changed in between. An address
	 * another writer took after that question is met by the unique index ({@code on conflict do
	 * nothing}), and the event that took it is the one the name now has, so the race goes on it -
	 * which is the same answer the question would have given a moment later. Until 19.10.2026 such an
	 * address refused the approval instead (the owner's answer of 10.10.2026, which that day
	 * overturned).
	 *
	 * <p><b>THE EVENT IT MAKES.</b> The moderator's name for it, the day the member ran, the town the
	 * member gave, the kind the member sent the run under, a scored or an unscored race (V101; PDL,
	 * 15.11.2026: „Vrsta je onakva kakvu je član izabrao"; until that day the kind {@code race} was
	 * written here as a literal), not featured, and an empty description and link - the event's
	 * link is the organiser's page (V7), and the address the member sent is proof of his run, not
	 * that. Its day is its one race's, which is V29's rule as well, asked on commit. It is tied to the
	 * other editions of its race where their name and town are the same ({@link TheEditionsOfAName};
	 * PDL, 26.12.2026).
	 *
	 * <p><b>THE RACE.</b> The moderator's name for it, given by hand ({@code renamed}, V7: „says the
	 * name was given by hand"), the day the member ran, and the kind the moderator decided. <b>What it
	 * carries is exactly what its kind fixes, out of the four figures the run is counted at</b>,
	 * and nought for the rest, which is V7's pair of biconditionals said from the writing side: a
	 * race of a length fixes the distance, the climb and the fall, a race to a limit fixes the time
	 * and its limit is the time on the run (PDL P9, owner, 30.08.2026, in the record's wording: „Na
	 * vremenskoj trci van kalendara polja za vreme znače ograničenje trke, ne vreme koje je član
	 * istrčao."), and a free race fixes nothing. The climb and the fall of a race to a limit or a
	 * free one are nought rather than the first runner's: a race cannot know them in advance (PDL
	 * P9, 29.08.2026, in the record's wording: „Uspon i spust se unose zato što na krugu zavise od
	 * broja krugova, pa ih trka ne može znati unapred."), and nought is what a race the
	 * administration enters without them carries ({@code RaceWriteApi}). That last reading is mine.
	 *
	 * @param counted the four figures the run is counted at, already judged, which the race is
	 *                made of
	 * @return the race the run goes on, and what it is counted at there
	 */
	private Placed theRaceThisApprovalMakes(Submission sent, CountedOn on, Figures counted,
			List<TheEditionsOfAName.Edition> stood) {
		Long there = on.made().eventId();

		if (there == null) {
			String address = EventAddress.of(on.made().eventName(), on.day());
			TypedTown.Columns town = TypedTown.written(db, on.made().town().placeId(), on.made().town().city(),
					on.made().town().countryId());
			Optional<Long> made = db.sql("insert into btl_event (slug, name, date, place_id, city,"
							+ " country_id, kind, featured, description, link)"
							+ " values (?, ?, ?, ?, ?, ?, ?, false, '', '')"
							+ " on conflict (slug) do nothing returning id")
					.params(address, on.made().eventName(), on.day(), town.placeKey(), town.city(), town.countryId(),
							sent.eventKind())
					.query(Long.class)
					.optional();

			if (made.isPresent()) {
				TheEditionsOfAName.tie(db, made.get());

				return new Placed(theRace(made.get(), on, counted), on, counted);
			}

			there = db.sql("select id from btl_event where slug = ?")
					.param(address).query(Long.class).single();
		}

		return aRaceOnTheEvent(there, on, counted, sent.eventKind(), stood);
	}

	/**
	 * A RACE ON AN EVENT THAT IS THERE ALREADY, which is {@code RaceWriteApi.add} said from the
	 * approval's side and asked of the same class ({@link TheDayOfAnEvent}): the event must be a
	 * race, it begins on the earliest day of its races once this one is among them, and its address
	 * moves with the year of that day unless another event answers there.
	 *
	 * <p>PDL P9, owner, 19.10.2026: „ako pomerim datum trke unutar dogadjaja na ranije, menja se i
	 * njemu datum. Ne moze poceti trka pre dogadjaja na kojem je". So a run on a day before the
	 * event's moves the event back to it, and the event never begins after its first race.
	 *
	 * <p>Asked again here, after the claim and with the event held until this commits
	 * ({@link TheDayOfAnEvent#theEventHeldForThisWrite} says why), because the event may have
	 * changed since {@link #howTheRunIsCounted} asked (one that was there when the answer came is held from
	 * before that, {@link #theEventOfADescribedRunIsHeld}; one made since is not): what answers differently now is thrown out
	 * of the transaction ({@link TheCalendarMovedMeanwhile}) and takes the claim back with it.
	 *
	 * <p><b>The race the event already has under the name typed is asked FIRST of the event once it is
	 * held</b>, and is the answer when there is one (PDL, owner, 23.10.2026, see the note on the class):
	 * the run goes on it, counted at the race's own figures ({@link WhatARaceCarries#figuresOf}),
	 * and nothing is asked of the event's day or address, because no race is put on it. It is asked
	 * after the hold and not before, so an approval that waited for another approval of the same words
	 * meets the race that one made.
	 */
	private Placed aRaceOnTheEvent(long id, CountedOn on, Figures counted, String kind,
			List<TheEditionsOfAName.Edition> stood) {
		/* IT IS THERE. An event chosen by its key is held since before the card ({@link #theEventOfADescribedRunIsHeld}),
		   and one found or made by its name is reached under the turn of the links, which the deletion of an event
		   takes as well ({@link TheEditionsOfAName#oneWriterOfTheLinksAtATime}). */
		TheDayOfAnEvent.Standing event = TheDayOfAnEvent.theEventHeldForThisWrite(db, id).orElseThrow();

		/* OF THE KIND THE MEMBER SENT THE RUN UNDER, asked again of the event as it is held: an event
		   another writer made at this address in between, or one whose kind the administration changed,
		   answers here (THE_KIND_IS_THE_MEMBERS). An event that holds no races at all is told so below
		   (THE_EVENT_HOLDS_NO_RACES), which is the truer of the two sentences about it. */
		if (WhatAnEventCarries.holdsRaces(event.kind()) && !event.kind().equals(kind)) {
			throw new TheCalendarMovedMeanwhile(THE_KIND_IS_THE_MEMBERS);
		}

		/* A RACE THE EVENT ALREADY HAS UNDER THE NAME TYPED IS THE RACE, and the run goes on it
		   (PDL, owner, 23.10.2026, „„Bez duple trke” važi i kod ODOBRAVANJA prijavljenog rezultata:
		   kad je ime trke otkucano, a trka istog imena, istog dana i iste mere postoji u izdanju,
		   rezultat ide na nju (isti ključ kao PR 637)”). Asked of the event as it stands once it is
		   HELD, so an approval that waited for another approval meets the race that one made. The
		   key is {@link TheRaceAnEventAlreadyHas}. The measure
		   asked is the one THIS approval would write, the four figures it counts at: the length of a
		   race of a length, the time of a race to a limit (which is the limit it would be made with,
		   {@link #theRace}). A race found is counted at as a race chosen by its key is
		   ({@link WhatARaceCarries#figuresOf}: the climb and the fall are the race's, not the
		   run's, PDL 03.08.2026), and nothing below is asked of it: no race is put on the event. */
		Optional<Long> there = TheRaceAnEventAlreadyHas.keyOf(db, event.id(), on.raceName(), on.day(),
				on.made().kind(), counted.distanceKm(), counted.seconds());

		if (there.isPresent()) {
			CountedOn found = theRaceChosen(there.get()).orElseThrow();

			return new Placed(found.raceId(), found,
					WhatARaceCarries.figuresOf(found.race(), counted));
		}

		String noRace = whyNoRaceGoesOn(event, on.day());

		if (noRace != null) {
			throw new TheCalendarMovedMeanwhile(noRace);
		}

		LocalDate beginning = TheDayOfAnEvent.theDayItWillBeginOn(db, event, null, on.day());
		long race = theRace(event.id(), on, counted);

		if (!beginning.equals(event.date())) {
			stood.add(TheEditionsOfAName.asItStands(db, event.id()));
		}

		TheDayOfAnEvent.theEventNowBeginsOn(db, event, beginning,
				TheDayOfAnEvent.addressFor(event, beginning));

		return new Placed(race, on, counted);
	}

	/**
	 * WHY NO RACE CAN GO ON THIS EVENT ON THAT DAY, or nothing where one can: the three refusals
	 * {@code RaceWriteApi.add} answers the administration with for the same write, in this route's
	 * own sentences ({@link #THE_EVENT_HOLDS_NO_RACES},
	 * {@link #AN_EVENT_STILL_AHEAD_WOULD_MOVE_INTO_THE_YEAR_JUST_ENDED},
	 * {@link #THE_EVENT_WOULD_MOVE_ONTO_ANOTHER}), asked in that order.
	 * One home for the question, asked before the claim and again after it.
	 */
	private String whyNoRaceGoesOn(TheDayOfAnEvent.Standing event, LocalDate day) {
		if (!WhatAnEventCarries.holdsRaces(event.kind())) {
			return THE_EVENT_HOLDS_NO_RACES;
		}

		LocalDate beginning = TheDayOfAnEvent.theDayItWillBeginOn(db, event, null, day);

		if (TheDayOfAnEvent.pullsAnEventStillAheadIntoTheYearJustEnded(event, beginning,
				clock.instant().atZone(SeasonClock.ZONE))) {
			return AN_EVENT_STILL_AHEAD_WOULD_MOVE_INTO_THE_YEAR_JUST_ENDED;
		}

		return EventWriteApi.addressIsTakenBySomebodyElse(db,
				TheDayOfAnEvent.addressFor(event, beginning), event.id())
				? THE_EVENT_WOULD_MOVE_ONTO_ANOTHER : null;
	}

	/** The race itself, on the event that takes it (see {@link #theRaceThisApprovalMakes}). */
	private long theRace(long event, CountedOn on, Figures counted) {
		boolean course = WhatARaceCarries.fixesTheCourse(on.made().kind());
		boolean time = WhatARaceCarries.fixesTheTime(on.made().kind());

		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds,"
						+ " distance_km, ascent_m, descent_m) values (?, ?, true, ?, ?, ?, ?, ?, ?)"
						+ " returning id")
				.params(event, on.raceName(), on.day(), on.made().kind(),
						time ? counted.seconds() : 0,
						course ? counted.distanceKm() : BigDecimal.ZERO,
						course ? counted.ascentM() : 0,
						course ? counted.descentM() : 0)
				.query(Long.class)
				.single();
	}

	/**
	 * WHETHER THE BEGINNERS' CATEGORY IS STILL OPEN TO HIM FOR A GIVEN SEASON, asked of the
	 * two places that already own the halves of that question and answered here by neither.
	 *
	 * <p>{@link BestOfficialSeason} is the half the database answers and
	 * {@link Category#firstSeasonAllowed} is the half that owns the threshold. Twelve is not
	 * written here and must never be: it is one number in one place, and the same number is
	 * what a participation medal is worth.
	 */
	private boolean beginnersCategoryIsOpenFor(long member, int season) {
		return Category.firstSeasonAllowed(bestOfficialSeason.pointsFor(member, season));
	}

	/**
	 * AND HE IS TOLD WHEN AN APPROVAL TAKES IT AWAY FROM HIM.
	 *
	 * <p>PDL, the entry titled Ponisten izbor kategorije se javlja clanu, sa razlogom
	 * (27.09.2026): the owner chose the first of three outcomes offered, with my recommendation
	 * beside it, and the outcome is that the member is told when a verification undoes his choice
	 * of the beginners' category. The two he refused were silence and an explanation on the
	 * membership page, which he would have no reason to open.
	 *
	 * <p><b>WHAT THE MESSAGE CARRIES IS HOW THAT ENTRY WRITES THE OUTCOME DOWN, AND IT IS NOT A
	 * SENTENCE HE SAID.</b> The entry says the message carries the reason: which result was
	 * approved, how many points it is worth, and that the beginners' category is closed for the
	 * next season. That wording is not in quotation marks there, and its first form, in the entry
	 * of 26.09.2026, named the result and its points only and is marked there as my reasoning
	 * awaiting his confirmation or objection. So the three parts are read as what the chosen
	 * outcome meant, and each is held by its own case in {@code VerificationWriteApiTest}. <b>A
	 * result is named the way the letter about the same approval names it</b> - its race, which is
	 * the race's own name and never the event's, and the day it was run - because both are
	 * written from the one {@link Run}, so the two messages cannot name two runs.
	 *
	 * <p><b>Why a message is owed at all, in his own words:</b> what the portal keeps is the
	 * WISH and not the category („racunaj da clan bira ono sto ZELI", 26.09.2026), so his tick
	 * stays where it was while the category under it changes. Without a line in his inbox that
	 * reads as the portal losing his choice.
	 *
	 * <p><b>It is sent whether or not he ticked the box for that season, and that is
	 * deliberate.</b> The wish is kept per season since V81 ({@code category_wish}), and asking
	 * it here would be a change of behaviour nobody decided. What this message reports is true
	 * either way - a right he had is gone - and the portal telling somebody about a category he
	 * was not asking for is a smaller fault than staying silent towards somebody who was.
	 */
	private void tellHimHisCategoryMoved(long member, int season, Run counted) {
		boolean woman = TheSexOfAMember.of(db, member) == Gender.WOMAN;

		tell(member, "Početnička kategorija ti je zatvorena",
				"Početnička kategorija ti je zatvorena za sezonu " + season
						+ ", jer si rezultatom sa trke " + counted.raceName() + " od "
						+ WhatAResultChangeSays.asADay(counted.day()) + (woman ? " prešla" : " prešao") + " prag od "
						+ Category.FIRST_SEASON_POINTS + " bodova.");
	}

	/**
	 * WHAT LEAVES THE BUILDING, AND ONLY AFTER THE TRANSACTION HAS COMMITTED.
	 *
	 * <p>Nothing to post is the ordinary case and not an absence: only an approved result is
	 * posted. A refusal reaches the member's inbox with the moderator's reason instead (PDL
	 * P22, „razlog stize u sanduce onome ko je stavku poslao"), and an approved profile or
	 * team is not posted at all - nothing decided that it should, and this class leaves out
	 * rather than serves „za svaki slucaj".
	 */
	private void postAfterwards(Carried carried) {
		if (carried.approved() == null) {
			return;
		}

		post(carried.member(), carried.approved());
	}

	/**
	 * A LETTER, OR NOTHING WHERE THERE IS NO ADDRESS TO SEND IT TO.
	 *
	 * <p><b>A member with no account is an ordinary state rather than a fault.</b>
	 * {@code account.competitor_id} is unique but optional in the other direction too: an
	 * account may be deleted while the member it belonged to stays (V23's {@code on delete
	 * restrict} guards the member, not the account), and the imported history of the league is
	 * members who never had one - „NIKO SE NE DOVODI U PORTAL DOK SE SAM NE PRIJAVI" (owner,
	 * 27.09.2026). So this asks {@code optional()} and writes nothing when there is nobody to
	 * write to, the same shape {@link #tell} has for the inbox.
	 *
	 * <p><b>The league is blind-copied, and since 09.10.2026 that rests on a reading of a
	 * decision rather than on a precedent.</b> Until then the reason written here was that every
	 * other message about a member's result already did it ({@link ResultWriteApi}), and that
	 * route now carries out two decisions which make it untrue: what a member does to his own
	 * result is not copied (PDL P9, 25.09.2026, „Skrivena kopija ligi NE ide kad član sam menja ili
	 * briše svoj rezultat"), and a run sent in is not posted at all (PDL P9, 09.10.2026, „Pri
	 * slanju rezultata član dobija samo red u sandučetu"). What still stands is the rule those two
	 * narrow, „Skrivena kopija svakog takvog obaveštenja ide na administrativnu adresu lige",
	 * whose one written exception is the member acting on his own result - and an approval is
	 * the moderator's act, not his. That is my reading and not a decision naming this message,
	 * since whether „takvog" reaches a letter carrying no old value at all is a question put to
	 * the owner on 09.10.2026. The case that turns round if he decides otherwise is
	 * {@code VerificationWriteApiTest.theLetterAboutAnApprovedRunIsCopiedToTheLeagueInBlind}.
	 *
	 * <p><b>A relay that will not take it is logged and nothing else</b>, exactly as
	 * {@link ResultWriteApi} decided: the result is written and the answer is already the
	 * moderator's, so failing his request over the post office would undo a decision that was
	 * correctly made.
	 */
	private void post(long member, Run approved) {
		/* WHERE IT GOES AND THE LANGUAGE IT IS WRITTEN IN, ONE ROW AND ONE STATEMENT: his account,
		   by the member the row is about. The moderator who decided is on another account and in
		   another language as often as not, and nothing of his is read here (owner, PDL P18,
		   03.10.2026: the member chooses the language of his own mail). */
		Optional<Reader> to = db.sql("select email, mail_language from account where competitor_id = ?")
				.param(member)
				.query((row, one) -> new Reader(row.getString(1),
						MailLanguage.ofTheColumn(row.getString(2))))
				.optional();

		if (to.isEmpty()) {
			return;
		}

		/* A RUN OF A SEASON THAT HAS FROZEN gets the owner's own sentence (PDL P9, 18.10.2026,
		   „Rezultat u ZAMRZNUTOJ sezoni dobija posebnu rečenicu, i kad ga liga unese i kad ga
		   moderator odobri posle zamrzavanja"): the result is written either way and a table that has
		   frozen does not move, so „ulazi u ... sezonsku tabelu" would be untrue. THE SEASON ASKED
		   ABOUT IS THE RUN'S AND NOT THE CLOCK'S: the year the clock stands in freezes on the
		   1 January AFTER it, so it is never frozen at the clock's own moment, and asked of it the
		   sentence could never be said. */
		boolean frozen = SeasonClock.isAFrozenSeasonOfTheLeague(approved.day().getYear(),
				clock.instant().atZone(SeasonClock.ZONE));
		Said said = frozen
				? WhatAResultChangeSays.approvedInAFrozenSeason(approved, to.get().language())
				: WhatAResultChangeSays.approved(approved, to.get().language());

		try {
			postman.send(said, to.get().address(), theLeague);
		} catch (MailException theRelayDidNotTakeIt) {
			LOG.warn("the message about the approved result of member {} did not go out; the"
					+ " result is written and the decision stands either way ({})", member,
					WhatFailed.kindOf(theRelayDidNotTakeIt));
		}
	}

	/*
	 * WHAT A SCHEDULE PROPOSAL ASKED FOR, AND HOW THE EVENT MOVED, stood here from V30
	 * until PDL P10a, 22.09.2026 - `scheduleMoveBehind`, `moveTheEvent` and the
	 * `ScheduleMove` record that carried one read of "what day is this, right now"
	 * between the P10b guard in `write` and the write itself. The owner's decision the
	 * same day (PDL P10a), which the journal words as five queues and not six. What the two
	 * methods did -
	 * move an event and its races together, by the same number of days - is still done,
	 * from the one place P10a leaves it: `EventWriteApi.change`, the shape both copies
	 * answered to rather than to each other, on the administrator's own screen.
	 */

	/**
	 * THE TWO THINGS THAT REFUSE AN APPROVAL, ASKED WITHOUT WRITING ANYTHING.
	 *
	 * <p>Both are the decider's to enforce and {@link TeamWriteApi} says so from its own
	 * side, naming where each is written and measured on the portal's: „Naziv ne sme biti
	 * zauzet nekim vec odobrenim timom" (PDL P13), and a member may not found a second team
	 * while he is in one.
	 *
	 * <p><b>Separate from {@link #makeTheTeam} because of WHEN each has to run.</b> A refusal
	 * must be settled before the queue row is claimed, or the claim would have to be rolled
	 * back; and the writing half must run after it, or an answer nobody won would leave a
	 * team behind. Split, neither needs a rollback at all.
	 *
	 * @return the refusal, or nothing where there is none
	 */
	private Optional<ResponseEntity<?>> whyTheTeamCannotBeMade(Proposal proposal, int season) {
		/* A CHANGE TO A TEAM THAT EXISTS (V11: `team_id` filled in) makes no team and puts nobody in
		   one, so of the three questions below only the name is asked of it, and against every team
		   but the one it changes: a team is never refused the address it already has. The team
		   cannot have gone, because `team_proposal_team_fk` cascades and the queue row goes with the
		   proposal. */
		if (proposal.teamId() != null) {
			return Boolean.TRUE.equals(db.sql("select exists(select 1 from team where slug = ? and id <> ?)")
					.params(EventAddress.written(proposal.name()), proposal.teamId())
					.query(Boolean.class).single())
					? Optional.of(no(HttpStatus.CONFLICT, THE_NAME_IS_TAKEN))
					: Optional.empty();
		}

		/* THE THREE THINGS THAT STOP A TEAM, asked of the one home both doors share
		   (`FoundingATeam.obstacle`). A founder whose season was cancelled between the proposal and
		   the decision is stopped, and the item stays in the queue and waits for him (PDL 30.10.2026,
		   „U prelaznom roku svaki ulaz u tim traži plaćenu narednu sezonu", and the owner's wording of
		   31.10.2026 on `theFounderHasNotPaidReads`). */
		return founding.obstacle(proposal.competitorId(), proposal.name(), season)
				.map(obstacle -> switch (obstacle) {
					case THE_NAME_IS_TAKEN -> no(HttpStatus.CONFLICT, THE_NAME_IS_TAKEN);
					case HE_IS_ALREADY_IN_A_TEAM -> no(HttpStatus.CONFLICT, HE_IS_ALREADY_IN_A_TEAM);
					case HE_HAS_NOT_PAID -> no(HttpStatus.CONFLICT,
							theFounderHasNotPaidReads(season));
				});
	}

	/** And the writing half, which runs only once this answer has claimed the row. */
	private void makeTheTeam(Proposal proposal, int season) {
		/* A CHANGE WRITES INTO THE TEAM IT IS ABOUT, and only a proposal makes one. Owner, PDL P13
		   (04.09.2026): „Izmeni tim ulazi u podatke tima koji se menjaju i ponovo prolaze
		   verifikaciju, dok na strani timova ostaju postojeći podaci dok se novi ne verifikuju". The
		   address goes with the name, because the team's page answers at what its name makes. Who is
		   in it, its seat, its mark and its first season are not what a change asks about. */
		TypedTown.Columns town = TypedTown.written(db, proposal.placeId(), proposal.city(), proposal.countryId());

		if (proposal.teamId() != null) {
			db.sql("update team set slug = ?, name = ?, bio = ?, link = ?, place_id = ?, city = ?,"
							+ " country_id = ? where id = ?")
					.params(EventAddress.written(proposal.name()), proposal.name(), proposal.bio(),
							proposal.link(), town.placeKey(), town.city(), town.countryId(),
							proposal.teamId())
					.update();

			/* The words the screen wrote this same message with while the change lived in the
			   browser's session (`verification.teamChangeAccepted` and its body, `i18n/sr.json`). */
			tell(proposal.competitorId(), "Izmena tima \"" + proposal.name() + "\" je prihvaćena",
					"Podaci tima \"" + proposal.name() + "\" su izmenjeni.");

			return;
		}

		/* THE TEAM, ITS FOUNDER IN IT AND IN ITS SEAT, AND EVERY OTHER TEAM THAT HAD ASKED HIM TOLD
		   (PDL 06.09.2026: „javlja se bez obzira kojim putem je član ušao"), by the one home both
		   doors share, inside the transaction the claim runs in. */
		founding.found(new FoundingATeam.Founded(proposal.competitorId(), proposal.name(),
				proposal.bio(), proposal.link(), town.placeKey(), town.city(), town.countryId()), season, clock.instant().atZone(SeasonClock.ZONE));

		tell(proposal.competitorId(), "Tim je prihvaćen",
				"Tvoj tim \"" + proposal.name() + "\" je prihvaćen i od sada ga vodiš.");
	}

	/**
	 * THE ITEM, AND ONLY IF THIS MODERATOR MAY MODERATE THE TAB IT STANDS IN.
	 *
	 * <p>One method for both halves, because they answer the same way and must go on
	 * answering the same way: an item that is not there and an item he may not see are one
	 * refusal, and told apart the key would be an oracle for what is in the queue. <b>A key
	 * that is not a number is the third way to be one of them</b>: it arrives as {@link AKey#NONE},
	 * the key no row has, and finds no row.
	 *
	 * <p><b>The hold is read in the SAME statement</b>, so „who holds it" and „what state it
	 * is in" are one reading of one moment. Read separately, a hold taken between the two
	 * queries would be a decision made against a row somebody had just opened.
	 */
	private Optional<Item> itemHeMayModerate(AKey key, WhoIsAsking.Member asking) {
		Optional<Item> item = db.sql("select v.id, v.queue, v.right_code, v.state, v.competitor_id,"
						+ " v.photo_id, v.team_proposal_id, v.comment_submission_id,"
						+ " v.result_submission_id, v.body, l.held_by, l.held_until, v.team_id, v.raised_at"
						+ " from verification v"
						+ " left join verification_lock l on l.verification_id = v.id"
						+ " where v.id = ?")
				.param(key.value())
				.query((row, one) -> new Item(row.getLong(1), row.getString(2), row.getString(3),
						row.getString(4), row.getObject(5, Long.class), row.getObject(6, Long.class),
						row.getObject(7, Long.class), row.getObject(8, Long.class),
						row.getObject(9, Long.class), row.getString(10),
						row.getObject(11, Long.class) == null ? null
								: new HoldingAnItem.Hold(row.getLong(11),
										row.getTimestamp(12).toInstant()),
						row.getObject(13, Long.class), row.getTimestamp(14).toInstant()))
				.optional();

		/* MAY HE, ASKED OF THE ONE PLACE THAT ANSWERS IT (ADL A8, „Odgovara jedno mesto"),
		   and asked about the code THE ROW carries rather than about any code this file
		   knows. The superadmin holds every right with no tick anywhere (V5's `rights_mode =
		   'all'`), so a condition over the ticks would refuse him his own portal. */
		return item.filter(one -> mayHe.may(asking, one.rightCode()));
	}

	/**
	 * A LINE IN HIS INBOX, OR NOTHING WHERE THERE IS NOBODY TO PUT IT IN.
	 *
	 * <p><b>Never to the whole league.</b> {@code message.to_id} left empty means everybody
	 * (V13: „EMPTY MEANS EVERYBODY"), so a row about nobody would post a moderator's refusal
	 * and its reason to every member of the portal. That is the shape this portal has
	 * measured before, and the guard against it is that nothing is written at all when there
	 * is no addressee.
	 *
	 * @param member whose inbox, or {@code null} where the item is about nobody in the
	 *               record (V9) or the account names no member (V23)
	 */
	private void tell(Long member, String subject, String body) {
		if (member == null) {
			return;
		}

		db.sql("insert into message (to_id, from_id, from_name, subject, body)"
						+ " values (?, null, ?, ?, ?)")
				.params(member, THE_PORTAL, subject, body)
				.update();
	}

	/**
	 * THE SAME LINE WITH THE PARTICIPLE OF WHO READS IT (owner, 21.11.2026: „po polu primaoca"): the
	 * inbox of {@code member}, in his words when he is a man and in hers when she is a woman. Nothing
	 * for a member that is not there, as {@link #tell(Long, String, String)}.
	 */
	private void tellBySex(Long member, String subject, String forHim, String forHer) {
		if (member == null) {
			return;
		}

		tell(member, subject, TheSexOfAMember.of(db, member) == Gender.WOMAN ? forHer : forHim);
	}

	/** The road an address that is not there already takes (ADL A8; {@link RightsAtTheDoor}). */
	private static ResponseEntity<?> away(HttpServletResponse response) throws IOException {
		response.sendError(HttpStatus.NOT_FOUND.value());
		return null;
	}

	private static ResponseEntity<?> no(HttpStatus status, String reason) {
		return ResponseEntity.status(status).body(new Refused(reason));
	}

	/** One queue row with whatever holds it, as one reading of one moment. */
	private record Item(long id, String queue, String rightCode, String state, Long competitorId,
			Long photoId, Long teamProposalId, Long commentSubmissionId, Long resultSubmissionId,
			String body, HoldingAnItem.Hold hold, Long teamId, Instant raisedAt) {
	}

	/** What a member asked for, in the shape an approval copies across. */
	private record Proposal(long competitorId, String name, String bio, String link,
			Long placeId, String city, Long countryId, Long teamId) {
	}

	/**
	 * A RUN WAITING TO BE JUDGED, AND WHAT IT IS A CORRECTION OF.
	 *
	 * @param id            the submission's own key, which an approval writes what it counted
	 *                      back into
	 * @param raceId        the calendar's race, or empty where the member described one
	 *                      instead; such a run is counted on the race the answer names
	 * @param raceDate      the day it was run: the calendar race's own, or the one the member
	 *                      gave where he described the race
	 * @param raceName      the race's own name, and empty exactly where the member described
	 *                      the race - that run is counted under the name of the race the answer
	 *                      names, never under this one
	 * @param figures       the four figures as they were SENT
	 * @param amendsResultId the result this replaces, or empty where it is a first report.
	 *                       V32 chose a nullable pointer over a flag beside one, „there or
	 *                       not, rather than a flag and a pointer that have to agree"
	 * @param race          what the race answers for as it stands now, and empty where the
	 *                      calendar does not hold it
	 * @param placeId       the town the member gave for a race he described, as the codebook's
	 *                      key, and empty where he typed it or the race is the calendar's. On a run
	 *                      sent on an event he chose, the three are that event's town (V67)
	 * @param city          the town he typed instead, with {@code countryId} beside it
	 * @param countryId     the typed town's country, as its key
	 * @param eventKind     the kind the run was sent under (V101): the member's on a described run, its
	 *                      race's event's on a run from the calendar
	 */
	private record Submission(long id, Long raceId, LocalDate raceDate, String raceName,
			Figures figures, Long amendsResultId, WhatARaceCarries.ARace race, Long placeId,
			String city, Long countryId, String eventKind) {

		/** Whether the run was sent as a run of a scored race (see {@code eventKind}). */
		boolean scored() {
			return !WhatAnEventCarries.AN_UNSCORED_RACE.equals(eventKind);
		}
	}

	/**
	 * THE RACE AN APPROVED RUN IS COUNTED ON, as it will stand once the approval is written.
	 *
	 * @param raceId   the race's key, and empty for the one this approval makes, whose key exists
	 *                 only once it is written
	 * @param raceName its name, which the letter and the line about the category name the run by
	 * @param day      the day it is run on, which is the result's day and, for a race this
	 *                 approval makes, its event's day as well
	 * @param race     what it fixes as it stands now, and empty for the race this approval makes,
	 *                 which is made of the run (see {@link #theRaceThisApprovalMakes})
	 * @param made     what this approval writes into the calendar, and empty where the race is
	 *                 there already
	 */
	private record CountedOn(Long raceId, String raceName, LocalDate day,
			WhatARaceCarries.ARace race, Made made) {

		/** The kind of race the run is counted on: the calendar's where the race is there, and the
		 *  moderator's where this approval makes it, which decides the formula it is counted by. */
		String kind() {
			return made == null ? race.kind() : made.kind();
		}
	}

	/**
	 * What an approval writes into the calendar besides the race's name.
	 *
	 * @param eventId   the event that is there already and takes the race, or empty where one is made
	 * @param eventName the name of the event this approval makes, and empty where {@code eventId} is
	 *                  not
	 * @param kind      the kind of race the moderator decided
	 * @param town      where an event this approval makes stands ({@link NewRace#city} says which)
	 */
	private record Made(Long eventId, String eventName, String kind, Town town) {
	}

	/**
	 * The race a run is counted on once the approval has settled which, with the race as the run is
	 * counted on it. The typed or made race ({@code on}, {@code counted} as they came in) where the
	 * approval made it, and the found race, named as the calendar names it and at its own figures,
	 * where the event already had one (see {@link #aRaceOnTheEvent}).
	 */
	private record Placed(long race, CountedOn on, Figures counted) {
	}

	/** A town as an event keeps it: a row of the codebook, or a name typed with its country (V7). */
	private record Town(Long placeId, String city, Long countryId) {
	}

	/**
	 * THE CALENDAR CHANGED BETWEEN THE QUESTION AND THE WRITE, so the race cannot go on the event as
	 * it was asked: the event went, or it turned out not to be a race, or its day would now move it
	 * onto another event's address ({@link #aRaceOnTheEvent}).
	 *
	 * <p><b>An exception and not an answer carried back</b>, because by then the row is claimed:
	 * an answer carried back would leave the claim committed and the run decided with nothing
	 * counted. Thrown out of the transaction it rolls the claim back with everything else, and
	 * {@link #decide} answers it with the sentence the same refusal gets before the claim, as 409:
	 * what changed is the calendar and not the form. No stack: it is a refusal, not a fault.
	 */
	private static final class TheCalendarMovedMeanwhile extends RuntimeException {

		private static final long serialVersionUID = 1L;

		TheCalendarMovedMeanwhile(String why) {
			super(why, null, false, false);
		}
	}

	/**
	 * A RESULT OF HIS ON THE RACE THIS RUN WOULD BE COUNTED ON, met by V65's constraint when the
	 * result is written ({@link #countTheResult}).
	 *
	 * <p>An exception and not an answer carried back, for {@link TheCalendarMovedMeanwhile}'s
	 * reason: the row is claimed by then, and only a throw rolls the claim back with everything else
	 * the answer wrote. {@link #decide} answers it with {@link #HE_HAS_A_RESULT_ON_THIS_RACE}. No stack:
	 * it is a refusal, not a fault.
	 */
	private static final class HeHasAResultOnThisRace extends RuntimeException {

		private static final long serialVersionUID = 1L;

		HeHasAResultOnThisRace() {
			super(HE_HAS_A_RESULT_ON_THIS_RACE, null, false, false);
		}
	}

	/**
	 * A RUN WORTH MORE THAN ANY RUN CAN BE, met when the points of the approval are worked out
	 * ({@link #countTheResult}). An exception and not an answer carried back, for
	 * {@link TheCalendarMovedMeanwhile}'s reason: the row is claimed by then. {@link #decide} answers it
	 * with {@link #THE_RUN_IS_IMPOSSIBLE}. No stack: it is a refusal, not a fault.
	 */
	private static final class TheRunIsImpossible extends RuntimeException {

		private static final long serialVersionUID = 1L;

		TheRunIsImpossible() {
			super(THE_RUN_IS_IMPOSSIBLE, null, false, false);
		}
	}

	/**
	 * WHAT AN APPROVED RUN IS COUNTED ON AND AT, OR WHY IT IS NOT COUNTED AT ALL.
	 *
	 * @param refused why not, and empty where it is counted
	 * @param on      the race, and empty where it is refused
	 * @param counted the four figures, judged, and empty where it is refused
	 */
	private record Counting(ResponseEntity<?> refused, CountedOn on, Figures counted) {

		static Counting notCounted(ResponseEntity<?> why) {
			return new Counting(why, null, null);
		}
	}

	/**
	 * WHAT THE ANSWER IS, AND WHAT STILL HAS TO GO OUT ONCE IT HAS COMMITTED.
	 *
	 * <p>It exists because ADL A36 puts the boundary between those two things: „Rezultat i
	 * rang liste su UNUTAR transakcije; dukati i posta idu POSLE nje." Carried back rather
	 * than posted where it is decided, so nothing holds a pool connection open across a relay
	 * that may hang, and so a letter is never sent about a transaction that then rolled back.
	 *
	 * @param approved the run to post, or empty where there is nothing to post - which is every
	 *               answer but an approved result
	 * @param member whose address and language, read only when there is something to send
	 */
	private record Carried(ResponseEntity<?> answer, Long member, Run approved) {
	}

	/** Where a letter goes and the language it is written in, off one row of {@code account}. */
	private record Reader(String address, MailLanguage language) {
	}
}
