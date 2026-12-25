package com.btl.portal.web;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.ZonedDateTime;
import java.util.Optional;

/**
 * AN ACTIVE MEMBER, OR THE ADMINISTRATION: THE ONE RULE FOR WHO READS WHAT THE LEAGUE KEEPS
 * FOR ITS OWN, ASKED IN ONE PLACE.
 *
 * <p><b>Where the rule comes from, in the words of the record.</b> The owner chose it between
 * offered outcomes on 03.10.2026, for the list of who is going to an event, and PDL records the
 * choice as: „Najavu dolaska daju i spisak najavljenih vide aktivni članovi (važeća članarina), a
 * spisak vidi i administracija; isto kao za skriven profil (P23, odeljak 18)." The section it
 * points at, supplemented the same day by a choice of the same kind, names who the
 * administration is: „skriven profil vide samo clanovi aktivirani za sezonu i administracija
 * (moderatori i superadmin)". Both are PDL's sentences and not the owner's own words; the
 * choices are his. So the same reader is asked about on three
 * subjects, and this class is written as the home all of them read, rather than as a
 * condition inside the first of them that the others would have to copy. The list of who is
 * going reads it ({@link AttendanceApi}, {@link AttendanceWriteApi}), and since 03.10.2026 so
 * does the hidden profile: {@link CompetitorApi} asks it for the biography, the portrait and the
 * link to the team of a member who hides his profile, {@link TeamApi} asks it with the answer
 * turned over, and {@link PhotoApi} asks it for the bytes of that portrait.
 *
 * <p><b>The comments on an event are the third subject, by the same entry of the record.</b> PDL
 * names the reader in one line, „Komentare vide aktivni članovi i administracija, isto kao najava
 * dolaska i skriven profil od 03.10.2026; nalog bez važeće članarine ih ne vidi" (PDL P6,
 * 03.10.2026, „Komentare vide aktivni članovi i administracija, isto kao najava dolaska"), and
 * {@link CommentApi} asks this class for the whole list: the two halves of the question below are
 * the same two it is asked on the other doors.
 *
 * <p><b>THE TWO HALVES ARE TWO QUESTIONS, AND A ROUTE MAY NEED ONLY ONE OF THEM.</b> Reading the
 * list is granted to either; SAYING that you are going is granted to the first alone, because
 * an announcement is a row about a member and the administration as such is nobody's member
 * (V23: an account may race for nobody, „the ordinary case and not a fault"). So the member is
 * handed back as the key the row is written under, and not folded into a yes or no.
 *
 * <p><b>ACTIVE MEANS {@link AMemberIsActive}, THE MEMBER NOW: A ROW OF {@code membership} FOR A
 * SEASON THAT MAKES HIM ACTIVE AT THIS MOMENT, AND NOT A ROW FOR ANY SEASON.</b> PDL, „Članstvo je
 * činjenica po sezoni" (13.09.2026): „aktivan je onaj ko ima zapis za tekuću sezonu, a u prelaznom
 * roku i onaj ko ga ima za narednu." It is the condition every other reader of „active" on this
 * server asks: {@link CompetitorApi}'s list, which a member who has lapsed is not on at all, and
 * the condition {@link PairWriteApi} and {@link TeamJoiningWriteApi} put on the caller, which this
 * asks in the same words. Asked differently here it would let this answer and the public list of
 * members disagree about the same man - the difference PDL's rule of 13.09.2026 forbids, „Nijedan
 * javni odgovor ne sme da imenuje člana kome je članarina istekla, ni posredno". Until AF-1
 * (06.11.2026) all of them read the flag {@code competitor.active}, which has no season in it.
 *
 * <p><b>AND SINCE P8U EVERY WRITE THAT IS A MEMBER'S OWN ASKS {@link #activeMember} FIRST.</b>
 * PDL P8 records the owner's choice of 10.10.2026, made between offered outcomes, as „Šta sme
 * neplaćen član: registracija, plaćanje i nalog": „Sme: izbor kategorije i plaćanje, lozinku,
 * adresu pošte i svoje podatke za evidenciju i majicu. Ne sme ništa što ga čini vidljivim ili ga
 * uključuje u ligu: sliku, biografiju, skrivanje profila, timove, parove, komentare, najave i
 * rezultate." It sits under the older line „Pre plaćanja član sme da otvori nalog, ali nigde nije
 * vidljiv i ne može ništa da radi u sistemu". Both are PDL's sentences; the choice is the owner's.
 * So a route on the second list asks this class where it used to ask {@link MemberOfAccount}
 * whether the account names a member at all - before a byte of the body is read - and turns away
 * a member who has never paid, or whose fee has lapsed, down the branch that turns away an
 * account naming no member: one branch, so one road, and ADL A8's 404. Signing in is not such a
 * route and must not become one: „Prijava ostaje netaknuta: ona ne čita članarinu i ne sme da se
 * natera da je čita" (PDL P13, 19.09.2026). {@code NoWriteTakesAMemberWhoHasNotPaidTest} reads
 * every write off the dispatcher and holds which ask this, which a member may use before paying
 * and why, and which are the administration's.
 *
 * <p><b>THE LIST OF WHAT HE MAY DO IS THE LIST OF A MEMBER WHO HAS NEVER PAID, AND NOT OF ONE WHOSE
 * FEE HAS LAPSED, WHO IS ASKED ABOUT BY {@link #hasLapsed}.</b> PDL P8 records the owner's choice of
 * 11.10.2026, made between offered outcomes and refining the one above, as: „Spisak „Sme" važi za
 * člana koji nikad nije platio, ne za člana kome je istekla članarina. Istekao član po odluci od
 * 19.09.2026 dopire samo do obnove i svog profila: izmena podataka (`PUT /api/me`) i lozinke
 * (`PUT /api/me/password`) mu daje 404, a ostaju mu izbor kategorije i plaćanje (obnova) i sopstveni
 * profil." Both are PDL's sentences; the choice is the owner's. So those two routes ask {@link
 * #hasLapsed} before a byte of the body is read and turn him away down the branch that turns away an
 * account naming no member, and the renewal, the profile and every read stay open to him.
 *
 * <p><b>THE ADMINISTRATION IS READ OFF THE ROLE'S {@code rights_mode}, and the role is the one
 * {@link WhoIsAsking} decided.</b> V5 gives every role a mode, {@code none} for the visitor and
 * the competitor, {@code granted} for the moderator and {@code all} for the superadmin, so
 * „a role that can hold a right at all" is exactly „moderatori i superadmin" - a moderator with
 * no box ticked included, because the record names the people and not their boxes. Read as
 * the two role names it would be a second home for which roles those are, which is the reason
 * {@link OnlyTheSuperadmin} gives for reading the mode as well. And the role comes off the
 * principal and never off {@code account.role_id}: the superadmin may be named by an address
 * in the server's settings while his row says {@code competitor}, and {@link WhatHeMayDo}
 * records what reading the row cost the one time it was done.
 */
@Component
class ActiveMemberOrAdministration {

	private final JdbcClient db;

	private final MemberOfAccount memberOfAccount;

	private final Clock clock;

	ActiveMemberOrAdministration(JdbcClient db, MemberOfAccount memberOfAccount, Clock clock) {
		this.db = db;
		this.memberOfAccount = memberOfAccount;
		this.clock = clock;
	}

	/**
	 * Whether whoever is asking is either: a member whose fee is standing, or the
	 * administration.
	 *
	 * <p><b>Nobody is a reader who is neither, and is answered no.</b> The hidden profile is
	 * asked about on routes open to anybody ({@code ApiSecurity.READ_BY_ANYBODY} and its sibling for
	 * pictures), where Spring hands a parameter of this type nothing when the principal is the
	 * anonymous token, so a visitor arrives here as {@code null}. Left to the two questions below,
	 * {@code null} would be a {@link NullPointerException} on {@code asking.role()} and the visitor
	 * would be answered 500 rather than what he is answered today. The routes that ask about who
	 * is going and about the comments stand behind a session and never meet it. It is guarded here
	 * and not at the three new call sites so that the guard has one home, and the visitor's case on
	 * each of the three routes is what holds it.
	 *
	 * <p><b>Asked at the moment the caller has already read the clock at</b>, so that one request asks
	 * the door and everything after it at one instant; every caller reads it before the door.
	 *
	 * @param asking read off the session, never off anything the caller sent; {@code null} for
	 *               a request that carries none
	 * @param at     the moment the request read the clock at
	 */
	boolean includes(WhoIsAsking.Member asking, ZonedDateTime at) {
		return asking != null && (isTheAdministration(asking) || activeMember(asking, at).isPresent());
	}

	/**
	 * THE MEMBER THIS ACCOUNT NAMES, WHERE HIS FEE IS STANDING, AND NOTHING OTHERWISE.
	 *
	 * <p>Nothing for an account that names no member (the moderator who does not race), for a
	 * member whose fee has lapsed, and for somebody who registered and has never paid - all
	 * three are one answer, because none of them is somebody this rule lets act.
	 *
	 * @param asking read off the session, never off anything the caller sent
	 * @return {@code competitor.id}, which is the key a row about him is written under
	 */
	Optional<Long> activeMember(WhoIsAsking.Member asking) {
		return activeMember(asking, ZonedDateTime.now(clock));
	}

	/**
	 * {@link #activeMember(WhoIsAsking.Member)} at the moment the caller has already read the clock
	 * at.
	 *
	 * @param asking read off the session, never off anything the caller sent
	 * @param at     the moment the request read the clock at
	 * @return as above
	 */
	Optional<Long> activeMember(WhoIsAsking.Member asking, ZonedDateTime at) {
		Long his = memberOfAccount.competitorId(asking.account());

		if (his == null) {
			return Optional.empty();
		}

		return db.sql("select id from competitor where id = ? and " + AMemberIsActive.of("competitor.id", at))
				.param(his)
				.query(Long.class)
				.optional();
	}

	/**
	 * WHETHER THE MEMBER THIS ACCOUNT NAMES HAS LAPSED: HE WAS MADE A MEMBER ONCE, AND HIS FEE DOES NOT
	 * STAND.
	 *
	 * <p>The question PDL P8 of 11.10.2026 asks (quoted on this class): a member who never paid keeps
	 * what the list of 10.10.2026 gives him, and one whose fee has lapsed keeps the renewal and his
	 * profile and nothing else. {@code false} for an account that names no member, which has not lapsed
	 * and keeps the one route a password belongs to the account for, and for a member whose fee stands.
	 *
	 * <p><b>HE IS TOLD APART FROM SOMEBODY WHO NEVER PAID BY THE MEMBER NUMBER, AND NOT BY WHETHER HE IS
	 * ACTIVE AND NOT BY A ROW OF {@code membership} FOR SOME SEASON.</b>
	 *
	 * <ul>
	 * <li>Neither is active ({@link AMemberIsActive}), so being active cannot tell them apart.
	 * <li>V16 says what a member is: „a row in `competitor` is a PERSON WHO REGISTERED. A MEMBER is a row
	 * whose `member_number` is there", after PDL P8, 31.07.2026, „registrovan a neplacen clan nema
	 * clanski broj". Counted over {@code src/main} on 11.10.2026, the only statements that write it are
	 * the three that first make somebody active ({@code MembershipWriteApi}, {@code MyMembershipWriteApi}
	 * and {@code PaymentApi}, each beside {@code active = true}) and nothing clears it, so having one
	 * is having been made a member once, and it does not go when the fee does.
	 * <li>A row of {@code membership} is a fact about one season (V22), and the backfill that wrote the
	 * first ones says what it leaves out: „somebody the association let in free". An honorary member
	 * whose fee no longer stands can hold a number and no row at all, and a rule that read the row would
	 * take him for a registrant who never paid and give him back his data and his password.
	 * </ul>
	 *
	 * @param asking read off the session, never off anything the caller sent
	 */
	boolean hasLapsed(WhoIsAsking.Member asking) {
		return hasLapsed(asking, ZonedDateTime.now(clock));
	}

	/**
	 * {@link #hasLapsed(WhoIsAsking.Member)} at the moment the caller has already read the clock at.
	 *
	 * <p><b>And a member who is GONE by the time his row is asked about is answered yes.</b> Nothing is held
	 * here, so a deletion can be confirmed between the question which member the account names and this one.
	 * Both callers turn a yes away down the road of an address that is not there, which is the answer for a
	 * write about somebody who was deleted meanwhile (ADL A8). Until then it was a 500.
	 *
	 * @param asking read off the session, never off anything the caller sent
	 * @param at     the moment the request read the clock at
	 */
	boolean hasLapsed(WhoIsAsking.Member asking, ZonedDateTime at) {
		Long his = memberOfAccount.competitorId(asking.account());

		return his != null && db.sql("select member_number is not null and not "
						+ AMemberIsActive.of("competitor.id", at) + " from competitor where id = ?")
				.param(his)
				.query(Boolean.class)
				.optional()
				.orElse(true);
	}

	/**
	 * Whether the role this request carries is a role that can hold a right at all: a
	 * moderator, ticked or not, or the superadmin.
	 *
	 * <p>Package-private since {@link PhotoApi} asks it on its own: that route needs the
	 * administration apart from the active member, because the administration reads the portrait of a
	 * member whose fee has lapsed and an active member does not. <b>It does not take the null of a
	 * visitor</b>, which {@link #includes} guards for the three doors that meet one; the caller that
	 * can meet a visitor asks it behind its own {@code != null}.
	 */
	boolean isTheAdministration(WhoIsAsking.Member asking) {
		return db.sql("select rights_mode <> 'none' from role where code = ?")
				.param(asking.role())
				.query(Boolean.class)
				.single();
	}
}
