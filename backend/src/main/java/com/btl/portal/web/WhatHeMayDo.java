package com.btl.portal.web;

import com.btl.portal.domain.rights.AdminRights;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Set;

/**
 * WHAT WHOEVER IS ASKING MAY DO, answered in one place.
 *
 * <p>ADL A8 names this as the second of the three things rights need: "Odgovor daje
 * jedno mesto". The front end has {@code useMay()} and this is its counterpart, and
 * the counterpart matters more: a second place answering on the browser's side shows
 * a link it should not, a second place answering here lets the request through.
 *
 * <p><b>Who is asking comes off the SESSION and from nowhere else.</b> Not a field in
 * the body, not a header, not a query parameter - those are written by whoever is
 * calling, and a permission read out of them is a permission the caller grants
 * himself. {@link WhoIsAsking} has already worked out whose request this is, from a
 * cookie whose secret the database does not hold, and this reads that answer.
 * {@code theRightIsReadFromTheSessionAndNotFromTheRequest} sends a superadmin's
 * account in a header, in a parameter and in the body of a request made by a
 * moderator who may not, and measures that nothing moves.
 *
 * <p><b>Why the principal is taken without asking whether it is there.</b> A route
 * that needs a right is a route {@link ApiSecurity} has not opened, so the chain
 * answers 401 before anything here runs, and there is nobody for this to be asked
 * about. Written as a branch it would be a branch no request can reach, which is a
 * branch nothing can measure - the same sentence {@code WhoIsAsking} carries where a
 * null check was taken out. What holds it is not a comment:
 * {@code everyRouteThatNeedsARightIsShutToSomebodyWhoIsNotSignedIn} asks every route
 * carrying a right, without a cookie, and fails on anything but 401.
 *
 * <p><b>Two statements rather than one join.</b> A left join would bring the mode and
 * the ticks back together, and would need a line telling the empty ones apart from the
 * real ones - a branch about the shape of a result set, standing where the question is
 * "may he". Two statements say what they read, and the second is asked of a table
 * whose primary key is exactly the pair it is being asked about.
 */
@Component
class WhatHeMayDo {

	private final JdbcClient db;

	WhatHeMayDo(JdbcClient db) {
		this.db = db;
	}

	/**
	 * Whether the member this request belongs to may do this.
	 *
	 * @param right the code as {@code admin_right.code} generates it
	 */
	boolean may(String right) {
		return may(asking(), right);
	}

	/**
	 * AND THE SAME QUESTION ASKED ABOUT A CALLER THE ROUTE ALREADY HAS IN ITS HAND,
	 * which is the only shape an OPEN route may ask it in.
	 *
	 * <p><b>Why this overload exists, and it is a guard rather than a convenience.</b>
	 * {@link #may(String)} takes the principal off the context without asking whether
	 * there is one, and the note on this class says why that is safe: a route that needs
	 * a right is a route {@link ApiSecurity} has not opened, so the chain answers 401
	 * first. {@link CompetitorApi} is the first route to ask "may he" while standing on
	 * {@code READ_BY_ANYBODY}, where that sentence is false - the principal of a visitor
	 * is the anonymous token, the cast is a {@code ClassCastException} and the visitor's
	 * list of members comes back 500. That is the exact hole {@code ApiSecurity} closed
	 * for writes on 18.09.2026, arriving through a read instead.
	 *
	 * <p>Written as {@code may(String)} behind a null check at the call site it would be
	 * a rule somebody has to remember; taken as a parameter, the caller cannot ask
	 * without having decided there is somebody to ask about, and
	 * {@code @AuthenticationPrincipal} is what decided it.
	 *
	 * <p><b>It is still ONE place answering</b> (ADL A8, „Odgovara jedno mesto"): the two
	 * methods are one line apart and read the same {@link #rightsOf}, so no caller can
	 * arrive at a different verdict by choosing an overload. And it is still not anything
	 * the caller wrote: what is handed in came off {@link WhoIsAsking}, which worked it
	 * out from a cookie whose secret the database does not hold.
	 *
	 * @param asking whose request this is, as {@code @AuthenticationPrincipal} resolved
	 *               it - never a value out of the body, a header or a parameter
	 * @param right  the code as {@code admin_right.code} generates it
	 */
	boolean may(WhoIsAsking.Member asking, String right) {
		return rightsOf(asking).may(right);
	}

	/**
	 * WHICH OF THESE he may do, in the order they were given.
	 *
	 * <p><b>Asked as one question because the answer has to be one answer.</b>
	 * {@link VerificationApi} needs five of these at once - „Moderator vidi samo redove
	 * i entitete za koje ima pravo" (owner, PDL P28a, 30.07.2026, „Moderator vidi samo
	 * redove i entitete") - and asking {@link #may(String)} five times would read the role and the
	 * ticks five times, so a tick taken away between the third and the fourth reading would leave one
	 * answer describing two different moderators. Read once, the answer is a snapshot of one account
	 * at one moment.
	 *
	 * <p><b>It is here and not at the caller, because this is where „may he" is
	 * answered</b> (ADL A8: „Odgovara jedno mesto"). It asks nothing
	 * {@link #may(String)} does not ask and adds no rule of its own: the same
	 * {@link AdminRights} answers every code, so a caller cannot arrive at a different
	 * verdict by asking in bulk.
	 *
	 * @param rights codes as {@code admin_right.code} generates them
	 */
	List<String> whichOf(List<String> rights) {
		AdminRights his = rightsOf(asking());

		return rights.stream().filter(his::may).toList();
	}

	/**
	 * Whether the member this request belongs to holds every right there is, which is
	 * the question {@link OnlyTheSuperadmin} asks and the only other question this
	 * place answers.
	 *
	 * <p>It reads the same two statements {@link #may(String)} does rather than one of
	 * its own, so "who is asking" and "what does his role grant" stay one answer from
	 * one place - ADL A8's second requirement. The ticks are read and thrown away here,
	 * which is not waste: what is asked of the ROLE is the whole answer, and a shorter
	 * statement that read the mode alone would be a second way to work out what
	 * somebody holds.
	 */
	boolean holdsEveryRightThereIs() {
		return rightsOf(asking()).holdsEveryRightThereIs();
	}

	/**
	 * THE BOXES TICKED FOR HIM, ONE BY ONE, when his role is given its rights one box at a time,
	 * and null when it is not.
	 *
	 * <p>Owner, PDL 06.12.2026: „Moderator koji se prijavi radi na ekranu po svojim pravima: nov
	 * inkrement uvodi rutu koja prijavljenom moderatoru vraća njegova prava, pa meni i vrata
	 * Administracije rade po njima." {@link MeApi} hands this to the screen, so the screen asks the
	 * very statements every door of this file asks and there is no second reading of what he holds.
	 *
	 * <p><b>Null and not empty for every mode but {@code granted}</b>, and the two are different
	 * answers. A moderator with no box ticked holds nothing and is told an empty list. The superadmin
	 * holds everything without a single tick ({@code all}), and a member or a visitor holds nothing
	 * whatever is ticked ({@code none}); for neither of them is a list of ticks the answer to „what
	 * may he do", so neither is handed one, and the answer they get is the answer they got before.
	 *
	 * <p><b>Asked of the principal the caller hands in</b>, which is the role {@link WhoIsAsking}
	 * decided and the account of the cookie, and never of anything in the request: the same
	 * {@link #rightsOf} every door reads.
	 *
	 * @param asking the member this request belongs to, as the chain decided
	 * @return the codes as {@code admin_right.code} generates them, in alphabetical order so that the
	 *         answer does not depend on the order the table holds its rows in; null unless the mode is
	 *         {@code granted}
	 */
	List<String> givenOneByOne(WhoIsAsking.Member asking) {
		AdminRights his = rightsOf(asking);

		return his.mode() == AdminRights.Mode.GRANTED ? his.granted().stream().sorted().toList() : null;
	}

	/**
	 * What whoever is asking holds, in the shape {@link AdminRights} answers from.
	 *
	 * <p>The mode comes off the ROLE and the ticks off the account. Both halves are
	 * needed and neither implies the other: a superadmin holds everything with no tick
	 * anywhere, and a moderator with every tick removed is still a moderator and holds
	 * nothing. Read the other way round - ticks only - the superadmin is refused his
	 * own portal; read as the role alone, the whole matrix is decoration.
	 *
	 * <p><b>THE ROLE IS THE ONE {@link WhoIsAsking} DECIDED, and that is what makes the
	 * superadmin real rather than drawn.</b> It used to be read back off
	 * {@code account.role_id} here, which was the same answer for everybody at the time
	 * and stopped being so on the day the owner named a superadmin by an address in the
	 * server's settings instead of by a row (PDL P21, 14.09.2026, „Superadmin se ne pravi
	 * kroz portal"). Left as it was, the portal would have drawn him an administration -
	 * {@link MeApi} serves the decided role - whose every route then refused him 404,
	 * because this half still read the {@code competitor} his row carries. One fact, one
	 * home: the filter decides, and this asks what that role grants.
	 *
	 * <p><b>It is still not anything the caller wrote.</b> The role arrives on the
	 * principal, which {@link WhoIsAsking} worked out from a cookie whose secret the
	 * database does not hold, and every value it can hold came out of the {@code role}
	 * table on that same request.
	 */
	private AdminRights rightsOf(WhoIsAsking.Member asking) {
		String mode = db.sql("select rights_mode from role where code = ?")
				.param(asking.role()).query(String.class).single();

		/* NAMED BY ACCOUNT, and that is the whole of the statement. Without the
		   condition every moderator would hold every tick anybody was ever given, and
		   a suite whose fixture has one moderator in it would not notice.
		   `aModeratorIsRefusedARightAnotherModeratorHolds` is the case that does. */
		Set<String> ticked = Set.copyOf(db.sql("select right_code from account_admin_right"
						+ " where account_id = ?")
				.param(asking.account()).query(String.class).list());

		return new AdminRights(AdminRights.Mode.of(mode), ticked);
	}

	/** Whose request this is, as the filter at the front of the chain decided. */
	private static WhoIsAsking.Member asking() {
		return (WhoIsAsking.Member) SecurityContextHolder.getContext()
				.getAuthentication().getPrincipal();
	}
}
