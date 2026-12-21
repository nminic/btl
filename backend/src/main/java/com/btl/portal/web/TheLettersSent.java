package com.btl.portal.web;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * WHEN A LETTER OF FOUR KINDS WENT, KEPT IN ONE PLACE (V128).
 *
 * <p>The owner, 21.12.2026, chosen between the outcomes put to him, with my recommendation: „„Poslednje slanje” je
 * svako slanje tog pisma, ko god ga je pokrenuo (registracija, član sam, administracija)”. So every route that sends
 * one of the four comes here, and none writes the table itself:
 * <ul>
 * <li><b>the link to confirm an address</b>: the registration ({@code RegistrationApi}), the member asking for it
 * again ({@code EmailConfirmationApi.resend}), the administration correcting his address
 * ({@code MemberDataWriteApi}) and the column Akcije ({@link RosterLetterApi});</li>
 * <li><b>the invitation of a member</b>: the group entry ({@code CompetitorWriteApi}), the correction of the address
 * of a member with no password ({@code MemberDataWriteApi}) and a new invitation from his row
 * ({@link MemberInvitationApi});</li>
 * <li><b>the link to set a new password</b>: the member who forgot his ({@code PasswordResetApi.request}) and the
 * column Akcije;</li>
 * <li><b>the reminder of an unpaid fee</b>: the column Akcije alone („Podsetnik za uplatu šalje administrator
 * klikom”, 19.12.2026).</li>
 * </ul>
 *
 * <p><b>A LETTER THE RELAY REFUSED NEVER WENT</b> (the plan of 20.12.2026, „Neuspelo slanje pisma … ne piše
 * „poslato” pre odgovora servera, i neuspeh ne pomera rok podsetnika”). A route that sends after its commit writes the
 * row once the relay has taken the letter ({@link #went}); the column Akcije, which must also refuse a second sending,
 * writes it under the hold of the account before it sends ({@link #claim}) and takes it back when the relay refuses
 * ({@link #forget}).
 */
@Component
class TheLettersSent {

	/** The four, by the word the table keeps (V128, {@code letter_sent_kind_known}). */
	enum Kind {

		CONFIRMATION("confirmation"),

		INVITATION("invitation"),

		NEW_PASSWORD("newPassword"),

		REMINDER("reminder");

		private final String column;

		Kind(String column) {
			this.column = column;
		}

		String column() {
			return column;
		}

		static Kind ofTheColumn(String column) {
			for (Kind kind : values()) {
				if (kind.column.equals(column)) {
					return kind;
				}
			}

			throw new IllegalArgumentException(column);
		}
	}

	private final JdbcClient db;

	private final Clock clock;

	TheLettersSent(JdbcClient db, Clock clock) {
		this.db = db;
		this.clock = clock;
	}

	/**
	 * A letter the relay has just taken, written after it did. An account deleted in between leaves nothing to
	 * remember, so the row is written only while the account stands, and never fails the route that sent.
	 */
	void went(long account, Kind kind) {
		db.sql("insert into letter_sent (account_id, kind, sent_at) select id, ?, ? from account where id = ?")
				.params(kind.column(), Timestamp.from(clock.instant()), account)
				.update();
	}

	/**
	 * A letter about to go, written inside the transaction that holds the account, and its key for
	 * {@link #forget}.
	 */
	long claim(long account, Kind kind) {
		return db.sql("insert into letter_sent (account_id, kind, sent_at) values (?, ?, ?) returning id")
				.params(account, kind.column(), Timestamp.from(clock.instant()))
				.query(Long.class)
				.single();
	}

	/** A claimed letter the relay refused: it never went. */
	void forget(long letter) {
		db.sql("delete from letter_sent where id = ?").param(letter).update();
	}

	/** The key of the newest letter of this kind to this account, the one a window has to have seen. */
	Optional<Long> newest(long account, Kind kind) {
		return db.sql("select id from letter_sent where account_id = ? and kind = ? order by id desc limit 1")
				.params(account, kind.column())
				.query(Long.class)
				.optional();
	}
}
