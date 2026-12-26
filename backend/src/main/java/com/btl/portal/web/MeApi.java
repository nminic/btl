package com.btl.portal.web;

import com.btl.portal.domain.category.Category;
import com.btl.portal.domain.mail.MailLanguage;
import com.btl.portal.domain.season.SeasonClock;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.ZonedDateTime;
import java.util.List;
import org.springframework.web.server.ResponseStatusException;

/**
 * WHO THE PORTAL THINKS IS ASKING, AND WHAT IT HAS ON HIM, said back to whoever
 * asked.
 *
 * <p>The single page application has to know this before it draws anything: what
 * a visitor sees, what a member sees and what an administrator sees are three
 * different pages, and until now the answer lived in a browser tab and was lost
 * on every refresh.
 *
 * <p><b>It is behind the same rule as everything else, which is the point.</b>
 * Nobody signed in is answered 401 by the chain, not an empty body saying so:
 * an endpoint that answered "you are nobody" with 200 would be one more place
 * deciding what being signed in means, and the day it disagreed with the chain
 * the portal would show a member a page the server then refuses to fill.
 *
 * <p><b>AND SINCE 20.09.2026 IT CARRIES A MEMBER NUMBER, which is the sentence
 * this class used to spend four paragraphs refusing.</b> The refusal was never
 * about the number being unreachable - V23 gave {@code account} a
 * {@code competitor_id} on 14.09.2026 - but about nothing having asked for it:
 * "a field this record carries is a field every screen may read, and each one
 * added is a promise about what the portal answers before anybody has said which
 * screen needs it." Something has now asked. {@code frontend/src/data/client.ts}
 * measured on 20.09.2026 that what stops {@code /mock} being switched off is
 * FIELDS rather than shapes, and P-javno (ADL, 13.09.2026) puts every one of them
 * „iza resursa koji zna ko pita". This is that resource for the caller's own
 * record, and {@link CompetitorApi} is it for what the league publishes.
 *
 * <p><b>The other half of that old refusal is answered by the shape rather than
 * by an argument.</b> It said a member number here „would be null for a real
 * signed in administrator, and every screen reading it would need the branch
 * whether it wanted one or not". True, and that is why nothing here is null: an
 * account that races for nobody is answered with NO {@code member} key at all,
 * and a member who has not been given a number yet is answered with the key
 * {@code member} and no {@code memberNumber} inside it. The precedent is
 * {@link CompetitorApi}'s own, written for the same reason five days ago: a field
 * „ABSENT - not null ... A field that is null for a stranger and null for a
 * visitor says the same thing twice and tells the two apart nowhere."
 *
 * <p><b>WHY THE NUMBER MAY BE MISSING FROM A REAL MEMBER, which is a decision and
 * not a gap.</b> ADL A44, owner, 11.09.2026: „`member_number` postaje neobavezan
 * na `competitor`. Osoba je `competitor` od registracije, a clan postaje kad
 * dobije broj", and the cost he took with it: „svaki upit koji racuna da broj
 * postoji mora da kaze `member_number is not null`". This route does not compute
 * on the number, it answers with it, so what it owes A44 is the absence rather
 * than a filter - and a case says so.
 *
 * <p><b>AND IT ANSWERS A MEMBER WHOSE FEE HAS LAPSED, which is the whole of why
 * this is a second resource and not four more fields on the first one.</b>
 * {@link CompetitorApi} leaves such a member off its list entirely - owner,
 * 13.09.2026, asked which shape PDL P11 takes on the server - and named the
 * consequence as owed rather than solved: the profile and the historical tables
 * of a member whose fee has lapsed need a resource that knows them. Two resources
 * know him now, each for what is its own, and between them they are what that
 * sentence asked for: this one answers him the page of his own profile (below,
 * since 10.10.2026), and {@code GET /api/results} carries his name on the results
 * of the seasons he was a member in. Neither is {@link CompetitorApi}, which stays
 * the members whose fee is standing.
 *
 * <p><b>AND SINCE 11.10.2026 IT SAYS WHETHER HIS FEE STANDS, which is the one thing the
 * paragraph above could not say.</b> It answered the member whose fee has lapsed with the very
 * names a standing member gets, so a screen could not tell the two apart, and two decisions that
 * treat them differently could not be carried out on the screens that draw their forms: PDL P8,
 * the entry „Šta sme neplaćen član" (10.10.2026) and its addition of 11.10.2026, by which a
 * member whose fee has lapsed is answered 404 on {@code PUT /api/me} and
 * {@code PUT /api/me/password} while one who never paid is not. The flag is
 * {@link AMemberIsActive}, the condition every other door asks, and it rides on the record beside
 * the basis. Nothing is decided here about what to SHOW; this only says a fact that is his own.
 *
 * <p><b>AND THREE FIELDS THAT ARE HIS OWN BUSINESS AND NOBODY ELSE'S, each here
 * because a decision or a measurement put it here.</b> Two of them were refused on
 * 20.09.2026 and both refusals are gone for different reasons: the first was
 * settled by the owner, the second was MEASURED AND FOUND FALSE.
 *
 * <ul>
 * <li><b>The basis his membership is held on.</b> Owner, 20.09.2026, asked outright
 * with three outcomes offered and one chosen: „Clan vidi SVOJ osnov clanstva; tudji
 * ne vidi niko osim administracije." PDL P8 of 28.07.2026 - „Osnov clanstva se
 * nikad ne prikazuje javno. Ni na profilu, ni u tabelama, nigde" - is about
 * SOMEBODY ELSE'S basis, and the owner's reason for saying so is that a man who is
 * not being charged has to know it, „inace ne razume zasto mu portal ne trazi
 * uplatu". That also settles what stood against P8 as a measurement rather than a
 * decision, PDL of 06.09.2026: „`membershipBasis` nosi oslobodjenje od clanarine, i
 * clanu i administraciji." <b>Somebody else's basis still leaves nowhere</b>, and
 * what holds that is the shape rather than this paragraph: the query below reads
 * one row and the row is his.</li>
 * <li><b>His referral code, and the count of who he has brought in.</b> These were
 * left out with the sentence „ANSWERED ALREADY, by {@link CompetitorApi}, on the
 * caller's own row", and that sentence does not survive a probe. That route
 * computed both inside a query that ends on whether he is active, so a member whose
 * fee has lapsed is not among its rows at all and his row never reached the
 * {@code case} that would have filled them in: signed in with his own cookie he
 * asked {@code /api/competitors} and got back neither field, while an active member
 * got both. He is exactly the person V24 section 6 promises them to - „a koji vam
 * stoji ispisan na vasoj strani 'Moja clanarina', uz sam link" - and that page is
 * where he goes to renew. It is also the case this class makes for itself two
 * paragraphs up: this route exists BECAUSE {@link CompetitorApi} leaves him off.
 * <b>The owner read that measurement and took the other door away</b> (PDL P26a,
 * 25.09.2026), so this is not one of two answers any more but the only one.</li>
 * </ul>
 *
 * <p><b>AND THAT BOUNDARY IS CLOSED AS OF 25.09.2026: those two facts have ONE home
 * and it is this one.</b> It was written here on 21.09.2026 as two homes waiting for
 * a decision - „which door keeps the fact ... wants the owner's word on whether a
 * public list is the place for a member's private link at all". The owner gave it
 * (PDL P26a): the link „se sklanja sa javne liste takmicara" and stays only on „Moja
 * clanarina". {@link CompetitorApi} answers neither field to anybody any more, and
 * the case that held the two doors together went with the second door rather than
 * being loosened - measured first, three mutations, before it was touched.
 *
 * <p><b>What the counting clause is now, said because it used to be said the other
 * way.</b> It was „{@link CompetitorApi}'s word for word", which was the cheapest
 * thing that stopped two homes drifting. There is no second clause to agree with;
 * this is the clause. What holds it is behaviour rather than a twin:
 * {@code andHowManyHeBroughtInWhoseFeeStands} arranges the fixture so that every
 * wrong way of counting answers a different number, and
 * {@code aMemberWhoseFeeHasLapsedIsStillHandedHisOwnRecord} asks the same of the one
 * member the other door could never reach. Measured 25.09.2026: dropping
 * {@code and brought.active} from this clause fails both, independently of the case
 * that compared the doors.
 *
 * <p><b>AND SINCE 10.10.2026 IT CARRIES THE RECORD HIS OWN PROFILE IS DRAWN FROM, which is
 * the half of the debt the paragraph about a lapsed fee names that is the member's own.</b>
 * The other half, his name in the tables of the seasons he was a member in, rides on the
 * results ({@code GET /api/results}); this route answers the page, and answers it to him
 * alone. The owner said what that profile is for (PDL P8, 25.09.2026, „Treba da moze da
 * otvori svoj profil dokle god postoji"), and a profile cannot be drawn from seven facts about
 * a fee: it is headed by a name and stands on a town, a category, a biography and a portrait,
 * none of which reached a member who is on no row of the public list.
 *
 * <p><b>The names are {@link CompetitorApi.Competitor}'s, for the same facts, on purpose</b>,
 * so that the portal reads one vocabulary for a member whichever door answered him. What
 * keeps the two from drifting is not a shared query - the precedent above is to write the
 * clause where it is read - but a case that asks both doors about the same member and
 * compares every name they share ({@code MeApiTest.theTwoDoorsAnswerTheSameMemberFieldForField}).
 *
 * <p><b>NOTHING IS WITHHELD FROM HIM, and that is the one place the two doors differ on
 * purpose.</b> {@link CompetitorApi} holds a hidden profile's biography, portrait and link to
 * its team back from a reader who is neither an active member nor the administration (PDL P23,
 * 03.10.2026, „Skrivanje deluje prema svakome ko nije aktivan član ni administracija, nikad
 * prema aktivnom članu"), and a member whose fee has lapsed is such a reader of everybody's
 * page. He is not one of his own: the record of the decision gives the reason in as many
 * words (the record's sentence, not the owner's) - when a member looks at himself nothing about
 * himself is hidden from him. So there is no {@code THE_PROFILE_IS_OPEN_TO_THE_CALLER} in
 * this query, and {@code MeApiTest.aMemberWhoseFeeHasLapsedAndHidesHisProfileIsHandedAllOfIt}
 * refuses the one carried in.
 *
 * <p><b>A BOUNDARY THE OWNER LEFT WHERE IT IS: THE BYTES OF A HIDDEN PORTRAIT.</b>
 * {@code photo} is the address of his own approved portrait, answered to him whatever his
 * profile says. Whether the bytes behind that address are served to him is {@link PhotoApi}'s
 * question, and it refuses them to a reader who is neither an active member nor the
 * administration - his own included, when his fee has lapsed AND his profile is hidden. The
 * owner was asked what that member should see of his own portrait and chose to leave it: the
 * profile is drawn and the portrait does not load, which in Chrome is a circle of his colour
 * with a small broken-picture mark in it. So this answers the address and leaves the bytes
 * where they are; it is named here so that the next reader meets a boundary and not a fault.
 *
 * <p><b>AND SINCE 18.10.2026 IT CARRIES HIS POSTAL ADDRESS AND HIS TELEPHONE, which were stored
 * and never served by any route.</b> The owner typed both on QA, pressed save, was told it was
 * saved, refreshed the page and found both boxes empty (his report of 18.10.2026: „Upravo sam
 * uneo u svom profilu adresu za slanje i telefon, sacuvao, pokazalo mi je da je sacuvano, a
 * onda sam refreshovao stranu i ta polja su ponovo bila prazna"). The write was never the
 * fault: {@code MeWriteApi} has written both columns since 24.09.2026 (PDL P28b, 1: „Licni
 * podaci (adresa, telefon, ime, prezime) stupaju odmah"). Nothing READ them, so the screen
 * opened its two boxes empty by construction and said so beside them. Both are the caller's
 * own and nobody else's, by the shape of the query (one row, and the row is his), exactly as the
 * basis and the referral code are, and PDL's „Uvek privatno: mejl, telefon i adresa" is about
 * what OTHER readers are shown: {@link CompetitorApi} still answers neither, to anybody. That
 * reading of the entry, that a member may be handed his own, is this record's and not the
 * owner's sentence.
 *
 * <p><b>AND SINCE 18.10.2026 IT CARRIES THE TEXT OF HIS THAT WAITS FOR A MODERATOR, so a refresh
 * does not make it disappear.</b> PDL P11, the owner, 18.10.2026: „Dok tekst o sebi čeka odobrenje,
 * član ga vidi u Podešavanjima sa oznakom da čeka i može da ga ispravi pre odluke; na profilu se do
 * odobrenja vidi stari, odobren tekst." Until then nothing served it on a read: a member who sent a
 * text and came back found his box holding the OLD words and no sign that anything was with a
 * moderator. It is {@code bioWaiting}, his own and nobody else's by the shape of the query (one row,
 * and the row is his), and it is NOT {@code bio}: {@code bio} stays the approved words that stand on
 * the profile, which is the other half of the same sentence. Absent when nothing of his waits, as a
 * telephone is absent for a member with none.
 *
 * <p><b>A BOUNDARY, WRITTEN DOWN BECAUSE IT IS REAL AND NOT BECAUSE IT IS
 * COMFORTABLE: no pattern over the English above measures anything.</b> What the
 * cases hold is the thing the prose is about - that the basis answered is the
 * caller's own and the other word in the schema is not it, that the code answered
 * is his and no other code in the database is anywhere in the answer, and that the
 * three shapes an account can have are three different answers. Prose has no guard
 * and cannot be given one that converges; a pattern over English has to be right
 * about sentences nobody has written yet.
 */
@RestController
class MeApi {

	/**
	 * WHERE A PICTURE IS ASKED FOR, and the name that follows is its digest.
	 *
	 * <p>The same text {@link PhotoApi} maps, kept as a literal here as {@link CompetitorApi},
	 * {@link TeamApi} and {@link MePhotoApi} keep one each, for the reason they write out: a
	 * constant copied is only ever as good as what proves it equal, and what proves it is
	 * {@code MeApiTest.thePortraitIsTheAddressOfHisOwnPicture}, which hands the address this
	 * builds back to the dispatcher and requires it to arrive at {@link PhotoApi}.
	 */
	private static final String A_PICTURE_IS_ASKED_FOR_AT = "/api/photos/";

	private final JdbcClient db;

	private final MemberOfAccount memberOfAccount;

	private final Clock clock;

	private final CategoryOfASeason categories;

	private final LeavingBeforeBecomingAMember leaving;

	/** Whether the member asking is on the server's list of testers (PDL P9, 21.11.2026), which opens
	 *  2026 in {@code seasonsOpenForAReport} for him alone until 1 January 2027. */
	private final ReportTesters testers;
	private final WhatHeMayDo mayHe;

	private final GoogleSettings google;

	MeApi(JdbcClient db, MemberOfAccount memberOfAccount, Clock clock, CategoryOfASeason categories,
			LeavingBeforeBecomingAMember leaving, ReportTesters testers, WhatHeMayDo mayHe, GoogleSettings google) {
		this.google = google;
		this.db = db;
		this.memberOfAccount = memberOfAccount;
		this.clock = clock;
		this.categories = categories;
		this.leaving = leaving;
		this.testers = testers;
		this.mayHe = mayHe;
	}

	/**
	 * What the portal knows about whoever is asking.
	 *
	 * @param member the caller's own record, or ABSENT when the account races for
	 *               nobody. Absent rather than null, and rather than an object of
	 *               nulls: „I have no record" and „my record is empty" are two
	 *               different facts and a reader has to be able to tell them apart
	 * @param mailLanguage the language the ACCOUNT's mail is written in, {@code sr} or {@code en}
	 *               (V59), which the screen that changes it starts from. On the account and not
	 *               in {@code member}, because it is the account's setting and every account has
	 *               one, a moderator who does not race included (PDL, „Odgovori vlasnika
	 *               17.10.2026, jezik pošte": „Jezik pošte sme da promeni svako ko ima nalog")
	 * @param seasonsOpenForAReport the seasons a run may be reported for at this moment, oldest first,
	 *               and possibly none: the year he is in, and from 1 January 00:00 until 10:00 the year
	 *               just ended too, and never a year before 2027 (PDL P9, owner, 19.10.2026, „Član
	 *               prijavljuje samo rezultate aktuelne sezone" and „Pre 2027 forma i predlozi ne nude
	 *               ništa"). The member's form offers events and races of these seasons and no other, and
	 *               reads them from here because the window has one home,
	 *               {@code SeasonClock.seasonsOpenForAReport}, and the portal's own clock knows only a
	 *               day. The moderator's screen „Unos rezultata za događaj” read them too from
	 *               20.10.2026 („NE NUDE SE STARIJI DOGAĐAJI VAN TEKUĆE SEZONE!") until the owner's
	 *               decision of 21.10.2026 that it takes any year up to today; it reads them no more. <b>On the account and not in
	 *               {@code member}</b>, for the reason {@code mailLanguage} gives: a moderator who does
	 *               not race has no {@code member} and still enters results. Until 20.10.2026 it was
	 *               in {@code member}, and the move leaves no copy there (one served home)
	 * @param mayLeave whether he may delete his own account himself, which is {@link
	 *               LeavingBeforeBecomingAMember} and nothing else: the one question {@code DELETE /api/me}
	 *               asks again under its holds, so the screen draws „Obriši nalog" only to whom the route
	 *               would let through (the owner, 20.11.2026). On the account and not in {@code member},
	 *               for the reason {@code mailLanguage} gives, and {@code false} for an account that races
	 *               for nobody: it has no member to delete
	 * @param rights the boxes the superadmin has ticked for him, as {@code admin_right.code} spells
	 *               them, when his role is given its rights one box at a time (a moderator), and ABSENT
	 *               for every other role. Owner, PDL 06.12.2026: „Moderator koji se prijavi radi na
	 *               ekranu po svojim pravima: nov inkrement uvodi rutu koja prijavljenom moderatoru
	 *               vraća njegova prava, pa meni i vrata Administracije rade po njima." Read through
	 *               {@link WhatHeMayDo#givenOneByOne}, the very statements every door asks, so the
	 *               screen and the server read one fact from one home. Empty is a moderator with nothing
	 *               ticked; absent is the superadmin, who holds everything with no tick, and a member,
	 *               who holds nothing whatever is ticked, so neither is answered anything they were not
	 *               answered before. Only his own: the statement is asked of the account of the cookie
	 *               and of nothing in the request
	 * @param googleCalendarOffered whether this server has the settings of Google ({@link GoogleSettings#areSet}), said here
	 *               too so that a screen whose read of the calendar failed knows whether there is anything it failed to read
	 */
	record WhoIAm(String role, long account,
			@JsonInclude(JsonInclude.Include.NON_NULL) MyOwnRecord member, String mailLanguage,
			List<Integer> seasonsOpenForAReport, boolean mayLeave, boolean googleCalendarOffered,
			@JsonInclude(JsonInclude.Include.NON_NULL) List<String> rights) {
	}

	/**
	 * THE CALLER'S OWN RECORD, and only what is his own to see about himself.
	 *
	 * <p>Four of the first seven are facts section 3 of the privacy policy makes public about everybody, so a
	 * member whose fee is standing can read them elsewhere. <b>THE OTHER THREE LEAVE THE
	 * SERVER THROUGH THIS ROUTE AND NO OTHER</b>: the basis his membership is held on,
	 * here since 20.09.2026 on the owner's word, and his referral link and his count of
	 * whom he brought in, which became this route's alone on 25.09.2026 (PDL P26a).
	 * <b>That sentence read „two more {@link CompetitorApi} hands the caller on his own
	 * row" until that day</b>, and it is corrected rather than deleted because what
	 * changed is a fact about the portal and not a wording. What this route adds is
	 * therefore no longer only ADDRESSING for two of them: the caller no
	 * longer has to find himself in a public list by a number his browser remembered,
	 * which is a lookup that answers nothing at all for the three people it matters
	 * most to - the moderator who is on no list, the registered person who has no
	 * number to look up by, and the member whose fee has lapsed and who is therefore
	 * off the list altogether. The last of those three is why the three below are here
	 * rather than left to the other door.
	 *
	 * @param memberNumber ABSENT for a person who has registered and has not been
	 *                     given one (ADL A44, owner 11.09.2026). The record being
	 *                     present is what says „I am a competitor"; this being
	 *                     present is what says „I am a member"
	 * @param country      never absent: {@code competitor_town_is_from_the_codebook_or_typed}
	 *                     and {@code competitor_typed_town_names_its_country} (V7)
	 *                     between them make exactly one of the two roads to a country
	 *                     open on every row, so the {@code coalesce} below cannot come
	 *                     back empty and there is no branch here for one that did
	 * @param firstSeason  never absent: {@code competitor.first_season} is NOT NULL
	 *                     (V7). The season-by-season fact V22 added is a different
	 *                     question and „no resource reads it yet", in that migration's
	 *                     own words
	 * @param teamId       the team of the membership that has NOT ENDED, and ABSENT for a
	 *                     member who has none. <b>That is not the same question as „which
	 *                     team is he in this season", and the difference is measured rather
	 *                     than assumed</b>: V11 calls {@code season_to} „the last season he
	 *                     is in it", PDL of 20.08.2026 lets a member leave „od 1. januara
	 *                     naredne godine", and {@code SeasonClock.transfersTakeEffect}
	 *                     always answers next year - so between a transfer being agreed and
	 *                     1 January a member has a CLOSED membership in the team he is in
	 *                     and an OPEN one in the team he is going to, and this answers the
	 *                     second. <b>It is written this way on purpose</b>: the identical
	 *                     clause is {@link CompetitorApi}'s, so the portal answers one thing
	 *                     rather than two, and moving it is one increment over both together
	 *                     - with a product decision behind it, because no decision anywhere
	 *                     says which of the two a member's own page draws in October
	 * @param membershipBasis HIS OWN, and the only one that leaves here. Owner, 20.09.2026:
	 *                     „Clan vidi SVOJ osnov clanstva; tudji ne vidi niko osim
	 *                     administracije." <b>It is the basis of the SEASON ON SALE</b>
	 *                     ({@link SeasonClock#seasonBeingPaidFor}), read off his
	 *                     {@code membership} row for that season, which is the one home of the
	 *                     fact since V62. Owner, 18.10.2026 (PDL P8, „Osnov clanstva ima jedan
	 *                     dom"): „do 14.10. je osnova 2027, od 15.10 je osnova 2028." So in the
	 *                     window it is next season's, and the season the panel „Stanje" names
	 *                     with it is {@code membershipSeason}. <b>Absent when he holds no row
	 *                     for that season</b>, which is the ordinary state of a member who has
	 *                     not yet renewed and of one who never paid: he holds no basis for it,
	 *                     and a word written in its place would be a basis nobody gave him.
	 *                     One of the three words {@code membership_basis_known} (V38) names:
	 *                     {@code payment}, {@code feeExempt} or {@code balance}
	 * @param membershipSeason the season {@code membershipBasis} is the basis OF, present exactly
	 *                     when it is, so the screen names the year rather than working it out a
	 *                     second time from its own clock
	 * @param active       WHETHER HIS FEE STANDS NOW, which is {@link AMemberIsActive} and the
	 *                     one fact this record could not tell until 11.10.2026. Never absent: the
	 *                     condition is an {@code exists}, true or false. <b>It is what tells a member whose fee has lapsed
	 *                     from one whose fee stands</b>, who were otherwise answered the same
	 *                     names (measured 11.10.2026 against a real database: a standing member
	 *                     and a lapsed one differed in nothing that says anything about the fee,
	 *                     and {@code membershipBasis}, read then off the per-person column, was
	 *                     {@code payment} for a payer whose fee stood and for one whose fee had
	 *                     lapsed alike). Since V62 the basis is the row of the season on sale, and
	 *                     it still does not say whether his fee stands NOW: in the window a member
	 *                     who has renewed holds a basis for next season whatever this season says.
	 *                     <b>Together with {@code memberNumber} it tells three people apart who are
	 *                     all "not active"</b>: no number and not active is somebody who registered
	 *                     and never paid (ADL A44), a number and not active is a member whose fee
	 *                     has lapsed, and a number and active is a member. The fourth combination,
	 *                     active with no number, is a state nothing in the portal writes
	 *                     ({@code PaymentApi} draws the number in the statement that writes the season,
	 *                     and {@code MeApiTest.everyRowHereIsAStateThePortalCanWrite} refuses it),
	 *                     so a reader may let the number decide and use this flag only for a
	 *                     member who has one. <b>Answered to HIM and to nobody else</b>, by the
	 *                     shape of the query (one row, and the row is his): the public list leaves
	 *                     a lapsed member off altogether so that nothing may be read out of the
	 *                     difference between two answers (owner, 13.09.2026), and this is not that
	 *                     list. The reason it is wanted at all is PDL P8 (11.10.2026): such a member
	 *                     is answered 404 on {@code PUT /api/me} and {@code PUT /api/me/password},
	 *                     so a screen that offered him either would offer a control that is
	 *                     refused every time
	 * @param referralCode never absent, and it names one row: {@code competitor.referral_code}
	 *                     is NOT NULL and UNIQUE (V7), and its shape is sixteen hexadecimal
	 *                     characters rather than anything a member number could collide with
	 * @param referredCount how many he has brought in WHOSE FEE IS STANDING, which is the
	 *                     condition the credit itself carries - PDL, 13.08.2026: „Zbir je broj
	 *                     clanova koje je taj clan doveo <b>i kojima je clanarina aktivirana</b>
	 *                     ... Ko se registrovao preko linka a clanarina mu nikad nije
	 *                     aktivirana, ne donosi nista." {@code referred_by} is the KEY of the
	 *                     member who brought this one in and not his code (V7), so the count
	 *                     is on the key. <b>THE CLAUSE WAS {@link CompetitorApi}'S WORD FOR
	 *                     WORD UNTIL 25.09.2026 AND IS NOW SIMPLY THE CLAUSE</b>: P26a took
	 *                     the second home away, so there is nothing left for it to agree
	 *                     with, and what holds it is the pair of cases named on this class
	 *                     rather than a twin. Never absent: a {@code count} answers a
	 *                     number even when nobody was brought in.
	 *
	 *                     <p><b>AND IT IS NOT HIS BALANCE, WHICH IS THE CORRECTION OF
	 *                     27.09.2026.</b> Until then the screen multiplied this count by the
	 *                     referral row of the price list and called the product a balance, and
	 *                     that was wrong in two ways at once. It counts members whose fee is
	 *                     standing NOW, while PDL 11.08.2026 says „Balans ne propada nikad i
	 *                     prenosi se iz sezone u sezonu" - so a referral that lapses would take
	 *                     back a reward that was earned; and a product of a count knows nothing
	 *                     of what has been SPENT, which since 26.09.2026 is a thing that happens.
	 *
	 *                     <p><b>The balance itself is NOT answered here, and that is deliberate.</b>
	 *                     It is served by {@code GET /api/me/membership}, which is the route the one
	 *                     screen that shows a balance ({@code pages/member/Membership.tsx}) has to
	 *                     call anyway for the fee and the payment code. This route is read by every
	 *                     request whether the screen wants it or not, and the reasoning
	 *                     {@link MyApplicationsApi} is written with applies exactly: reading the
	 *                     book here would cost every caller of {@code /api/me} a query for a
	 *                     question one screen asks. So the count keeps its own meaning, which is
	 *                     worth showing („you have brought in six people"), and the money has one
	 *                     home and it is the book
	 *
	 * <p><b>THE TWELVE THAT FOLLOW ARE THE PROFILE, since 10.10.2026</b>, and each is the
	 * fact {@link CompetitorApi.Competitor} answers under the same name, WITHOUT the withholding
	 * that record applies to a hidden profile: this is his own page, and nothing about himself is
	 * hidden from him (see the class). Every one is read off the row {@code recordOf} already
	 * reads, so none of them can come from somebody else's.
	 *
	 * @param firstName    never absent: {@code competitor_first_name_not_blank} (V7)
	 * @param lastName     never absent, for the same reason
	 * @param gender       {@code M} or {@code F} and nothing else
	 *                     ({@code competitor_gender_known}, V7), so there is no branch for a third
	 * @param city         the town's name out of the codebook when the town came from it, and the
	 *                     typed one otherwise: the same {@code coalesce} {@link CompetitorApi}
	 *                     reads, written where it is read for the reason the country is
	 * @param ageBand      the band of the season his card speaks of ({@code categorySeason}), which is
	 *                     the category section 3 of the privacy policy makes public and the page is
	 *                     headed by. Never absent: {@code birth_date} is NOT NULL (V8) and
	 *                     {@code Category.ageBandFor} is total. <b>The season is
	 *                     {@link CategoryOfASeason}'s and nobody's else</b> (PDL, owner, 30.10.2026: „dok
	 *                     traje trenutna sezona, prikazuje se kategorija u trenutnoj sezoni. Ukoliko clan
	 *                     nije clan trenutne sezone nego naredne, prikazuje se na njegovom profilu da je
	 *                     clan te buduce kategorije"), the one home of the question, so that the two
	 *                     doors cannot name two seasons for one member. <b>The year it is worked out from
	 *                     is read and leaves nowhere as a year</b>; his own date is answered to him whole
	 *                     since 24.10.2026 ({@code birthDate}, below) and to nobody else
	 * @param beginner     whether he runs in the beginners' category in that season (PDL P7): the wish
	 *                     of that season AND the right. Told to him in a season he holds without the
	 *                     right to rank too, which the public list does not (PDL, 30.10.2026: „On moze
	 *                     da odabere kategoriju u svojim podesavanjima")
	 * @param categorySeason the season {@code ageBand} and {@code beginner} are the category OF, so a screen
	 *                     can tell whether a choice he has just made is about it
	 * @param categories   the category of every season he stands in the table of, oldest first, exactly as
	 *                     {@code /api/competitors} carries it for a member on its list: his own page draws
	 *                     his awards off it while that list does not carry him
	 * @param teamSince    the season the membership that has NOT ENDED began in, and ABSENT
	 *                     exactly when {@code teamId} is: the two halves of the link to a team
	 *                     come off one joined row, so a club is never named without its year
	 * @param bio          what he has written about himself and a moderator has approved, which
	 *                     is the column and never the text that waits in the queue. Empty for most
	 *                     members and never absent: the column is NOT NULL and may be {@code ""}
	 * @param profileHidden whether he has hidden his page from readers who may not read a hidden
	 *                     one. Answered to HIM too: the setting is his, and the screen that lets
	 *                     him change it has to know where it stands
	 * @param birthdayShown what he chose about his birthday ({@code none}, {@code year} or
	 *                     {@code full}), which the portal needs in order to draw the card at all.
	 *                     The date is {@code birthDate}, below, and is his alone
	 * @param photo        where his approved portrait is asked for, as the whole address, and
	 *                     ABSENT for a member who has none. The address is the DIGEST of the
	 *                     content and never {@code photo.id}, which is countable (see
	 *                     {@link PhotoApi})
	 * @param crop         which circle of it is drawn, and ABSENT exactly when {@code photo} is:
	 *                     the other half of the same fact, read off the same joined row
	 * @param smallPhoto   the same portrait already cut to that circle and small, which is what
	 *                     the circle beside his name in the header draws (PDL, 23.10.2026,
	 *                     „umanjenu, već isečenu sliku za kružiće"). ABSENT exactly when
	 *                     {@code photo} is, and built by {@link PhotoApi#addressOfTheSmall}
	 * @param address      WHERE A SHIRT AND A MEDAL ARE SENT, his own and read off the one row that
	 *                     is his (class note, 18.10.2026). Never absent: {@code competitor.address}
	 *                     is NOT NULL and V8 refuses a blank one, so there is no branch here for none
	 * @param bioWaiting   the words of his that wait for a moderator, and ABSENT where nothing of his
	 *                     does (PDL P11, 18.10.2026). The row is the one {@code MeWriteApi.A_TEXT_THAT_WAITS}
	 *                     names - the very clause that decides the {@code waiting} the write answers - so
	 *                     a picture that waits, a text that was decided and a row of another tab are none
	 *                     of them this. Never {@code bio}: that is the approved text on the profile
	 * @param phone        his telephone, and ABSENT for a member who has none. Absent and not null
	 *                     and not an empty string: V8 says „no phone is NULL" and refuses a blank
	 *                     one ({@code competitor_phone_not_blank}), so a missing key is the one way
	 *                     this record says „he has none", as {@code teamId} says it for a team
	 * @param shirtSize    his size, one of the seven, since 23.10.2026: the card „Podaci" of his own
	 *                     profile opens with it (PDL 22.10.2026, „Profil dobija karticu „Podaci""),
	 *                     and {@code MeWriteApi} has taken it since 24.09.2026. Never absent: V8 holds
	 *                     the column NOT NULL. Private like his address (privacy policy, section 3:
	 *                     „veličina majice" is among what is never shown), so the public list does
	 *                     not carry it
	 * @param fatherName   his father's name, never absent ({@code competitor_father_name_not_blank},
	 *                     V8), since 24.10.2026: his card „Podaci" and the page „Moji podaci" draw it as a
	 *                     LOCKED box (PDL 24.10.2026, „clan ga vidi ali je disabled za menjanje. Moze samo
	 *                     da trazi od admina"). Read off the one row that is his, and the write still
	 *                     refuses it by name ({@code MeWriteApi}). **Nothing else serves it to a member**
	 *                     (the public list does not, and neither does any other route of this class's
	 *                     family): this record is the only door, and it opens on his own row only
	 * @param birthDate    his date of birth as the table spells it ({@code 1990-05-15}), never absent
	 *                     ({@code birth_date} is NOT NULL, V8), since 24.10.2026 and for the same reason
	 *                     as the father's name: a locked box on his own card. **It reaches nobody else
	 *                     through this class**, and the public list answers neither the date nor the
	 *                     year ({@code CompetitorApiTest#noYearOfBirthLeavesTheServer}); the band is
	 *                     still worked out beside it and is what every other screen is told
	 * @param idNumber     the number of his identity document out of {@code competitor_document}, the
	 *                     table of its own ADL A12 keeps it in, and ABSENT for a member who has none (a
	 *                     row there is optional, so a missing key is the one way this record says „he
	 *                     gave none", as {@code phone} says it). Read by his own key from that table
	 *                     and by nobody else's: {@code competitor_id} is its primary key, so the
	 *                     subquery returns at most the one row that is his
	 * @param viberCommunity whether he asked to join the league's community on Viber (owner, PDL P36,
	 *                     20.11.2026), which is the box beside his telephone on „Moji podaci". Off his own
	 *                     row ({@code competitor.viber_community_at}, V106), and private like the telephone
	 *                     it stands beside: no other answer of the portal carries it to anybody but the
	 *                     administration over the members ({@code RosterApi})
	 */
	record MyOwnRecord(@JsonInclude(JsonInclude.Include.NON_NULL) String memberNumber,
			String country, int firstSeason,
			@JsonInclude(JsonInclude.Include.NON_NULL) Long teamId,
			@JsonInclude(JsonInclude.Include.NON_NULL) String membershipBasis,
			@JsonInclude(JsonInclude.Include.NON_NULL) Integer membershipSeason,
			boolean active, String referralCode, int referredCount,
			String firstName, String lastName, String gender, String city, String ageBand,
			boolean beginner, int categorySeason, List<CategoryOfASeason.OfASeason> categories,
			@JsonInclude(JsonInclude.Include.NON_NULL) Integer teamSince,
			String bio, boolean profileHidden, String birthdayShown,
			@JsonInclude(JsonInclude.Include.NON_NULL) String photo,
			@JsonInclude(JsonInclude.Include.NON_NULL) CompetitorApi.Crop crop,
			@JsonInclude(JsonInclude.Include.NON_NULL) String smallPhoto,
			String address, @JsonInclude(JsonInclude.Include.NON_NULL) String phone, String shirtSize,
			String fatherName, String birthDate,
			@JsonInclude(JsonInclude.Include.NON_NULL) String idNumber,
			@JsonInclude(JsonInclude.Include.NON_NULL) String bioWaiting, boolean viberCommunity) {
	}

	/**
	 * @param member never null here: the chain answers 401 before this method runs,
	 *               so there is no branch for "nobody" and no case measuring one
	 */
	@GetMapping("/api/me")
	WhoIAm me(@AuthenticationPrincipal WhoIsAsking.Member member) {
		/* The caller AS A MEMBER, which is a second question and may answer nothing:
		   an account that does not race has no member behind it at all (V23, owner
		   14.09.2026). Read through the one home that already answers exactly this,
		   rather than as a third copy of the same one-column select, which is the
		   reasoning `MemberOfAccount` was written with and `CompetitorApi` follows. */
		Long me = memberOfAccount.competitorId(member.account());

		/* THE LANGUAGE OF HIS OWN ACCOUNT, by the account the chain resolved and by nothing in the
		   request. An account deleted since then has none, and is answered the one every account begins with. */
		String mailLanguage = db.sql("select mail_language from account where id = ?")
				.param(member.account()).query(String.class).optional().orElse(MailLanguage.SERBIAN.code());

		/* THE CLOCK, read once for the whole answer: whether his fee stands, his category and the
		   seasons open for a report are three answers about one moment. */
		ZonedDateTime now = ZonedDateTime.now(clock);

		/* ASKED BEFORE HIS RECORD IS READ: a member deleted before this question is no tester, and the record
		   below then finds no row. */
		boolean tester = me != null && testers.is(me);

		return new WhoIAm(member.role(), member.account(), me == null ? null : recordOf(me, now),
				mailLanguage, SeasonClock.seasonsOpenForAReport(now, tester),
				me != null && leaving.may(me), google.areSet(), mayHe.givenOneByOne(member));
	}

	/**
	 * <p><b>One row, and it is his, or none.</b> Nothing is held between the question which member the account
	 * names and this read, so a deletion of both can be confirmed in between; that is answered 404, as at an
	 * address that is not there (ADL A8).
	 */
	private MyOwnRecord recordOf(long me, ZonedDateTime now) {
		/* `now` IS THE MOMENT HIS CATEGORY IS WORKED OUT FOR, read once for the whole answer, as
		   `CompetitorApi` reads it once for a whole list: a clock read inside the mapper could cross
		   midnight on 1 January in the middle of one row, which is the one night of the year his card
		   moves on (PDL, 30.10.2026). Which season that is, is `CategoryOfASeason`'s to say. */
		CategoryOfASeason.Book book = categories.of(me);

		/* AND THE SEASON ON SALE, WHICH IS THE ONE HIS BASIS IS ANSWERED FOR, off the same reading
		   of the clock and from the same home `MembershipInvoice` asks, so the panel „Stanje" and
		   the panel for renewal name the same season. It is not the season of his card: that one is the
		   season the band is worked out for, and from 21 November to 31 December the two are a year
		   apart. */
		int sold = SeasonClock.seasonBeingPaidFor(now);

		return db.sql("select c.member_number,"
						/* The town's country when the town came out of the codebook, and the
						   typed one otherwise, which is the same coalesce `CompetitorApi`
						   reads the public answer through. Written here rather than shared
						   with it: that one reads it for every member in one list, this one
						   for one member, and a helper between them would be a third place
						   deciding what a country is. */
						+ " coalesce(town_country.code, typed_country.code) as country,"
						+ " c.first_season, m.team_id,"
						/* HIS OWN, and there is one row here, so there is no shape in which
						   somebody else's could come out of it.

						   WHETHER HIS FEE STANDS IS `AMemberIsActive`, THE CONDITION EVERY OTHER DOOR
						   READS FOR "does his fee stand" (a row of `membership` for a season that makes
						   him active now), and it is answered next to the basis because it is the
						   same kind of fact:
						   how his membership is held, and whether it is. It is NOT worked out here
						   from the number or from the basis. The number being absent says "never
						   paid" and nothing about a member who HAS one, and the basis is about the
						   season on sale, which in the window is not the season his fee stands for.

						   THE BASIS IS THE ROW OF THE SEASON ON SALE (V62, PDL P8 of 18.10.2026), and
						   null when he holds none for it, which `@JsonInclude` turns into an absent
						   key. */
						+ " held.basis, " + AMemberIsActive.of("c.id", now) + " as fee_stands, c.referral_code,"
						/* AND HOW MANY HE HAS BROUGHT IN WHO EVER HELD A MEMBERSHIP.

						   The owner, 06.11.2026, chosen among the options offered with my
						   recommendation: „Broj dovedenih članova broji svakoga ko je ikad imao
						   članarinu, ne samo one kojima članarina sada važi". Ever held is a row of
						   `membership` for any season, the home of membership (PDL, 13.09.2026); a
						   cancelled season leaves no row and is not counted. Until 06.11.2026 this
						   counted those whose fee was standing.

						   SINCE PHASE 5b OF THE SCREEN „TAKMIČARI” THE CLAUSE IS `TheMembersHeBroughtIn`, read here,
						   by the column of the administration and by the window that names them.

						   THIS SAID „word for word `CompetitorApi`'s" UNTIL 25.09.2026, and the
						   twin it named is gone: P26a took both facts off the public list, so
						   this is the only clause there is. What stops it drifting is no longer
						   a second copy to compare with but the fixture underneath
						   `andHowManyHeBroughtInWhoseFeeStands`, arranged so that every wrong
						   way of counting answers a different number.

						   Cast, because `count(*)` is a bigint and what comes back is read as
						   a whole number that fits the portal's own type. */
						+ " " + TheMembersHeBroughtIn.countOf("c.id") + " as referred_count,"
						/* THE PROFILE, WHICH IS WHAT HIS OWN PAGE IS DRAWN FROM (class note). The
						   names and the town are read the way `CompetitorApi` reads them, and
						   NOTHING here is gated on whether the profile is hidden: it is his own,
						   and this query has no `THE_PROFILE_IS_OPEN_TO_THE_CALLER` on purpose.
						   `bio` is the column a moderator's approval wrote, never the queue's
						   text, and the portrait comes off `c.photo_id` for the same reason
						   (see the join below). */
						+ " c.first_name, c.last_name, c.gender,"
						+ " coalesce(town.name, c.city) as city,"
						+ " c.id, m.season_from as team_since,"
						+ " c.bio, c.profile_hidden, c.birthday_shown,"
						/* THE PORTRAIT AND ITS SQUARE, ONE FACT ASKED FOR IN ONE BREATH: all four
						   come off the same joined row, every column of which is NOT NULL (V8), so
						   they are present together or not at all. The digest is the address and
						   `portrait.id` never is. */
						+ " portrait.digest, portrait.crop_x, portrait.crop_y,"
						+ " portrait.crop_diameter,"
						/* HIS POSTAL ADDRESS AND HIS TELEPHONE, read off the very row the rest of
						   this answer comes off, so they cannot be anybody else's. They are the
						   columns `MeWriteApi` writes and the only ones it writes them to: there
						   is no second home for either, which is why this is a read and not a
						   decision about which of two copies is true. */
						+ " c.address, c.phone, c.shirt_size,"
						/* THE WORDS OF HIS THAT WAIT, off the clause the write answers its `waiting` with
						   (`MeWriteApi.A_TEXT_THAT_WAITS`), and the oldest first like the write: since
						   V53 the table holds at most one, but the order is what makes the answer not
						   depend on the order the table happens to hold rows in. */
						+ " (select v.body from verification v where v.competitor_id = c.id and "
						+ MeWriteApi.A_TEXT_THAT_WAITS + " order by v.raised_at, v.id limit 1)"
						+ "  as bio_waiting,"
						/* AND THE YEAR, WHICH IS READ HERE AND LEAVES NOWHERE: the input the band is
						   worked out from and the one field of this table the privacy policy is
						   written about (section 3 of the privacy policy, as it read when this was written: „Datum
						   rodjenja se nikada ne prikazuje, ni u punom ni u skracenom obliku"; it now says „ne prikazujemo ga
						   drugima ni u punom ni u skraćenom obliku, osim ako sami izaberete [...]", V57 and V73), taken LAST and turned into a band before anything
						   is built out of the row, so it reaches a local and never a component. The
						   year and not the date, for the reason `CompetitorApi` gives at the same
						   place: the day is not part of the question. Since 24.10.2026 the date itself
						   is answered to HIM (`birth_date`, below, for the locked box on his own card)
						   and `onlyHisOwnDateOfBirthLeavesHisOwnDoor` asks that nobody else's does. */
						+ " c.birth_year,"
						/* THE FOUR THE MEMBER SEES LOCKED ON HIS OWN CARD (PDL 24.10.2026): his father's
						   name, his date of birth and the number of his document, off the very row the
						   rest of this answer comes off and so nobody else's. The document is a
						   subquery by `competitor_id`, the primary key of its table, so it can return
						   one row at most and the row is the one whose owner is `c.id`. */
						+ " c.father_name, c.birth_date::text,"
						+ " (select d.document_number from competitor_document d"
						+ "  where d.competitor_id = c.id),"
						/* WHETHER HE ASKED TO JOIN THE COMMUNITY ON VIBER, off the very row the rest of this
						   answer comes off (V106). */
						+ " c.viber_community_at is not null"
						+ " from competitor c"
						+ " left join place town on town.id = c.place_id"
						+ " left join country town_country on town_country.id = town.country_id"
						+ " left join country typed_country on typed_country.id = c.country_id"
						/* THE PORTRAIT A MODERATOR HAS APPROVED: `c.photo_id` and never
						   `verification.photo_id`, which is what nobody has looked at yet and what
						   ADL A60 does not make public. Nothing in this FROM reaches the queue, so
						   a waiting picture cannot arrive here by any arrangement of the data. A
						   `left join`, because a member with no portrait is an ordinary member. */
						+ " left join photo portrait on portrait.id = c.photo_id"
						/* The membership that has not ended. Without this clause a member who has
						   changed clubs has two rows and `single()` refuses the answer outright,
						   which is measured rather than argued.

						   WHAT IT DOES NOT SAY is which team he is in THIS season; see the note
						   on `teamId`. The clause is `CompetitorApi`'s word for word so that the
						   portal answers one thing rather than two, and the day that question
						   gets its decision both change together. */
						+ " left join team_membership m on m.competitor_id = c.id"
						+ "  and m.season_to is null"
						/* HIS MEMBERSHIP OF THE SEASON ON SALE, AND NO OTHER. `membership_one_a_season` is
						   (competitor, season), so this joins at most one row and he still comes
						   back once. Both halves of the condition are the question: without the
						   member it is somebody else's basis, without the season it is every
						   season he ever held and `single()` refuses the answer. */
						+ " left join membership held on held.competitor_id = c.id"
						+ "  and held.season = :sold"
						+ " where c.id = :me")
				.param("me", me)
				.param("sold", sold)
				.query((row, one) -> {
					/* Exact decimal all the way out, never a double: `CompetitorApi` and `TeamApi`
					   say why about the same three numbers (V21 chose `numeric(9, 8)`). Every
					   column of `photo` is NOT NULL (V8), so each of these is null exactly when
					   no row joined, and the two are read side by side rather than one from the
					   other so that the answer says what the row says. */
					String portrait = row.getString(18);
					BigDecimal across = row.getBigDecimal(19);

					/* The season of the basis is the season the join was pinned to, so it is
					   present exactly when a row joined and is never a second reading of the
					   clock. */
					String basis = row.getString(5);

					return new MyOwnRecord(row.getString(1), row.getString(2), row.getInt(3),
							row.getObject(4) == null ? null : row.getLong(4),
							basis, basis == null ? null : sold,
							row.getBoolean(6), row.getString(7), row.getInt(8),
							row.getString(9), row.getString(10), row.getString(11),
							row.getString(12),
							/* THE RULE IS ASKED FOR, NEVER REPEATED HERE: `CategoryOfASeason` works
							   out the category of the season his card speaks of, and to HIM it is
							   never withheld, the season without the right to rank included (PDL,
							   30.10.2026: „On moze da odabere kategoriju u svojim podesavanjima").
							   This is derived from the decision of 18.10.2026, not asked. */
							book.onHisOwnCard(row.getLong(13), row.getInt(26), now).ageBand(),
							book.onHisOwnCard(row.getLong(13), row.getInt(26), now).beginner(),
							book.onHisOwnCard(row.getLong(13), row.getInt(26), now).season(),
							/* AND EVERY SEASON HE STANDS IN THE TABLE OF, with its category, as the public
							   list carries it: his own page draws his awards off them while that list does
							   not carry him (PDL P8, 25.09.2026, „Treba da moze da otvori svoj profil dokle
							   god postoji"). */
							book.standing(row.getLong(13), row.getInt(26)),
							row.getObject(14) == null ? null : row.getInt(14),
							row.getString(15), row.getBoolean(16), row.getString(17),
							/* The digest and never the key, and never the empty path for a member
							   who has no portrait: an empty path is an address a browser would ask
							   for. */
							portrait == null ? null : A_PICTURE_IS_ASKED_FOR_AT + portrait,
							across == null ? null
									: new CompetitorApi.Crop(across, row.getBigDecimal(20),
											row.getBigDecimal(21)),
							portrait == null ? null
									: PhotoApi.addressOfTheSmall(portrait, across,
											row.getBigDecimal(20), row.getBigDecimal(21)),
							row.getString(22), row.getString(23), row.getString(24),
							row.getString(27), row.getString(28), row.getString(29), row.getString(25),
							row.getBoolean(30));
				})
				.optional()
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
	}
}
