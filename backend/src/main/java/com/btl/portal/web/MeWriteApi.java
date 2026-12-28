package com.btl.portal.web;

import com.btl.portal.domain.pricing.Currency;
import com.btl.portal.domain.registration.WhatAFieldMeans;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.function.Predicate;

/**
 * A MEMBER CHANGING WHAT THE PORTAL SAYS ABOUT HIM, WHICH IS ONE REQUEST TAKING TWO
 * DIFFERENT ROADS.
 *
 * <p>Owner, PDL P22, 15.08.2026: „Clan menja tekst o sebi u Podesavanjima, kao i sliku",
 * and his answer on 18.09.2026 when asked what a written {@code /api/me} would carry:
 * „upis bio i slike ide SA VERIFIKACIJOM". Beside it, PDL P23, 06.09.2026: „Skrivanje
 * profila se pravi. Jedno polje na clanu i jedan prekidac u Podesavanjima." So one screen
 * sends things that do NOT end in the same place:
 *
 * <ul>
 * <li><b>The text waits.</b> PDL P11: „Profil ima trkacku biografiju koju popunjava
 * takmicar, a administrator odobrava pre objave", and PDL P18: „Sva polja clan uredjuje
 * sam, administrator potvrdjuje." Nothing this route does touches {@code competitor.bio}.
 * What it writes is a row in {@code verification}, in the tab a moderator over
 * the members works in (V138).
 * <li><b>The switch takes effect at once.</b> PDL P11: „Clan sme da sakrije profil od
 * posetilaca koji nisu clanovi; od drugih clanova ne sme", and P23 calls it „jedno polje
 * na clanu". No decision anywhere puts it in front of anybody, and there is nothing about
 * it for a moderator to judge: it is the member's own choice over his own page.
 * <li><b>AND THE PERSONAL DATA TAKE EFFECT AT ONCE TOO, WHICH IS THE OWNER'S DECISION OF
 * 24.09.2026.</b> PDL P28b, 1: „Licni podaci (adresa, telefon, grad, ime, prezime) stupaju
 * odmah. Red za proveru ceka samo ono sto javnost vidi kao sadrzaj: biografija i slika."
 * That entry says in as many words what it does to the sentence that was here before it:
 * PDL P18 („Sva polja clan uredjuje sam, administrator potvrdjuje") „se doslovno citalo
 * tako da i promena telefona ceka odobrenje. Vlasnik je izabrao uze citanje", and the cost
 * of the wide one was put to him first - „siroko citanje bi trazilo da red nosi razliku
 * SVAKOG polja", which is a queue card with nothing on it for a moderator to judge.
 * </ul>
 *
 * <p><b>AND THREE FIELDS OF THE MEMBER'S OWN FORM ARE REFUSED RATHER THAN IGNORED.</b> PDL
 * P28b, 2, 24.09.2026: „Datum rodjenja i pol menja samo administrator, jer iz njih se
 * izvode kategorija i uzrasna grupa, pa bi slobodna izmena znacila da clan bira u kojoj
 * kategoriji trci i menja vec odigran poredak unazad." The third is the father's name, by the
 * entry of the same day in which the owner chose between offered outcomes, and PDL gives its
 * reason as „Ime oca je pravni podatak istog reda kao datum rođenja". Refused and not
 * dropped, and the difference is ADL A54's: a field Jackson throws away is a field the member
 * believes he changed, and the next thing he reads is his old date of birth with no sentence
 * anywhere saying why. {@link #ONLY_AN_ADMINISTRATOR_CHANGES} carries them and
 * {@link #NOT_YOURS_TO_CHANGE} is what he is told.
 *
 * <p><b>AND A MEMBER WHO HAS NEVER PAID MAY CHANGE HIS DATA AND HIS SHIRT, AND NOT WHAT MAKES HIM
 * SEEN.</b> PDL P8 records the owner's choice of 10.10.2026 between offered outcomes:
 * „Sme: izbor kategorije i plaćanje, lozinku, adresu pošte i svoje podatke za evidenciju i
 * majicu. Ne sme ništa što ga čini vidljivim ili ga uključuje u ligu: sliku, biografiju,
 * skrivanje profila, ...". So this one route is both: the name, the address, the telephone,
 * the town and the size are his before he pays, and the biography and the switch that hides the
 * profile are not. {@link #ONLY_A_MEMBER_WHOSE_FEE_STANDS_CHANGES} carries the second two, and a
 * request from a member who has never paid that carries either of them is answered as an address
 * that is not there, the whole request and nothing written - ADL A8's 404 for a caller who lacks
 * the right, by the shape {@link AttendanceWriteApi} already gives one, and the same {@link #away}
 * an account naming no member is told. Asked of the body as it arrived and BEFORE every other
 * question about it, so the answer does not depend on what else the request carries. The decision
 * is quoted in full on {@link ActiveMemberOrAdministration}.
 *
 * <p><b>AND A MEMBER WHOSE FEE HAS LAPSED MAY CHANGE NOTHING HERE.</b> PDL P8 records the owner's
 * choice of 11.10.2026, made between offered outcomes and refining the one above, as: „Spisak „Sme"
 * važi za člana koji nikad nije platio, ne za člana kome je istekla članarina. Istekao član po odluci
 * od 19.09.2026 dopire samo do obnove i svog profila: izmena podataka (`PUT /api/me`) i lozinke
 * (`PUT /api/me/password`) mu daje 404, a ostaju mu izbor kategorije i plaćanje (obnova) i sopstveni
 * profil." The whole request is answered by the same {@link #away}, and it is asked FIRST, beside
 * the question whether the account names a member at all and before a byte of the body is read, so
 * that a body which cannot be read, or one over the line, is told what a body that reads is told.
 * Who has lapsed is {@link ActiveMemberOrAdministration#hasLapsed}'s, which says why it goes by the
 * member number.
 *
 * <p><b>AND THE SHIRT SIZE IS HIS, AND IT TAKES EFFECT AT ONCE.</b> The same entry gives the
 * size to the member himself. That it waits for nobody is derived rather than written there:
 * PDL „Odobrenje čeka samo ono što javnost vidi kao sadržaj" puts only the biography and the
 * picture in front of a moderator, and a size is neither, so it goes into the same statement
 * as his name and his address. {@link #theSizeRefused} says what is refused about one.
 *
 * <p><b>AND SO IS WHAT HIS PROFILE SHOWS OF HIS BIRTHDAY.</b> PDL, 06.09.2026, confirmed
 * 03.10.2026: „Izbor privatnosti da li član želi da prikaže ceo datum rođenja, samo godinu ili ništa
 * služi za to šta će biti vidljivo na njegovom / njenom profilu, i ni za šta više." One field of
 * three values, {@link #WHAT_A_PROFILE_MAY_SHOW_OF_A_BIRTHDAY}, and it takes effect at once like the
 * switch beside it. The date itself is not his to change (PDL P36) and is not on this route.
 *
 * <p><b>A SEPARATE CLASS FROM {@link MeApi} AND NOT A SECOND METHOD ON IT</b>, which is
 * the split the portal already makes three times over - {@link TeamApi} and
 * {@link TeamWriteApi}, {@link PairApi} and {@link PairWriteApi}, {@link ModeratorApi} and
 * {@link ModeratorWriteApi}. A read that answers who is asking and a write that reaches two
 * tables inside a transaction share a path and nothing else.
 *
 * <p><b>AND IT IS WRITTEN BY A MEMBER, WHICH IS WHY IT CARRIES NO {@link RightIsNeeded}.</b>
 * That annotation names a box the superadmin ticks for a moderator, and no box anybody
 * could tick would let one member edit another's profile: editing his own is what every
 * member does, and it is the whole of what this route offers. So it is named in
 * {@code RightsAtTheDoorTest.ANSWERS_WITHOUT_A_RIGHT}, and since 19.09.2026 that snapshot
 * keys by the METHOD and the path together, so {@code PUT /api/me} is a line of its own
 * beside the {@code GET} that was already there.
 *
 * <p><b>That line is the correction of the same day paying for itself, and it is worth a
 * sentence because the first draft of this class said the opposite.</b> Written as bare
 * paths, the snapshot would have excused this write by a name put there for a read: the
 * address was already named, so nothing would have asked anybody about a verb added to it.
 * The line is held in BOTH directions by one case rather than two, because that snapshot is
 * compared exactly: taking the pair out fails it, and so does putting in a pair no
 * controller maps. Both were run before this was opened.
 *
 * <p><b>And it is not on {@link ApiSecurity#READ_BY_ANYBODY}</b>, so a request arriving
 * with no session is answered 401 by the chain before this class runs. There is no
 * condition here about whether anybody is signed in, and there must not be one.
 *
 * <p><b>WHOSE PROFILE IS CHANGED IS READ OFF THE SESSION AND NEVER OFF THE REQUEST.</b>
 * There is no member in the path and no member in the body: the address is
 * {@code /api/me}, and {@link MemberOfAccount} turns the signed in account into the one
 * member it names (V23, „jedan nalog je tacno jedan clan", owner, 14.09.2026). A field
 * naming somebody else is a field Jackson drops, and the case that holds it sends one.
 * This is {@link WhatHeMayDo}'s own rule about reading the session rather than the
 * request, applied to identity instead of to privilege.
 *
 * <p><b>AN ACCOUNT THAT NAMES NO MEMBER IS ANSWERED 404 WITH NO BODY.</b> V23 lets
 * {@code account.competitor_id} be null for „a moderator who does not race, which is the
 * ordinary case and not a fault", and such an account has no biography to change and no
 * profile page to hide. ADL A8, 13.09.2026: „Server odbija bez privilegije sa 404, ne sa
 * 403." It is the same answer {@link InboxApi}, {@link InboxWriteApi},
 * {@link TeamWriteApi} and {@link PairWriteApi} already give him.
 *
 * <p><b>WHAT THAT 404 HIDES IS NOT THE ADDRESS BUT THE WRITE AT IT, AND THAT SENTENCE IS
 * THE CORRECTION OF 19.09.2026.</b> {@code GET /api/me} answers the same caller 200 at the
 * same address, so the address's existence was never the thing to keep from him and no
 * other person's existence is behind this refusal. What IS kept from him is that a WRITE
 * lives here: a member-less account is offered this errand on no screen of this portal, and
 * until this round one request was enough to learn of it, because the refusal was decided
 * after the body had been read. Two things follow, and both are below rather than implied:
 * the body is not touched until „is there a member here" is answered ({@link #change}), and
 * the refusal goes down the road an address that is not there takes ({@link #away}).
 *
 * <p><b>THE MAPPING SAYS WHAT IT CONSUMES</b>, which {@link TeamWriteApi} measured on
 * 19.09.2026: without it, a request arriving with no {@code Content-Type} reaches the
 * argument resolver and is answered 415, a number that says „this address is here and
 * wants a different type", while an address mapping nothing goes on saying 404. Declared
 * on the mapping, the same request never matches, the dispatcher raises it from
 * {@code handleNoMatch}, and {@link NothingIsHereRatherThanAlmost} turns it into the 404
 * every unmapped address answers.
 *
 * <h2>FOUR THINGS THIS ROUTE DECIDES, EACH WITH ITS BOUNDARY IN BOTH DIRECTIONS</h2>
 *
 * <p><b>1. THE TEXT THAT STANDS ON THE PROFILE IS NOT TOUCHED WHILE A NEW ONE WAITS.</b>
 * PDL P11, 12.08.2026, says it of the picture in as many words - „Dok nova slika ceka, na
 * profilu stoji ona koja je odobrena: nijedna neodobrena slika se ne prikazuje nikome osim
 * onome ko ju je poslao i onome ko je odobrava" - and the text is the other half of the
 * same queue row (PDL P28a, 06.08.2026: „Biografije i profilne slike postaju jedan red,
 * „Trkacki profil"... isti clan, isti profil, dve stavke koje moderator gleda zajedno").
 * So the shape is copied rather than argued: a TEXT never writes {@code competitor.bio} at
 * all, and the approval that will write it is another increment's. The boundary the other
 * way, and it is two things and not one: the SWITCH is written here and now, and so is a
 * DELETION, because nothing approves either of them.
 *
 * <p><b>2. A TEXT SENT WHILE ONE IS WAITING OVERWRITES IT, AND THE ROW STAYS THE ROW.</b> The owner
 * decided on 18.10.2026 (PDL P11, „Dok tekst o sebi čeka odobrenje, član ga vidi u Podešavanjima sa
 * oznakom da čeka i može da ga ispravi pre odluke; na profilu se do odobrenja vidi stari, odobren
 * tekst") and confirmed it when he was shown what it costs: a new text overwrites the one that waits,
 * on the same row and at the same place in the queue, as a picture does (27.09.2026, „Ponovno slanje
 * pregazi red koji čeka, ne pravi drugi"). The cost he accepted is the one the earlier entry named
 * as the reason to refuse: the moderator's text changes under his hand while he reads. A decision
 * he takes about the words he read is then refused, „Tekst je promenjen, pogledaj ga ponovo.", and
 * the row stays waiting with the new ones ({@code VerificationWriteApi.Answered#seenText}); the row
 * is taken before it is looked at, so a correction that lands while the decision waits for the row
 * is refused too. <b>That entry
 * - 19.09.2026, a second text answered 409 and the first left untouched - is struck in PDL as
 * OBORENO 18.10.2026, and so is the reason {@code aTextAlreadyWaits} existed: the constant, the
 * guard and the sentence a screen drew for it are gone, and nothing on this route answers 409 for
 * a text any more.</b>
 *
 * <p><b>AND IT IS ONE STATEMENT, WHICH IS WHAT KEEPS IT ONE ROW.</b> {@link #queued} is an upsert
 * against {@code verification_one_text_waits_per_member} (V53): a member with no text waiting gets a
 * row, and a member with one gets {@code body} (and the subject, which is his current name) written
 * over on the row that is there, so the row keeps its {@code id}, its {@code raised_at} and any
 * {@code verification_lock} a moderator holds on it. The index is no longer there to refuse
 * anything - V53's header still says it is, because a migration that has run cannot be edited
 * (A2) - but it is the thing that makes "at most one text waits per member" a fact of the table
 * rather than of this method, and it is the conflict target the upsert needs. Two sends at once are
 * two writes to one row, and the last wins; {@code ATextSentTwiceAtOnceTest} holds that.
 *
 * <ul>
 * <li><b>Overwritten:</b> a member whose text is standing in the queue undecided, sending
 * another, changes THAT row. The queue still holds exactly one text of his, and it is the new one.
 * <li><b>Accepted, and each of these is its own case:</b> a member whose earlier text was
 * DECIDED, approved or refused, may send another - that is the whole reason the owner
 * asked for this screen („odbijanje se vraca, clan ispravi i posalje ponovo", PDL P22,
 * 15.08.2026), and a guard written over the queue rather than over {@code state =
 * 'waiting'} would shut the one door it was built to open. So may a member whose waiting
 * row is in ANOTHER tab, and so may a member while SOMEBODY ELSE's text waits.
 * <li><b>And it is NOT the same as a waiting picture.</b> The profiles tab carries both
 * (PDL P28a, 06.08.2026), and a picture waiting is not a text waiting: „razlikuje se samo
 * sta moderator pise, jer se slika menja po instrukciji a tekst se pise ponovo".
 * {@code photo_id} is what the SCHEMA offers to tell the two apart, and it is what is
 * asked here, and V53 asks it in the same words. <b>The boundary, written down because it is
 * real:</b> the portal's own screens tell them apart by a {@code kind} that has no column at
 * all - {@link VerificationApi} names it first among the twelve fields the file carries and
 * the schema does not. What writes a picture into this queue is {@link MePhotoApi}, and it
 * fills {@code photo_id}, which V9 calls „the picture, while there still is one" and which a
 * moderator must have in order to judge one, so this guard and the index go on being right.
 * A writer that invented a mark of its own instead is the day this sentence is to be read.
 * <li><b>AND A DELETION IS NOT A TEXT SENT.</b> Since the owner's decision of 19.09.2026, a
 * blank {@code bio} removes what stands, at once. It queues nothing, and it neither overwrites
 * nor withdraws a text that waits: {@link #write} carries the boundary that follows.
 * </ul>
 *
 * <p><b>3. ONE ROUTE, THREE ROADS, AND THE ANSWER MUST NOT LIE ON ANY OF THEM.</b> Two of
 * the three are immediate (the switch and a deletion) and one waits (a text). The answer
 * carries three values and every one of them is read back out of the database after the
 * writing, never off the request:
 *
 * <ul>
 * <li><b>{@code bio} is the text that STANDS ON THE PROFILE</b>, which after a request
 * carrying a new one is still the old one and after a deletion is empty. Answered off the
 * request it would tell a screen that the member's unapproved words are now his profile,
 * which is the very thing decision 1 above refuses, arriving through the server instead of
 * through the table.
 * <li><b>{@code profileHidden} is the flag as the row now holds it.</b> Leaving it out
 * would be the opposite lie: the one half of this request that DID take effect would be
 * the half the caller is told nothing about, and the screen would have to assume what it
 * had just asked for. Read back off the row, it is a claim the table makes.
 * <li><b>{@code waiting} is what tells the two roads apart</b>, and it is the key of this
 * member's text standing in the queue undecided, or nothing where none stands. Non-empty
 * means „your words are with a moderator"; empty means nothing of yours is. It is read the
 * same way whether or not THIS request put it there, so a member who only flicked the
 * switch while an older text waits is told the truth about both.
 * </ul>
 *
 * <p><b>4. THE REFUSED TEXT DOES NOT REACH THE MEMBER TODAY, AND NOTHING HERE PRETENDS
 * OTHERWISE.</b> PDL P22 says it must: „Biografija se odbija i vraca clanu, kao i sve
 * ostalo: uz obavezan razlog, koji stize u sanduce", and PDL P11 gives the picture's half
 * the same shape - „Odbijena slika se vraca sa preciznom instrukcijom u inboks". Two
 * things stood between that sentence and this portal when this was written, and both were
 * named rather than left to be assumed: <b>{@code POST /api/inbox} was merged</b> (PR 307,
 * {@code InboxWriteApi}), so a route that puts a message in a member's box now exists; and
 * <b>a moderator's decision in the queue is the December block</b>, so there is still
 * nothing that would send one. This route writes no {@code message} and no notification,
 * invents no table and no address, and says so here. A sentence claiming somebody was
 * told when he was not is worse than the missing half.
 *
 * <h2>ADL A54, AND WHICH OF ITS TWO MEANINGS LEAVING A FIELD OUT HAS HERE</h2>
 *
 * <p><b>A54, 19.09.2026: „IZOSTAVLJENO POLJE NIKAD NE SME TIHO DA PROMENI VREDNOST. Sme da
 * znaci „ne diraj", nikad „vrati na podrazumevano"."</b> The rule asks every writing route
 * to SAY which of the two it means, in as many words, and calls a route that does not say
 * it unfinished. Here it is the first meaning, for BOTH fields and for the same reason:
 *
 * <ul>
 * <li><b>{@code profileHidden} left out means the column is not touched.</b> It is boxed as
 * a {@link Boolean} precisely so it can mean that. Read as „vrati na podrazumevano" it
 * would be {@code false}, and a member mending a sentence would publish the profile page he
 * chose to keep from visitors - PDL P23's whole subject and a promise the published privacy
 * policy makes. That is exactly the harm A54 was written against, arriving on this route.
 * <li><b>{@code bio} left out means his words are not touched.</b> Null, blank and a text
 * are three instructions and not two: leave it, remove it, propose a new one. Read as
 * „vrati na podrazumevano" the first and the second would be one, and a member changing
 * only his switch would silently lose his biography.
 * </ul>
 *
 * <p><b>The second half of A54 has no exception on any route and is obeyed here.</b> „Kad
 * se forma odbije, kaze se sta fali": a body naming neither field is answered
 * {@link NotComplete}, with {@code reason} first so every caller that reads a refusal by
 * its reason is unaffected, and {@link #WHAT_THIS_ROUTE_TAKES} beside it. This is the
 * second route on the portal to answer that shape; {@link RaceWriteApi} is the first, and
 * {@code PUT /api/events/{id}} and {@code PUT /api/moderators/{id}} still answer a bare
 * reason, which A54 carries as separate work rather than as something this branch reaches
 * into.
 *
 * <h2>WHAT ELSE IS NOT HERE, EACH NAMED RATHER THAN DISCOVERED</h2>
 *
 * <ul>
 * <li><b>The picture.</b> PDL P11, 12.08.2026 puts changing it in this same panel and ends
 * „Ide u naredni inkrement, ne u tekuci PR". What is missing is the half that RECEIVES
 * one: no signature under {@code backend/src/main/java} carries a {@code MultipartFile} or
 * a {@code @RequestPart}, so nothing here is written to be handed a file. <b>THIS route is
 * one of the three that read the whole body off the {@code HttpServletRequest} themselves</b>
 * (see {@link #write}), so what keeps a {@code multipart/form-data} body from reaching it
 * is its own {@code consumes = MediaType.APPLICATION_JSON_VALUE} and not the absence of a
 * parameter; {@link RegistrationApi} carries that boundary in full. <b>The digest, the crop and the row
 * in {@code photo} stood in that list until 20.09.2026 and are struck out of it here</b>,
 * because {@link PhotoApi} serves a picture's bytes off that row, found by
 * {@code photo.digest} and opened under {@code String.valueOf} of the row's key, and
 * {@link TeamApi} answers a team's digest beside the three fractions of its crop. Only the
 * receiving half is left. This route takes no picture and prepares none.
 * <li><b>The decision.</b> Approving or refusing what waits here belongs to whoever holds
 * the right over the members and is its own increment. Nothing here writes
 * {@code competitor.bio}, sets {@code verification.state}, or names a moderator.
 * <li><b>A WITHDRAWAL OF A TEXT THAT IS WAITING.</b> Removing what STANDS is here; taking
 * back what a moderator is already holding is not, and the two are different things. See
 * {@link #write} for the boundary, which is written down rather than patched.
 * <li><b>A text identical to the one already standing.</b> {@code ProfileBio.tsx} declines
 * to send one, „a moderator reading a card that asks them to approve what they approved
 * last week learns to skim", and that is a screen sparing a moderator rather than a rule
 * anybody wrote down. From here the two cases look alike: a member re-sending his words
 * after a refusal that was about something else is doing an ordinary thing. Nothing
 * decided that it should be refused, so nothing here refuses it - {@link TeamWriteApi}'s
 * own reason for a second proposal - and the guard above already keeps one member's texts
 * from piling up in the queue.
 * </ul>
 *
 * <p><b>THE WRITES ARE ONE TRANSACTION, AND THE CLAIM IS HELD IN TWO DIFFERENT WAYS
 * BECAUSE THERE ARE TWO DIFFERENT PAIRS.</b> A request carrying both halves either does
 * both or does neither: told 200 after half of it, the portal would be reporting work it
 * did not do.
 *
 * <ul>
 * <li><b>The switch and a DELETION are one statement</b> ({@link #write}), so nothing can
 * come between them. There is no lever by which a case could make half of that fail,
 * because nothing about a boolean or an empty string can be refused by
 * {@code competitor}'s constraints, and that is said out loud at {@link #write} rather than
 * left as a gap somebody finds.
 * <li><b>The switch and a TEXT are two statements, and they have a case.</b>
 * {@code TransactionTemplate} joins whatever transaction is already open, so a test-managed
 * one swallows the question entirely - measured on {@link TeamWriteApi} on 19.09.2026,
 * where taking the transaction out left its whole file green.
 * {@code TheSwitchAndTheTextAreOneThingTest} is therefore NOT {@code @Transactional} and
 * makes the SECOND statement fail with nothing stubbed: the text is the one value that goes
 * only into {@code verification}, so a text PostgreSQL cannot hold is a request whose first
 * statement succeeds and whose second does not.
 * </ul>
 *
 * <p><b>AND EVERY REFUSAL HAPPENS BEFORE THE FIRST WRITE, BUT ONE, AND THAT ONE GOES BACK
 * WHOLE.</b> {@code TransactionTemplate.execute} rolls back on an exception and not on a
 * returned value, so a 409 decided after the switch had been written would be a refusal
 * reported over a change that was kept. The conflict is therefore asked before anything is
 * written, inside the same transaction that would write it. The one refusal that cannot be
 * asked first is the race V53 exists for: a request that asked while another's text was not
 * yet committed learns it only when its own row meets the index, after its name, town or
 * switch is written. So {@link #write} asks the transaction to roll back before it answers
 * 409, which is {@code CompetitorWriteApi}'s way of returning a refusal with a body from a
 * transaction that must keep nothing; {@code ATextSentTwiceAtOnceTest} measures it with two
 * requests whose names differ.
 */
@RestController
class MeWriteApi {

	/**
	 * A request that named neither field, and a body this portal could not read.
	 *
	 * <p>Spelt the same as {@link TeamWriteApi}'s, {@link PairWriteApi}'s and
	 * {@link RaceWriteApi}'s, because it is the same sentence about a different form: what
	 * arrived cannot be acted on, and the caller can correct it by sending something else.
	 * That is what separates it from the 409 below, which is a conflict with a row already
	 * in the database and no rewriting of the request reaches.
	 *
	 * <p>It is NOT the answer to a blank {@code bio}: since the owner's decision of
	 * 19.09.2026 that is a deletion and is carried out.
	 *
	 * <p><b>And it is also the answer to a shirt size that is not one of the seven</b>, with
	 * that one name in the list beside it, which is how the registration reads the same
	 * field: see {@link #theSizeRefused}.
	 */
	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	/** More characters than the box the member types into will hold. */
	static final String THE_TEXT_IS_TOO_LONG = "theTextIsTooLong";

	/**
	 * WHAT MAKES A ROW OF THE QUEUE "A TEXT OF A MEMBER'S THAT WAITS", ONE HOME FOR IT.
	 *
	 * <p>Written against the alias {@code v}, and read by this class (the {@code waiting} it answers
	 * with) and by {@link MeApi} (the words themselves, which the Settings screen draws with a mark
	 * that they wait). Two queries with the clause written out twice would be two ways of arriving at
	 * one fact, free to disagree the day one of them was edited.
	 *
	 * <p>{@code state = 'waiting'} and not merely "a row in this tab": a text that has been decided,
	 * approved or refused alike, stands in the table for ever (V9, ADL A42) and is not waiting.
	 * {@code photo_id is null} is the schema's mark for "this item brings no picture", and it is the
	 * condition of {@code verification_one_text_waits_per_member} word for word.
	 */
	static final String A_TEXT_THAT_WAITS =
			"v.queue = 'profiles' and v.state = 'waiting' and v.photo_id is null";

	/**
	 * A field of the member's own form that only an administrator moves.
	 *
	 * <p>PDL P28b, 2, 24.09.2026. The answer names WHICH of them arrived, because a
	 * refusal that does not is a form the member has to take apart himself to find the box
	 * the server would not take - which is the same sentence ADL A54 makes about what is
	 * missing, asked about what is not his.
	 */
	static final String NOT_YOURS_TO_CHANGE = "onlyAnAdministratorChangesThese";

	/** Longer than the box on the member's own form, and the answer says which box. */
	static final String A_FIELD_IS_TOO_LONG = "aFieldIsTooLong";

	/**
	 * Emptied, where the form says the portal must have it.
	 *
	 * <p>Not the same refusal as a field left OUT: out means „do not touch it", which is
	 * this route's whole reading of ADL A54, and empty means „I have none", which for a
	 * column V7 and V8 declare NOT NULL is a request the database could not hold even if
	 * the portal agreed to it.
	 */
	static final String A_FIELD_IS_BLANK = "aFieldIsBlank";

	/**
	 * A town named in both ways at once, or in neither, when the request named one at all.
	 *
	 * <p>The same word {@link EventWriteApi} answers, because it is the same sentence about
	 * a different row - see {@link TownNamed} for what is shared here and what is not.
	 */
	static final String THE_TOWN_IS_NOT_SAID_ONCE = "theTownIsNotSaidOnce";

	/** A town of the codebook nothing maps, or a country code nothing maps. */
	static final String THE_TOWN_IS_NOT_KNOWN = "theTownIsNotKnown";

	/**
	 * A WISH TO JOIN THE COMMUNITY ON VIBER WITH NO TELEPHONE, after the request (owner, PDL P36, 20.11.2026:
	 * „Kad je kvadratić štikliran, telefon je obavezan [...] i prijava ne ide dok broja nema").
	 *
	 * <p><b>Asked of the row as it WOULD stand, which is two sources and not one:</b> what the request sends
	 * and, for whatever it leaves out, what the row already holds. A member with a number on his row ticks the
	 * box and sends nothing else, and that is a wish with a telephone; a member who asked to join empties his
	 * telephone and sends nothing else, and that is a wish left with none. The answer names the telephone,
	 * because that is the box the screen says it beside. V106's
	 * {@code competitor_viber_community_needs_a_phone} would refuse the row anyway, as a 500.
	 */
	static final String THE_VIBER_COMMUNITY_NEEDS_A_TELEPHONE = "theViberCommunityNeedsATelephone";

	/**
	 * THE THREE FIELDS OF HIS OWN FORM A MEMBER MAY NOT MOVE, and the reason is two things.
	 *
	 * <p>PDL P28b, 2, 24.09.2026: the first two are read by the portal to work out which
	 * CATEGORY somebody races in (PDL P5, P12), so a member who could edit them could
	 * choose his category and could change a table of a season already run. The owner gave
	 * that reason himself and put the change where it already was: „Menja ih samo
	 * administrator."
	 *
	 * <p><b>The father's name is the third, and its reason is not the category.</b> Nothing
	 * the portal works out reads it; it stands in the register of members the law on sport
	 * prescribes, and PDL gives it the rank of the date of birth: „Ime oca je pravni podatak
	 * istog reda kao datum rođenja". Until this list named it, no list here did, so a body
	 * carrying it beside a field this route takes was answered 200 and the father's name was
	 * dropped in silence - the exact shape the head of this class refuses.
	 *
	 * <p><b>Spelt as the FORM spells them and not as the columns are spelt</b>, because
	 * what arrives here is a body built by that form: {@code birthDate}, {@code gender} and
	 * {@code fatherName}, which {@code registracija.form.json} carries and {@code competitor}
	 * holds as {@code birth_date}, {@code gender} and {@code father_name}. The floor in
	 * {@code MeWriteApiTest} partitions every field of that file into what this route takes,
	 * what it refuses here, and what it carries nowhere - so a thirteenth field on the form
	 * tomorrow fails the build until somebody says which of the three it is, instead of being
	 * dropped in silence.
	 */
	static final List<String> ONLY_AN_ADMINISTRATOR_CHANGES = List.of("birthDate", "gender",
			"fatherName");

	/**
	 * THE FIELDS OF {@link Change} THAT A MEMBER WHO HAS NEVER PAID MAY NOT SEND, because each of
	 * them makes him seen: „biografiju, skrivanje profila" (PDL P8, 10.10.2026). What the profile
	 * shows of a birthday is the third of the kind, and it is derived from that sentence rather than
	 * written in it: it says what is seen on a page he does not have yet. A member whose fee
	 * has lapsed is turned away from the whole route (PDL P8, 11.10.2026), so for him this list is
	 * not asked about.
	 *
	 * <p><b>Every other field of {@link Change} is his before he pays</b> - „svoje podatke za
	 * evidenciju i majicu" - and that is not a second list somebody has to keep beside this one:
	 * {@code MeWriteApiTest} partitions the components of {@link Change} into this list and the
	 * rest, and names the rest, so a field added to the record tomorrow fails the build until
	 * somebody says on which side of that sentence it stands.
	 */
	static final List<String> ONLY_A_MEMBER_WHOSE_FEE_STANDS_CHANGES = List.of("bio",
			"profileHidden", "birthdayShown");

	/**
	 * WHAT A PROFILE MAY SHOW OF A BIRTHDAY: nothing, the year, or the whole date.
	 *
	 * <p>The three values of V7's {@code competitor_birthday_shown_known}, and {@code MeWriteApiTest}
	 * asks the database for that constraint and demands it name exactly these.
	 */
	static final List<String> WHAT_A_PROFILE_MAY_SHOW_OF_A_BIRTHDAY = List.of("none", "year", "full");

	/**
	 * THE TAB THIS WAITS IN, and the only one it could wait in.
	 *
	 * <p>{@code verification.right_code} is generated out of the tab as the section it is
	 * worked in (V138) and keyed to the rights, so a row cannot stand in a tab nobody has
	 * the right to moderate. This is the tab PDL P28a,
	 * 06.08.2026 calls „Profili: trkacke biografije i profilne slike".
	 */
	private static final String THE_PROFILES_TAB = "profiles";

	/**
	 * AS MANY CHARACTERS AS THE FORM'S OWN BOX HOLDS, and the number is the owner's.
	 *
	 * <p>PDL P11, 31.07.2026: „Biografija je ogranicena na 360 znakova, bez skrola u
	 * kartici", with the arithmetic beside it - „Na trecini reda kartica prima oko
	 * cetrdeset znakova po redu i devet redova, dakle tri stotine sezdeset" - and the
	 * sentence that says where it lives: „Ogranicenje stoji na polju u formi profila
	 * ({@code profil.form.json})". Six hundred was struck out the same day, and the form
	 * that holds the box changed on 28.09.2026 when the owner moved the biography out of
	 * the registration; the number did not, and neither did the rule that it has one home.
	 *
	 * <p><b>Why the server says it at all, when the box already does.</b> The same reason
	 * {@link com.btl.portal.domain.registration.WhatRegistrationAsksFor} gives for deciding
	 * what is required although the form decides it too: the form is JavaScript in somebody
	 * else's browser, and a request that never passed through it is exactly the one that
	 * would put a text nine hundred characters long in front of a moderator and then onto a
	 * card that has room for nine lines. {@link TeamWriteApi} left a length out on purpose
	 * and said why - „so that the day it is enforced it is enforced in one place with a
	 * number somebody decided" - and here somebody decided it.
	 *
	 * <p><b>Written here and measured against the file, which is the floor under it.</b>
	 * {@code MeWriteApiTest} reads {@code profil.form.json} and demands that
	 * {@code bio}'s {@code maxLength} be this number, the same arrangement
	 * {@code WhatRegistrationAsksForTest} and {@code TeamWriteApiTest} have for what their
	 * forms ask. The day the owner moves the box, the build stops until this moves with it.
	 *
	 * <p><b>Counted in the units the box counts in.</b> HTML's {@code maxlength} is a
	 * code-unit length, which is what {@link String#length()} answers, so the server and
	 * the box agree about a text rather than nearly agreeing about it.
	 *
	 * <p><b>Measured over what is STORED and not over what arrived.</b> The text is
	 * stripped on the way in, so a member who ends a full box with a newline is not refused
	 * for a character that is thrown away before the row is written.
	 */
	static final int AS_LONG_AS_THE_FORM_ALLOWS = 360;

	/**
	 * THE NAMES THIS ROUTE TAKES, which is what a request naming none of them is told it
	 * left out.
	 *
	 * <p>ADL A54's second half: „kad se forma odbije, kaze se sta fali". Here there is
	 * exactly one way to fail it - a body naming none of them - so what is missing is
	 * everything this address accepts, and saying so is also the one place the portal tells
	 * a caller what it takes.
	 *
	 * <p><b>Written out by hand with its floor in the same commit</b>, which is
	 * {@link RaceWriteApi#NotComplete}'s own arrangement: {@code MeWriteApiTest} reads the
	 * components of {@link Change} off the record itself and demands this be exactly them,
	 * so a field added to the request tomorrow fails the build until somebody decides
	 * whether leaving it out is a refusal.
	 */
	static final List<String> WHAT_THIS_ROUTE_TAKES = List.of("bio", "profileHidden",
			"firstName", "lastName", "address", "phone", "placeId", "city", "country",
			"shirtSize", "viberCommunity", "birthdayShown");

	/**
	 * THE PERSONAL FIELDS, EACH WITH THE LENGTH OF THE MEMBER'S OWN BOX AND THE WAY OUT OF
	 * THE REQUEST.
	 *
	 * <p><b>Written by hand with its floor in the same commit</b>, which is the arrangement
	 * this file already has for {@link #AS_LONG_AS_THE_FORM_ALLOWS} and the one
	 * {@code CLAUDE.md} demands of any list in a guard: {@code MeWriteApiTest} reads the
	 * form each box stands on and requires every number here to be that field's own
	 * {@code maxLength}, and requires this map to hold an entry for every TEXT field of the
	 * form this route takes. A box the owner moves stops the build until the server moves
	 * with it, and a field added to {@link Change} that the form bounds with a
	 * {@code maxLength} and this map does not carry stops it too.
	 *
	 * <p><b>{@code country} is not here and that is not an omission.</b> It is a code out of
	 * the codebook, not a box somebody types prose into: what bounds it is whether
	 * {@code country} holds a row with that code, which is asked of the table rather than
	 * of a number. {@code placeId} is a key and is bounded the same way. Both are refused
	 * with {@link #THE_TOWN_IS_NOT_KNOWN} and neither can be „too long".
	 *
	 * <p><b>{@code shirtSize} is not here either, for the same kind of reason.</b> It is
	 * chosen out of seven values rather than typed, and the form gives it no
	 * {@code maxLength}: what bounds it is {@link WhatAFieldMeans#theShirtSize}, the one
	 * home the registration already asks, and {@link #theSizeRefused} is where it is asked.
	 *
	 * <p><b>Counted in the units the box counts in</b>, for the same reason the biography is:
	 * HTML's {@code maxlength} is a code-unit length, which is what {@link String#length()}
	 * answers.
	 */
	static final Map<String, Personal> EACH_BOX_ON_THE_FORM = Map.of(
			"firstName", new Personal(60, Change::firstName),
			"lastName", new Personal(60, Change::lastName),
			"address", new Personal(120, Change::address),
			"city", new Personal(80, Change::city),
			"phone", new Personal(30, Change::phone),
			/* AND THE BIOGRAPHY IS HERE TOO, WHICH IS THE FLOOR ABOVE CATCHING A REAL GAP
			   RATHER THAN AN EXCEPTION BEING WRITTEN FOR IT.

			   The first draft left it out, on the reasoning that it has a constant and a
			   refusal of its own from before 24.09.2026. The floor went red and it was right
			   to: its question is „is every box this route takes bounded by the form's own
			   number", and an answer of „yes, but somewhere else" is two homes for one kind
			   of fact. `CLAUDE.md` of 14.09.2026 asks exactly this of every exception a guard
			   needs in order to pass - „zasto se to uopste razlikuje?" - and the honest answer
			   here was „it does not, it is just written twice".

			   WHAT DOES NOT CHANGE IS THE ANSWER THE MEMBER GETS. `AS_LONG_AS_THE_FORM_ALLOWS`
			   is still the number and still has its own floor over the same file, and the
			   biography is still judged before `boxesOverflowed` runs, so a text that is too
			   long is still refused with `THE_TEXT_IS_TOO_LONG` and never as one of the
			   personal boxes. Every caller reading that word reads it unchanged. */
			"bio", new Personal(AS_LONG_AS_THE_FORM_ALLOWS, Change::bio));

	/**
	 * THE THREE FIELDS OF THE FORM THIS ROUTE TAKES THAT MAY NEVER BE EMPTIED, and the one
	 * that may.
	 *
	 * <p>V7 and V8 settle it rather than this class: {@code competitor_first_name_not_blank},
	 * {@code competitor_last_name_not_blank} and {@code competitor_address_not_blank} refuse
	 * a blank outright, while {@code competitor_phone_not_blank} is written
	 * {@code phone is null or btrim(phone) <> ''} with V8's own reason beside it - „Optional,
	 * and the only optional field of the thirteen, so an empty string would be a second way
	 * of saying the same absence. There is one way: no phone is NULL."
	 *
	 * <p>So a blank phone is a REMOVAL, exactly as a blank biography is since the owner's
	 * decision of 19.09.2026, and a blank name is a request that is refused before anything
	 * is written rather than one the database refuses afterwards - a constraint violation
	 * aborts the transaction and takes the switch and the queue row down with it, which is a
	 * 500 where the member should have been told which box he emptied.
	 *
	 * <p><b>{@code city} is not on either list</b>, because emptying it is not a fact about a
	 * column but about the TOWN, which is three columns and one rule; see
	 * {@link TownNamed}.
	 *
	 * <p><b>Nor is {@code shirtSize}, although it may never be emptied either.</b> This list
	 * is of BOXES - {@link #boxesEmptied} reads each one through
	 * {@link #EACH_BOX_ON_THE_FORM} - and a size is chosen rather than typed. V8's
	 * {@code competitor_shirt_size_known} refuses anything but the seven, a blank included,
	 * and {@link #theSizeRefused} answers it before anything is written.
	 */
	static final List<String> NEVER_EMPTIED = List.of("firstName", "lastName", "address");

	/**
	 * One box of the member's own form: how long it is, and how to get its value out of what
	 * arrived.
	 *
	 * <p>The reader is a method reference onto {@link Change} rather than a name looked up by
	 * reflection, so a field renamed on the record does not compile instead of quietly
	 * reading nothing.
	 */
	record Personal(int longest, Function<Change, String> in) {
	}

	private final JdbcClient db;

	private final MemberOfAccount memberOfAccount;

	/** Whether the member's fee stands, asked only of a request that names what makes him seen. */
	private final ActiveMemberOrAdministration readers;

	/**
	 * The application's own reader, so a body is read exactly as {@code @RequestBody} would
	 * have read it and the only thing this class changed about reading it is WHEN. Taken
	 * from {@link InboxWriteApi}, which measured why the moment matters.
	 */
	private final ObjectMapper json;

	/**
	 * Written by hand rather than left on the method, the same choice {@link TeamWriteApi},
	 * {@link PairWriteApi} and {@link EventWriteApi} made: see the head of this class for
	 * what it holds together and for the case that measures it.
	 */
	private final TransactionTemplate inOneTransaction;

	/** Where a town the request named resolves to, the same answer the administration gets. */
	private final TownNamed towns;

	/**
	 * THE BOOK OF BALANCE, BECAUSE A MEMBER MOVING COUNTRY MOVES HIS MONEY WITH HIM (PDL 26,
	 * 27.09.2026). So the screen that edits a profile is also, on exactly one of its fields, a route
	 * that writes two lines into an immutable ledger; what it writes is decided in one place.
	 */
	private final ACountryMovesTheMoney money;

	MeWriteApi(JdbcClient db, MemberOfAccount memberOfAccount, ActiveMemberOrAdministration readers,
			ObjectMapper json, TransactionTemplate inOneTransaction, TownNamed towns,
			ACountryMovesTheMoney money) {

		this.db = db;
		this.memberOfAccount = memberOfAccount;
		this.readers = readers;
		this.json = json;
		this.inOneTransaction = inOneTransaction;
		this.towns = towns;
		this.money = money;
	}

	/**
	 * WHAT ARRIVES, AND BOTH FIELDS ARE BOXED FOR THE SAME REASON AND NOT BY HABIT.
	 *
	 * <p>A field that was not sent and a field that was sent empty are two different
	 * requests, and a primitive cannot tell them apart. {@link PairWriteApi} boxes its own
	 * answer for the same reason - „a body that names no answer at all is a form that was
	 * not filled in, and a primitive would read it as „Odbij" and close somebody's question
	 * for him" - and here the cost of getting it wrong is worse in one direction than in
	 * the other:
	 *
	 * <p><b>{@code profileHidden} as a {@code boolean} would UNHIDE a profile nobody asked
	 * to unhide.</b> A member changing only his text sends no switch, Jackson leaves a
	 * primitive at {@code false}, and this route would publish the page of somebody who
	 * chose to be away from visitors - PDL P23's whole subject, and a privacy policy
	 * promise. Boxed, „not sent" means the column is not touched at all, and a case sends
	 * exactly that request against a member who is hidden.
	 *
	 * <p><b>{@code bio} as an empty string would be a DELETION nobody asked for.</b> Since
	 * the owner's decision of 19.09.2026 a blank text is „skloni moju biografiju", so null
	 * and blank are two different instructions and a primitive could not carry the first.
	 *
	 * <p><b>THE PERSONAL FIELDS ARE BOXED BY THE SAME SENTENCE AND CARRY A THIRD MEANING
	 * ONLY ONE OF THEM HAS.</b> Null is „do not touch", a value is „make it this", and for
	 * {@code phone} - and for {@code phone} alone among them - blank is „I have none", which
	 * is V8's own reading of its column. A blank name or address is refused; see
	 * {@link #NEVER_EMPTIED}. A blank shirt size is refused too, and so is any size that is
	 * not one of the seven; see {@link #theSizeRefused}.
	 *
	 * <p>There is no member number, no date of birth, no gender and no father's name: the
	 * three the member may not move are named in
	 * {@link #ONLY_AN_ADMINISTRATOR_CHANGES} and refused rather than carried here, and this
	 * route changes the caller's own record and reads who that is off the session.
	 *
	 * <p><b>AND NO ADDRESS OF ELECTRONIC MAIL, which is a boundary rather than an
	 * omission.</b> PDL P28b, 2, 24.09.2026: „Adresu elektronske poste clan menja sam, ali
	 * mora da potvrdi novu. Posta je ujedno prijava na portal, pa izmena bez potvrde znaci
	 * preuzimanje naloga." A field that took effect here would be exactly the takeover that
	 * sentence refuses, and one that waited for a confirmation would be a third road with a
	 * second table behind it - so it is not on this route at all, and the sentence at the
	 * head of this class says where that work is.
	 *
	 * @param bio           what the member would say about himself. A text goes to a
	 *                      moderator and not to the profile; BLANK removes what stands
	 *                      there, at once; null leaves it alone
	 * @param profileHidden whether readers who are neither active members nor the administration
	 *                      may reach his profile page (a visitor, a free account and a member whose
	 *                      fee has lapsed: PDL P23, 03.10.2026, „Skrivanje deluje prema svakome ko
	 *                      nije aktivan član ni administracija,
	 *                      nikad prema aktivnom članu"). Null leaves it alone
	 * @param firstName     his own name, which is not the name on the account (PDL P21)
	 * @param lastName      his own surname, the same
	 * @param address       where a shirt and a medal are sent, and the address of residence
	 *                      in the register of members - the owner settled on 11.08.2026
	 *                      that both readings are one field
	 * @param phone         optional throughout: blank removes it, null leaves it alone
	 * @param placeId       a town of the world codebook, by its {@code geonames_id} and not
	 *                      by its key - which carries its own country, so no country may be
	 *                      sent beside it (owner, 11.08.2026)
	 * @param city          a town typed by hand instead, which then names its country
	 * @param country       the code of that country, {@code RS}, never its key
	 * @param shirtSize     one of the seven sizes the registration offers, spelt exactly as
	 *                      the form offers it. Null leaves it alone
	 * @param viberCommunity whether he asks to join the league's community on Viber, the box beside his
	 *                      telephone (owner, PDL P36, 20.11.2026: „pa se postojeći članovi sami prijavljuju i
	 *                      odjavljuju"). True asks, false takes the wish back, null leaves it alone. It takes
	 *                      effect at once like the rest of his personal data (PDL P28b, 1). Nothing is sent to
	 *                      Viber: „Vodi se ručno" (P22)
	 * @param birthdayShown what his profile shows of his birthday, one of
	 *                      {@link #WHAT_A_PROFILE_MAY_SHOW_OF_A_BIRTHDAY}. Null leaves it alone,
	 *                      and that matters more here than anywhere on this record: read as „back to
	 *                      the default" it would only ever hide, but read as anything else it would
	 *                      publish a date nobody chose to publish
	 */
	record Change(String bio, Boolean profileHidden, String firstName, String lastName,
			String address, String phone, Long placeId, String city, String country,
			String shirtSize, Boolean viberCommunity, String birthdayShown) {
	}

	/** Why a change could not be made. */
	record Refused(String reason) {
	}

	/**
	 * The same refusal, SAYING WHICH FIELDS WERE LEFT OUT.
	 *
	 * <p>ADL A54's second half, which has no exception on any route: „kad se forma odbije,
	 * kaze se sta fali". A 400 that names nothing leaves a caller with a full form and no
	 * idea which box the server could not see.
	 *
	 * <p>{@code reason} is FIRST and carries the same word a {@link Refused} would, so every
	 * caller that reads a refusal by its reason reads this one unchanged; the list is what is
	 * added, not what is swapped. That is {@link RaceWriteApi#NotComplete}'s shape and this
	 * is the second route on the portal to answer it.
	 */
	record NotComplete(String reason, List<String> missing) {
	}

	/**
	 * A refusal that is ABOUT NAMED FIELDS, and says which.
	 *
	 * <p>The same shape as {@link NotComplete} and for the same half of ADL A54 - „kad se
	 * forma odbije, kaze se sta fali" - with {@code reason} first so every caller that
	 * reads a refusal by its reason reads this one unchanged. The name of the list differs
	 * because the sentence does: {@code missing} is what the server could not SEE, and
	 * {@code fields} is what it saw and would not take.
	 *
	 * <p>Three refusals wear it, and each one is a different sentence about the same list:
	 * a field only an administrator moves, a field longer than its own box, and a field
	 * emptied where the portal must have one. One record and not three, because a caller
	 * that draws the fault beside the box reads all three the same way and only the
	 * {@code reason} decides what it says.
	 */
	record NotAllowed(String reason, List<String> fields) {
	}

	/**
	 * WHAT IS TRUE AFTER THE REQUEST, READ BACK OUT OF THE DATABASE AND NOT OFF THE
	 * REQUEST.
	 *
	 * <p>See decision 3 at the head of this class for why each of the three is here and
	 * what the answer would be claiming without it.
	 *
	 * @param bio           the text STANDING ON THE PROFILE, which is never the one this
	 *                      request sent: a new one waits for a moderator and the profile
	 *                      goes on carrying the approved words (PDL P11, 12.08.2026)
	 * @param profileHidden the flag as the row now holds it, which after a request carrying
	 *                      one IS what was sent - this half needs nobody's approval
	 * @param waiting       the key of this member's text standing in the queue undecided,
	 *                      or null where none stands. Not „what this request wrote": a
	 *                      member who sent only the switch is told about the text that was
	 *                      already waiting, because that is what is true
	 * @param firstName     his name as the row now holds it, which after a request carrying
	 *                      one IS what was sent - nobody approves it (PDL P28b, 1)
	 * @param lastName      the same
	 * @param address       the same
	 * @param phone         the same, and null where he has none
	 * @param placeId       the {@code geonames_id} of his town where it came out of the
	 *                      codebook, and null where he typed one. Answered as the codebook's
	 *                      own number and never as {@code place.id}, which is this
	 *                      database's key and means nothing to a caller
	 * @param city          the town he typed, and null where it came out of the codebook
	 * @param country       the code of that country, and null where the town is the
	 *                      codebook's - which carries its own
	 * @param shirtSize     his size as the row now holds it, which after a request carrying
	 *                      one IS what was sent, and after a request naming none is the size
	 *                      that was already there - never null, because V8 holds the column
	 *                      NOT NULL
	 * @param viberCommunity whether the row now holds his wish to join the community on Viber
	 * @param birthdayShown what his profile shows of his birthday, as the row now holds it. The
	 *                      choice and not the date: the date is answered by {@link MeApi} to him
	 *                      and by {@link CompetitorApi} as far as this lets it
	 */
	record Changed(String bio, boolean profileHidden, Long waiting, String firstName,
			String lastName, String address, String phone, Long placeId, String city,
			String country, String shirtSize, boolean viberCommunity, String birthdayShown) {
	}

	/**
	 * THE BODY ARRIVES AS BYTES AND IS READ ONLY AFTER „IS THERE A MEMBER HERE" IS ANSWERED,
	 * AND THAT ORDER IS THE WHOLE OF WHY THIS SIGNATURE IS NOT {@code @RequestBody Change}.
	 *
	 * <p><b>Measured, not foreseen, and this was the THIRD route to be caught by it.</b>
	 * Written the ordinary way, a signed in account with no member behind it sent a body
	 * this portal cannot parse and was answered <b>400</b>, while the same request to an
	 * address that maps nothing answered <b>404</b>. The body is read while ARGUMENTS ARE
	 * RESOLVED, which is before the first line of this method, so the refusal below never
	 * ran. {@link InboxWriteApi} (PR 307) and {@link ModeratorWriteApi} (PR 308) were the
	 * first two, and the cause is identical on all three: „does this account name a member"
	 * is asked INSIDE the handler.
	 *
	 * <p><b>What the difference told him, and this is the correction of 19.09.2026.</b> The
	 * paragraph above about the 404 says this address's existence is not a thing to hide,
	 * because {@code GET /api/me} answers the same caller 200. That is true, and it is
	 * exactly why the leak was not about the ADDRESS: what 400 said was that a WRITE lives
	 * at it. A member-less account is never offered that write anywhere on this portal, and
	 * one request was enough to learn it exists.
	 *
	 * <p><b>Why it is not solved at the door.</b> {@link RightsAtTheDoor} decides in
	 * {@code preHandle}, before any argument is resolved, but it knows exactly two kinds of
	 * guard and „does this account name a member" is neither. A third kind would wear
	 * {@link AskedAtTheDoor}, which means „a right decides here" to every floor that counts
	 * guarded routes, and those floors would then demand that a plain MEMBER be refused this
	 * route - the opposite of what it is for. So the door is not widened; the order inside
	 * this method is fixed instead, which is what {@link InboxWriteApi} did.
	 *
	 * <p><b>AND IT IS NOT {@code @RequestBody(required = false)}</b>, which that branch tried
	 * first and measured wrong the same hour. The flag stops an absent body being an
	 * exception AND sets {@code ConsumesRequestCondition}'s own {@code bodyRequired} to
	 * false, after which that condition stops applying to a request carrying no body at all
	 * - so {@code consumes} stops guarding the very door it was added for and a write with
	 * no {@code Content-Type} goes from 404 to 400. Taking the request instead leaves that
	 * flag at its default of {@code true}.
	 *
	 * <p><b>What that costs, named rather than left to be found.</b> A body this portal
	 * cannot read is answered by this class instead of by the container: the status is the
	 * same 400 Spring answered before, and what changes is that the body now carries this
	 * class's own {@link NotComplete}. The two are one answer here on purpose, because a
	 * request whose body cannot be read is one in which no field arrived at all.
	 *
	 * @param request  the request, whose body is not touched until the line below is answered
	 * @param response asked for so a refusal can go down the same road an address that is not
	 *                 there takes
	 */
	@PutMapping(path = "/api/me", consumes = MediaType.APPLICATION_JSON_VALUE)
	ResponseEntity<?> change(@AuthenticationPrincipal WhoIsAsking.Member asking,
			HttpServletRequest request, HttpServletResponse response) throws IOException {

		Long me = memberOfAccount.competitorId(asking.account());

		/* AN ACCOUNT THAT NAMES NO MEMBER, which V23 says is the ordinary case for a
		   moderator who does not race. There is no biography to change and no profile page
		   to hide, and the answer is the one InboxApi and InboxWriteApi already give him.

		   OR A MEMBER WHOSE FEE HAS LAPSED (PDL P8, 11.10.2026; see the class note): his data
		   are no longer his to change, and he is told what that account is told.

		   ASKED FIRST, before a byte of what he sent is looked at, for the reason above. */
		if (me == null || readers.hasLapsed(asking)) {
			return away(response);
		}

		JsonNode sent = read(request.getInputStream().readAllBytes());

		/* WHAT MAKES HIM SEEN, SENT BY A MEMBER WHO HAS NEVER PAID, IS AN ADDRESS THAT IS
		   NOT THERE: the whole request, and nothing is written (PDL P8, 10.10.2026, „biografiju,
		   skrivanje profila"; see the class note). Asked of the body as it arrived and before
		   every other question about it, so that the answer is the same whatever else the request
		   carries; and the fee is asked only of a request that names one of the two, because a
		   member who has never paid may change everything else here. */
		if (!named(sent, ONLY_A_MEMBER_WHOSE_FEE_STANDS_CHANGES).isEmpty()
				&& readers.activeMember(asking).isEmpty()) {
			return away(response);
		}

		/* WHAT IS NOT HIS TO MOVE IS ASKED OF THE BODY AS IT ARRIVED, AND BEFORE ANYTHING
		   ELSE ABOUT THE FORM IS LOOKED AT.

		   Of the TREE and not of `Change`, because the whole point is that these names are
		   NOT on that record: bound into it they would be fields this route takes, and
		   `WHAT_THIS_ROUTE_TAKES` - which its own floor reads off the record - would
		   then tell every caller that the portal accepts a date of birth. Asked here, the
		   record goes on describing exactly what this route writes, and the refusal is a
		   sentence about the request rather than a field quietly ignored (ADL A54).

		   Asked FIRST of the questions about the form, because a body carrying a date of birth
		   AND a name too long is a request whose first fault is that half of it was never this
		   member's to send. Only the question above comes before it, and that one is about who
		   is asking rather than about the form. */
		List<String> notHis = named(sent, ONLY_AN_ADMINISTRATOR_CHANGES);

		if (!notHis.isEmpty()) {
			return ResponseEntity.badRequest().body(new NotAllowed(NOT_YOURS_TO_CHANGE, notHis));
		}

		Change typed = typedFrom(sent);

		/* A BODY THAT CHANGES NOTHING AT ALL, and one this portal could not read: one answer
		   and not two, because neither carries a single value this route could act on.
		   Answered 200, the first would be the portal agreeing to do nothing and reporting
		   that it had. */
		if (typed == null || nothingWasNamed(typed)) {
			return ResponseEntity.badRequest()
					.body(new NotComplete(THE_FORM_IS_NOT_COMPLETE, WHAT_THIS_ROUTE_TAKES));
		}

		/* OVER WHAT WOULD BE STORED. Stripped first, so the number this refuses is the
		   number the card would have to draw. A blank text is a deletion and is nought
		   characters long, so it never reaches this. */
		if (typed.bio() != null && typed.bio().strip().length() > AS_LONG_AS_THE_FORM_ALLOWS) {
			return no(HttpStatus.BAD_REQUEST, THE_TEXT_IS_TOO_LONG);
		}

		List<String> tooLong = boxesOverflowed(typed);

		if (!tooLong.isEmpty()) {
			return ResponseEntity.badRequest().body(new NotAllowed(A_FIELD_IS_TOO_LONG, tooLong));
		}

		List<String> emptied = boxesEmptied(typed);

		if (!emptied.isEmpty()) {
			return ResponseEntity.badRequest().body(new NotAllowed(A_FIELD_IS_BLANK, emptied));
		}

		ResponseEntity<?> notASize = theSizeRefused(typed);

		if (notASize != null) {
			return notASize;
		}

		ResponseEntity<?> notAChoice = notOneOf("birthdayShown", typed.birthdayShown(),
				WHAT_A_PROFILE_MAY_SHOW_OF_A_BIRTHDAY::contains);

		if (notAChoice != null) {
			return notAChoice;
		}

		/* THE TOWN IS RESOLVED BEFORE THE TRANSACTION OPENS, so a town nothing maps is a
		   refusal that has written nothing rather than one decided over a switch that was
		   already moved - the same order every other refusal on this route keeps. */
		Optional<TownNamed.Town> town = towns.named(typed.placeId(), typed.city(), typed.country());

		if (town.isPresent() && town.orElseThrow().refused() != null) {
			return no(HttpStatus.BAD_REQUEST, town.orElseThrow().refused());
		}

		ResponseEntity<?> written = inOneTransaction.execute(
				committing -> write(me, asking.account(), typed, town.orElse(null), committing));

		/* NO ANSWER OF ITS OWN: the account was deleted while this waited for it, and he is answered as
		   an account with no member behind it is (see `away`). */
		return written == null ? away(response) : written;
	}

	/**
	 * WHICH OF THESE NAMES THE BODY ACTUALLY CARRIED, in the order they are declared in.
	 *
	 * <p>{@code has} and not „is not null": a field sent as {@code null} is still a field
	 * the member's form put in the request, and telling him it was ignored because its
	 * value happened to be empty would be the silence this refusal exists to break.
	 */
	private static List<String> named(JsonNode sent, List<String> among) {
		List<String> found = new ArrayList<>();

		for (String one : among) {
			if (sent != null && sent.has(one)) {
				found.add(one);
			}
		}

		return found;
	}

	/**
	 * Whether the request named nothing this route could act on.
	 *
	 * <p>Written over {@link #WHAT_THIS_ROUTE_TAKES} through the record's own readers, one
	 * comparison per component, so the day a field is added the record, the two lists whose
	 * floor already compares them and this line are what has to move.
	 */
	private static boolean nothingWasNamed(Change typed) {
		return typed.bio() == null && typed.profileHidden() == null && typed.firstName() == null
				&& typed.lastName() == null && typed.address() == null && typed.phone() == null
				&& typed.placeId() == null && typed.city() == null && typed.country() == null
				&& typed.shirtSize() == null && typed.viberCommunity() == null
				&& typed.birthdayShown() == null;
	}

	/**
	 * Whether the row, once this request is written, would hold a wish to join the community on Viber and no
	 * telephone ({@link #THE_VIBER_COMMUNITY_NEEDS_A_TELEPHONE}). Each of the two is what the request sends
	 * where it names it and what his own row holds where it does not, and the row is the one the session
	 * names.
	 */
	private boolean aWishIsLeftWithNoTelephone(long me, Change typed) {
		if (Boolean.FALSE.equals(typed.viberCommunity())) {
			return false;
		}

		if (typed.phone() != null && !typed.phone().isBlank()) {
			return false;
		}

		Map<String, Object> stands = db.sql("select phone, viber_community_at is not null as wish"
						+ " from competitor where id = ?")
				.param(me).query().singleRow();
		boolean wish = typed.viberCommunity() != null || Boolean.TRUE.equals(stands.get("wish"));
		boolean noPhone = typed.phone() != null || stands.get("phone") == null;

		return wish && noPhone;
	}

	/** The boxes whose contents would not fit the member's own form, oldest rule first. */
	private static List<String> boxesOverflowed(Change typed) {
		List<String> over = new ArrayList<>();

		for (String name : WHAT_THIS_ROUTE_TAKES) {
			Personal box = EACH_BOX_ON_THE_FORM.get(name);
			String value = box == null ? null : box.in().apply(typed);

			/* MEASURED OVER WHAT WOULD BE STORED, exactly as the biography is: the text is
			   stripped on the way in, so a member who ends a full box with a space is not
			   refused for a character that is thrown away before the row is written. */
			if (value != null && value.strip().length() > box.longest()) {
				over.add(name);
			}
		}

		return over;
	}

	/** The boxes that arrived empty where V7 says the portal must have something. */
	private static List<String> boxesEmptied(Change typed) {
		List<String> blank = new ArrayList<>();

		for (String name : NEVER_EMPTIED) {
			String value = EACH_BOX_ON_THE_FORM.get(name).in().apply(typed);

			if (value != null && value.isBlank()) {
				blank.add(name);
			}
		}

		return blank;
	}

	/**
	 * THE SHIRT SIZE, WHICH IS CHOSEN AND NOT TYPED, AND THE REFUSAL OF ONE THAT IS NOT A SIZE.
	 *
	 * <p>Null when there is nothing to refuse: a request that names no size, which leaves the
	 * column alone (ADL A54), or one that names one of the seven.
	 *
	 * <p><b>Two refusals and no new word, and both are words this portal already says.</b> A
	 * BLANK size is {@link #A_FIELD_IS_BLANK} naming it, which is that word's own sentence:
	 * emptied, where V8 holds the column {@code NOT NULL}. Any OTHER size the seven do not
	 * include is {@link #THE_FORM_IS_NOT_COMPLETE} naming it, because that is how the
	 * registration reads the same field - {@code RegistrationApi.whatHeFilledIn} and
	 * {@code CompetitorWriteApi.whatWasFilledIn} both count a size
	 * {@link WhatAFieldMeans#theShirtSize} does not know as a size not filled in. No screen
	 * sends either: the member's form offers the seven as a choice, so what reaches these
	 * lines is a request that went round it, and a word of its own would be a sentence no
	 * screen could draw.
	 *
	 * <p><b>Asked before the transaction opens</b>, like every refusal above it, so nothing a
	 * refused request carried is written. V8's {@code competitor_shirt_size_known} would refuse
	 * the row anyway, but as a 500 that takes the switch and the queue row down with it.
	 *
	 * <p><b>Spelt exactly and never stripped</b>, which is the registration's reading too: a
	 * size is a value out of a list rather than prose somebody typed, so a space around one is
	 * not a size.
	 */
	private static ResponseEntity<?> theSizeRefused(Change typed) {
		return notOneOf("shirtSize", typed.shirtSize(),
				size -> WhatAFieldMeans.theShirtSize(size) != null);
	}

	/**
	 * THE REFUSAL OF A VALUE THAT IS CHOSEN OUT OF A LIST AND IS NOT ON IT, for the two fields of
	 * {@link Change} that are chosen and not typed. Null when there is nothing to refuse. The reasons
	 * are written out on {@link #theSizeRefused}, and they are the same for what a profile shows of a
	 * birthday: V7 holds that column {@code NOT NULL} too, and its
	 * {@code competitor_birthday_shown_known} would answer an unknown word with a 500.
	 */
	private static ResponseEntity<?> notOneOf(String field, String value, Predicate<String> known) {
		if (value == null || known.test(value)) {
			return null;
		}

		if (value.isBlank()) {
			return ResponseEntity.badRequest().body(new NotAllowed(A_FIELD_IS_BLANK, List.of(field)));
		}

		return ResponseEntity.badRequest()
				.body(new NotComplete(THE_FORM_IS_NOT_COMPLETE, List.of(field)));
	}

	/**
	 * WHAT WAS SENT, TURNED INTO THE RECORD, OR NOTHING AT ALL.
	 *
	 * <p>The application's own {@link ObjectMapper} and not one made here, so a body is read
	 * exactly as {@code @RequestBody} would have read it - unknown fields dropped and all -
	 * and the only thing this route changed about reading it is WHEN.
	 *
	 * <p><b>Written with no condition of its own, and that is deliberate rather than
	 * terse.</b> {@code readAllBytes} answers an empty array for a request that carried
	 * nothing, and Jackson refuses empty input exactly as it refuses input it cannot parse,
	 * so a check for one would be a branch beside a road that already goes where it should.
	 *
	 * <p><b>THE TREE AND NOT THE RECORD, since 24.09.2026.</b> Two questions are asked of
	 * one body and only one of them is about a field this route takes: „did he send a date
	 * of birth" is about a name that is deliberately NOT on {@link Change}, and a record
	 * cannot be asked about a field it does not have. Read once into a tree, both questions
	 * are asked of the same bytes; read twice, a body could parse one way and not the
	 * other.
	 */
	private JsonNode read(byte[] sent) {
		try {
			return json.readTree(sent);
		}
		catch (JacksonException cannot) {
			return null;
		}
	}

	/**
	 * THE TREE TURNED INTO THE RECORD, or nothing at all.
	 *
	 * <p>Through the application's own {@link ObjectMapper}, so the conversion is the one
	 * {@code @RequestBody} would have made - unknown fields dropped and all. A body that is
	 * valid JSON but not an object at all (a number, a list, {@code null}) parses into a
	 * tree and fails here, and it is the same answer as a body that did not parse: neither
	 * carries a single value this route could act on.
	 */
	private Change typedFrom(JsonNode sent) {
		if (sent == null || !sent.isObject()) {
			return null;
		}

		try {
			return json.treeToValue(sent, Change.class);
		}
		catch (JacksonException cannot) {
			/* A field of the right NAME carrying the wrong SORT - `placeId: "Beograd"`,
			   `profileHidden: 7` - which the tree happily held and the record cannot. The
			   same answer a body nobody could parse gets, for the same reason. */
			return null;
		}
	}

	/**
	 * THE WRITING, AND IT IS ONE TRANSACTION OVER AT MOST TWO STATEMENTS.
	 *
	 * <p><b>A TEXT SENT IS WRITTEN LAST, AND IT NEVER REFUSES.</b> The update of the member's own row
	 * comes first and the queue row after it, in the same transaction, so a request that carries a
	 * name and a text either keeps both or neither. Nothing here can answer 409 for a text: it
	 * overwrites the one that waits (decision 2 at the head of this class), and the caller is
	 * handed what stands, read back out of the table.
	 *
	 * <p><b>IT IS A TEXT THAT IS QUEUED AND NOT THE FIELD.</b> A blank {@code bio} is a DELETION,
	 * and deleting is „pravo clana nad sopstvenim podatkom, ne predlog" (PDL P11, 19.09.2026), so
	 * nothing is queued for it and the text that waits is not touched by it.
	 *
	 * <p><b>THE BOUNDARY THAT FOLLOWS AND IS NOT INVENTED AWAY:</b> deleting what stands does
	 * NOT withdraw a text that is waiting. Nothing decided that it should - the deletion of
	 * 19.09.2026 is about what STANDS, and the overwrite of 18.10.2026 about what WAITS - and a
	 * member whose waiting text is later approved gets words back on a profile he had cleared.
	 * That is what the two decisions say read together; it is written here rather than quietly
	 * patched, because patching it would be this route deciding what withdrawal means.
	 *
	 * <p><b>THE SWITCH AND THE DELETION ARE ONE STATEMENT, AND THAT IS THE ANSWER TO „TOGETHER
	 * OR NOT AT ALL" RATHER THAN A CASE.</b> Both are immediate and both are columns of
	 * {@code competitor}, so they are written by a single {@code update} and there is no
	 * moment at which one could have happened and the other not. {@code coalesce} carries
	 * ADL A54's own sentence into the statement itself: a parameter that is null leaves the
	 * column exactly as it was.
	 *
	 * <p><b>What that costs, said plainly:</b> there is no lever by which a case could make
	 * half of it fail, because nothing about a boolean or an empty string can be refused by
	 * {@code competitor}'s constraints - measured against V7, which bounds the member number,
	 * the names, the gender, the basis, the birthday choice, the referral code and the town,
	 * and says nothing about these two columns. So the claim rests on there being ONE
	 * statement. What the transaction still holds, and what {@code
	 * TheSwitchAndTheTextAreOneThingTest} measures, is this statement together with the queue
	 * row, where a lever does exist.
	 */
	private ResponseEntity<?> write(long me, long account, Change typed, TownNamed.Town town,
			TransactionStatus committing) {

		/* HIS ACCOUNT IS HELD FIRST AND HIS ROW SECOND, the order every deletion of a member keeps
		   (`MeLeavingApi`, `CompetitorWriteApi.delete`, and `MemberDataWriteApi.write`, which says it as:
		   „HIS ACCOUNT IS HELD FIRST AND HIS ROW SECOND, the order every deletion of a member keeps").
		   This route took his row first, by the `update competitor` below, and a request that moves his
		   country and so changes the money he is billed in then writes a line of his book naming his own
		   account (`ACountryMovesTheMoney.after`, `balance_entry_recorded_by_fk`), which takes `FOR KEY
		   SHARE` on the account. A deletion that held the account and waited for his row, and this
		   request that held his row and waited for the account, were thrown out by PostgreSQL as a
		   deadlock (measured, `AMeCorrectionAndHisDeletionAtOnceTest`).

		   `for no key update` AND NOT `for update`, the difference `MemberDataWriteApi.write` draws at
		   length: it still stops every deletion, which holds the account `for update`, and does not stop
		   the `FOR KEY SHARE` that every line naming the account takes. No row means the account was
		   deleted while this waited, and the route answers as for an account with no member. */
		if (db.sql("select id from account where id = ? for no key update").param(account)
				.query(Long.class).list().isEmpty()) {

			return null;
		}

		/* THE WISH AND THE TELEPHONE ARE READ UNDER THAT HOLD, which the administration's correction of him takes too
		   (`MemberDataWriteApi.write`). Read before it, a telephone the administration was just taking out still stood,
		   and `competitor_viber_community_needs_a_phone` (V106) refused the row with a 500. Nothing is written yet. */
		if (aWishIsLeftWithNoTelephone(me, typed)) {
			return ResponseEntity.badRequest()
					.body(new NotAllowed(THE_VIBER_COMMUNITY_NEEDS_A_TELEPHONE, List.of("phone")));
		}

		boolean removing = typed.bio() != null && typed.bio().isBlank();

		/* THE PHONE IS THE ONE FIELD WHOSE „NOT SENT" AND WHOSE VALUE ARE BOTH NULL, so it
		   cannot ride on `coalesce` the way the rest do: the parameter that would mean
		   „leave it alone" is the same parameter that means „he has none". What tells them
		   apart is a second value that is not the phone at all. */
		boolean phoneNamed = typed.phone() != null;
		String phone = phoneNamed && typed.phone().isBlank() ? null : strippedOrNull(typed.phone());

		if (typed.profileHidden() != null || removing || phoneNamed || town != null
				|| typed.firstName() != null || typed.lastName() != null
				|| typed.address() != null || typed.shirtSize() != null
				|| typed.viberCommunity() != null || typed.birthdayShown() != null) {

			/* THE MEMBER THE SESSION NAMES AND NOBODY ELSE. `me` came from
			   `MemberOfAccount`, which read `account.competitor_id` off the signed in
			   account; nothing the caller sent reaches this line.

			   The casts are written out rather than left to inference: a null parameter
			   arrives with no type of its own, and `coalesce` is the one place on this
			   statement where nothing else would say what it should be.

			   ONE STATEMENT AND NOT SIX, which is what the head of this class means by „the
			   switch and a DELETION are one statement, so nothing can come between them".
			   Since 24.09.2026 that sentence covers the personal fields too: a request that
			   moves a member's address and his town either moves both or moves neither, and
			   there is no moment at which a row could carry half of what he sent.

			   AND THE TOWN IS THREE COLUMNS UNDER ONE CONDITION rather than three
			   `coalesce`s, because V7 binds them to each other - see `TownNamed`. Written
			   separately, a member who typed a town and then chose one out of the codebook
			   would leave `city` standing beside a `place_id` and the row would be refused
			   by `competitor_town_is_from_the_codebook_or_typed`, which is a 500 where he
			   should have been told something. */
			/* WHICH MONEY HE IS BILLED IN BEFORE THE ROW MOVES, because afterwards there is
			   nothing left to compare with. Read only when a town is actually being written: the
			   request that merely renames him cannot change his country, and asking otherwise would
			   be a statement on every edit of a profile form. */
			Currency was = town == null ? null : money.before(me);

			db.sql("update competitor set bio = coalesce(cast(? as text), bio),"
							+ " profile_hidden = coalesce(cast(? as boolean), profile_hidden),"
							+ " first_name = coalesce(cast(? as text), first_name),"
							+ " last_name = coalesce(cast(? as text), last_name),"
							+ " address = coalesce(cast(? as text), address),"
							+ " shirt_size = coalesce(cast(? as text), shirt_size),"
							+ " phone = case when cast(? as boolean) then cast(? as text)"
							+ "   else phone end,"
							+ " place_id = case when cast(? as boolean) then cast(? as bigint)"
							+ "   else place_id end,"
							+ " city = case when cast(? as boolean) then cast(? as text)"
							+ "   else city end,"
							+ " country_id = case when cast(? as boolean) then cast(? as bigint)"
							+ "   else country_id end,"
							/* THE WISH, WITH THE MOMENT IT WAS FIRST GIVEN KEPT while he keeps it: ticking a box
							   already ticked is not a new wish. Taken back, it is NULL (V106). */
							+ " viber_community_at = case when cast(? as boolean) is null then viber_community_at"
							+ "   when cast(? as boolean) then coalesce(viber_community_at, now())"
							+ "   else null end,"
							+ " birthday_shown = coalesce(cast(? as text), birthday_shown)"
							+ " where id = ?")
					.params(removing ? "" : null, typed.profileHidden(),
							strippedOrNull(typed.firstName()), strippedOrNull(typed.lastName()),
							strippedOrNull(typed.address()), typed.shirtSize(),
							phoneNamed, phone,
							town != null, town == null ? null : town.placeKey(),
							town != null, town == null ? null : town.city(),
							town != null, town == null ? null : town.countryId(),
							typed.viberCommunity(), typed.viberCommunity(),
							typed.birthdayShown(),
							me)
					.update();

			/* AND IF THE MONEY HE IS BILLED IN HAS CHANGED, HIS BALANCE IS RESTATED IN THE NEW ONE, and
			   the book names him as the one who did it. `ACountryMovesTheMoney` holds the owner's
			   sentences and the three states, because since 22.10.2026 a second route writes a
			   member's country (`MemberDataWriteApi`) and both have to do the same thing. */
			if (was != null) {
				money.after(me, was, account);
			}
		}

		/* THE TEXT, LAST: it overwrites the one that waits or opens a row if none does (`queued`). */
		if (typed.bio() != null && !removing) {
			queued(me, typed.bio().strip());
		}

		return ResponseEntity.ok(whatStandsFor(me));
	}

	/**
	 * What is stored for a box somebody filled in, and nothing for one he did not touch.
	 *
	 * <p>Stripped for the same reason the biography is: the box the member types into keeps
	 * whatever spaces he left around his name, and the portal draws what it stored.
	 */
	private static String strippedOrNull(String value) {
		return value == null ? null : value.strip();
	}

	/**
	 * THE ROW THAT CARRIES THE TEXT TO WHOEVER DECIDES IT.
	 *
	 * <p><b>The subject is the MEMBER'S name and comes out of his own row, which is not the
	 * same value as the name on the account.</b> V9 makes {@code subject} NOT NULL because
	 * it „carries the name in every case", and the case that makes the two differ is an
	 * ordinary one rather than a curiosity: PDL P21 says a member under sixteen has his
	 * account held by a parent - „Za takmicare ispod 16 godina podatke unosi roditelj...
	 * Roditelj odrzava nalog dok dete ne napuni 16" - so {@code account.first_name} is the
	 * parent's and {@code competitor.first_name} is the child's. The card a moderator reads
	 * is about the child's profile, so it carries the child's name. Written as one
	 * statement with the name selected out of {@code competitor}, there is no Java variable
	 * in between for the other value to arrive in, and the fixture that measures it gives
	 * the account and the member different names.
	 *
	 * <p><b>Everything else about the row is the schema's.</b> {@code state} is
	 * {@code waiting} by V9's default, {@code raised_at} is V9's {@code now()} - a moment
	 * read off this server would be a second home for what time it is - and
	 * {@code right_code} is generated from the tab, so the row cannot stand where nobody
	 * may moderate it. {@code photo_id} is left null, which is this route saying it brings
	 * no picture; see decision 2 at the head of this class for what that null also does.
	 *
	 * <p><b>AND IT MEETS V53 WITH {@code on conflict ... do update}, SO ONE STATEMENT IS EVERY CASE.</b>
	 * {@code verification_one_text_waits_per_member} holds one waiting text per member. A member
	 * with none gets a row; a member with one gets the words (and the subject, which is his name as
	 * it is now) written over on THE ROW THAT IS THERE, so the row keeps its key, its
	 * {@code raised_at} - his place in the queue, V9 orders by it - and any hold a moderator has on it
	 * (V28's lock points at the row, not at the words). The owner accepted that a moderator's text
	 * changes under his hand (PDL P11, 18.10.2026); a row deleted and opened again would instead
	 * VANISH from under the moderator and take the hold with it, which no decision describes.
	 * Two requests at once cannot make two rows, because the second meets the first's row, and
	 * a decision that lands in between leaves the row out of the index's condition, so the write
	 * opens a fresh row beside the decided one, which is the right answer for a text sent after
	 * its predecessor was decided. The conflict is named by its column and the index's own
	 * condition, which is how PostgreSQL is told which index is meant, so a refusal by any OTHER
	 * key stays a fault. The precedent is {@code CompetitorWriteApi.accountFor}, which meets the
	 * address index the same way and reads the row back with {@code returning}.
	 *
	 * @return the key of the row the words are in now
	 */
	private long queued(long me, String text) {
		return db.sql("insert into verification (queue, competitor_id, subject, body)"
						+ " select ?, c.id, c.first_name || ' ' || c.last_name, ?"
						+ " from competitor c where c.id = ?"
						+ " on conflict (competitor_id)"
						+ " where queue = 'profiles' and state = 'waiting' and photo_id is null"
						+ " do update set body = excluded.body, subject = excluded.subject"
						+ " returning id")
				.params(THE_PROFILES_TAB, text, me)
				.query(Long.class)
				.single();
	}

	/**
	 * THIS MEMBER'S TEXT STANDING IN THE QUEUE UNDECIDED, OR NOTHING.
	 *
	 * <p>The {@code waiting} this route answers with, read out of the table after the writing.
	 * The clause is {@link #A_TEXT_THAT_WAITS}, shared with {@link MeApi}, which reads the words
	 * of the same row: two queries with the clause written out would be two ways of arriving at one
	 * fact, free to disagree the day one of them was edited - which is {@link VerificationApi}'s own
	 * reason for reading „may he" off one list.
	 *
	 * <p><b>{@code state = 'waiting'} and not merely „a row in this tab".</b> A text that
	 * has been decided, approved or refused alike, stands in the table for ever (V9, ADL
	 * A42) and must not stop the member sending another: being refused and sending a new
	 * one is the whole errand the owner asked for on 15.08.2026.
	 *
	 * <p><b>{@code photo_id is null}</b>, which is the schema's own mark for „this item
	 * brings no picture" - see decision 2 at the head of this class, where the boundary is
	 * written out.
	 *
	 * <p><b>Oldest first with the key last, and {@code limit 1}.</b> V9 indexes the queue
	 * that way and {@link VerificationApi} reads it that way. Since V53 the table itself cannot
	 * hold two waiting texts of one member, but the order stays, so the answer never depends on
	 * the order the table happens to hold rows in.
	 *
	 * <p><b>The same condition as {@code verification_one_text_waits_per_member}, word for
	 * word</b>, and the two are held to each other by behaviour rather than by a comparison of
	 * strings: a condition here narrower than the index's would make {@link #queued} overwrite a
	 * row this question never saw, and one wider would report a text the index does not hold, and
	 * each of those has its case in {@code MeWriteApiTest}.
	 */
	private Optional<Long> theTextThatWaits(long me) {
		return db.sql("select v.id from verification v where v.competitor_id = ? and "
						+ A_TEXT_THAT_WAITS + " order by v.raised_at, v.id limit 1")
				.param(me)
				.query(Long.class)
				.optional();
	}

	/**
	 * WHAT IS TRUE ABOUT THIS MEMBER NOW, off the row and never off the request.
	 *
	 * <p>{@link TeamWriteApi} reads its answer back out of the row it wrote for the same
	 * reason, and {@link RegistrationApi} reads the address back off the account it made:
	 * handed back off the request, an answer agrees with the table on every request that
	 * worked and is a claim about nothing.
	 *
	 * <p><b>The two questions are asked one after the other and not one inside the other.</b>
	 * The first draft called {@link #theTextThatWaits} from inside the {@code RowMapper},
	 * which issues a second statement while the first {@code ResultSet} is still open. It
	 * worked - this is always inside a transaction and PgJDBC buffers a whole result by
	 * default - but both of those are conditions somebody else may change without ever
	 * reading this line, and neither is written down anywhere as a promise to this class.
	 * Read out first, the answer depends on nothing but the two values.
	 */
	private Changed whatStandsFor(long me) {
		/* THE TOWN COMES BACK THE WAY IT WENT IN, which is two joins rather than the two
		   keys the row holds. `place_id` and `country_id` are this database's own keys and
		   mean nothing to a caller; what a screen can draw again, and what the member sent,
		   is the codebook's `geonames_id` and the country's code. Answered as the keys, this
		   record would be the one place in the portal where a member's own row hands back a
		   number he could not have sent. */
		Standing standing = db.sql("select c.bio, c.profile_hidden, c.first_name, c.last_name,"
						+ " c.address, c.phone, p.geonames_id, coalesce(p.name, c.city), coalesce(pk.code, k.code), c.shirt_size,"
						+ " c.viber_community_at is not null, c.birthday_shown"
						+ " from competitor c"
						+ " left join place p on p.id = c.place_id"
						+ " left join country k on k.id = c.country_id"
						+ " left join country pk on pk.id = p.country_id"
						+ " where c.id = ?")
				.param(me)
				.query((row, one) -> new Standing(row.getString(1), row.getBoolean(2),
						row.getString(3), row.getString(4), row.getString(5), row.getString(6),
						(Long) row.getObject(7), row.getString(8), row.getString(9),
						row.getString(10), row.getBoolean(11), row.getString(12)))
				.single();

		return new Changed(standing.bio(), standing.profileHidden(),
				theTextThatWaits(me).orElse(null), standing.firstName(), standing.lastName(),
				standing.address(), standing.phone(), standing.placeId(), standing.city(),
				standing.country(), standing.shirtSize(), standing.viberCommunity(),
				standing.birthdayShown());
	}

	/** The member's own columns, before the queue is asked about anything. */
	private record Standing(String bio, boolean profileHidden, String firstName, String lastName,
			String address, String phone, Long placeId, String city, String country,
			String shirtSize, boolean viberCommunity, String birthdayShown) {
	}

	/**
	 * THE ANSWER FOR AN ACCOUNT THIS ADDRESS IS NOT FOR, which carries nothing at all.
	 *
	 * <p><b>It is {@code sendError} and not a {@link ResponseEntity}, and the reason changed
	 * on 19.09.2026 along with the rest of this refusal.</b> {@link TeamWriteApi} builds its
	 * own 404 and says why it may: {@code /api/teams} is open for reading, answers a visitor
	 * 200, and says through {@code OPTIONS} that a write lives there, so „there is nothing
	 * left for the shape of this 404 to hide". Here there is. A status on the response comes
	 * back with {@code Content-Length: 0} while an address mapping nothing comes back longer
	 * and chunked, and what that difference would tell a member-less account is precisely
	 * what the line above stops him learning from the status: that a WRITE lives at an
	 * address the portal never offered him. {@link InboxWriteApi} came to the same answer on
	 * the same week.
	 *
	 * <p><b>AND A CASE ON THIS BRANCH DOES FALL WHEN THIS LINE IS TURNED INTO
	 * {@code setStatus}</b> (found on review: the paragraph used to claim none could, and
	 * that held only until the case below grew to cover this address). {@code RightsOverRealHttpTest}
	 * asks {@code PUT /api/me} of a real socket, byte for byte against its twin, in
	 * {@code aResourceWithNoMemberBehindTheAccountAnswersLikeAnAddressThatIsNotThere}, and the
	 * swap measures 367 against 225 - the same two numbers on two separate runs. MockMvc could
	 * never have shown this: it runs no ERROR dispatch at all, so a status and a
	 * {@code sendError} look alike to it, but a real socket does not agree, because
	 * {@code sendError} runs the container's ERROR dispatch and a status written onto the
	 * response does not. Both the STATUS and the SHAPE of this refusal are measured on this
	 * branch; neither is argued.
	 *
	 * <p>Returning {@code null} afterwards is how {@link InboxApi} says the same thing: the
	 * error has been committed and there is no body left to write.
	 */
	private static ResponseEntity<?> away(HttpServletResponse response) throws IOException {
		response.sendError(HttpStatus.NOT_FOUND.value());
		return null;
	}

	private static ResponseEntity<?> no(HttpStatus status, String reason) {
		return ResponseEntity.status(status).body(new Refused(reason));
	}
}
