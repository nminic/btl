package com.btl.portal.web;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * THE MEMBER A SIGNED IN ACCOUNT BELONGS TO, IF IT BELONGS TO ONE AT ALL.
 *
 * <p>V23 gives {@code account} a {@code competitor_id}, nullable on purpose - „Empty for
 * a moderator who does not race, which is the ordinary case and not a fault" (owner,
 * 14.09.2026). Until this class nothing asked for it: {@link MeApi} says so in as many
 * words, „What keeps the number out of here is therefore no longer that it cannot be
 * found but that nothing has asked for it." This is the first thing that asks, because
 * the inbox is not a fact about an account, it is a fact about the member the account
 * happens to belong to, and {@code message.to_id} points at {@code competitor} and never at
 * {@code account}. The notification switches were the second such fact until V48 removed
 * them; the sentence is unchanged by their going, because it was never about how many
 * callers there were.
 *
 * <p><b>Why this does not live on {@link WhoIsAsking.Member}.</b> That record is handed
 * to every controller on every request whether the route wants it or not, and its own
 * javadoc gives the reason a member number is not on it: a moderator who does not race
 * would carry a null field every reader has to branch around. Reading it here instead,
 * on the one or two routes that actually need it, is the shape that javadoc invites: „a
 * resource that needs the member reads him by the account it already has."
 *
 * <p><b>Why this lives in {@code web} and not in {@code domain.account}.</b> Nothing under
 * {@code domain} touches {@link JdbcClient} anywhere in this codebase; the database is
 * read from this layer alone. This is a lookup and not a rule, so there is nothing for
 * {@code domain} to hold.
 *
 * <p><b>A shared home rather than one query written many times.</b> {@link InboxApi},
 * {@link InboxWriteApi}, {@link MeApi}, {@link MyMembershipApi} and a dozen others need
 * exactly this fact and nothing more, so it is asked once here (ADL A8's own reasoning
 * about „Odgovara jedno mesto", applied to a lookup instead of a right) rather than as the
 * same one-column {@code select} sitting in every one of them, free to drift apart the day
 * one is edited and the rest are not.
 */
@Component
class MemberOfAccount {

	private final JdbcClient db;

	MemberOfAccount(JdbcClient db) {
		this.db = db;
	}

	/**
	 * @param account {@code account.id}, read off {@link WhoIsAsking.Member} - never a
	 *                value the caller supplies, for the same reason {@link WhatHeMayDo}
	 *                reads the session and not the request
	 * @return {@code account.competitor_id}, or {@code null} for an account that names no
	 *         member and for one that is GONE: {@link WhoIsAsking} resolved it to get this far,
	 *         and it can be deleted between that and this question (review of PR 996, N2, a 500
	 *         until then). An account that is not there names nobody, so he is told what every
	 *         account that names nobody is told.
	 *
	 *         <p>Read through {@code .optional()} rather than {@code .single()}, which refuses a
	 *         null result outright even though exactly one row came back (measured 17.09.2026),
	 *         and that is the ordinary case this method exists for.
	 */
	Long competitorId(long account) {
		return db.sql("select competitor_id from account where id = ?")
				.param(account)
				.query(Long.class)
				.optional()
				.orElse(null);
	}

	/**
	 * THE NAME TO FREEZE BESIDE A RECORD OF WHO DID SOMETHING, and it is here rather than in each
	 * caller for the reason this class's own note gives about one lookup in one place.
	 *
	 * <p><b>Why a name is ever copied out of {@code account} at all.</b> V16 keeps
	 * {@code payment.recorded_by_name} beside {@code payment.recorded_by} because the key is
	 * {@code on delete set null} and the record must still say who wrote it once the account is
	 * gone; V38 keeps {@code balance_entry.recorded_by_name} for the identical reason, and ADL asks
	 * for „ko" in the book in those words. So the same one-column {@code select} was needed in two
	 * controllers, which is exactly what this class exists to prevent.
	 *
	 * @param account {@code account.id}, read off {@link WhoIsAsking.Member} and never from a
	 *                request
	 * @return first and last name with one space between them. Never blank, which
	 *         {@code account_first_name_not_blank} and {@code account_last_name_not_blank} (V6, and
	 *         the columns B56 made NOT NULL) are what guarantee rather than anything here.
	 *
	 *         <p><b>An account that is GONE has no name to write, and unlike {@link #competitorId} there is
	 *         no answer for it</b>: every caller writes the name beside the account's key, most of the columns
	 *         refuse an empty one, and the key would point at nobody. So the request is taken back whole and
	 *         answered 404, by {@code sendError} as {@link RightsAtTheDoor} answers a right that is missing: a
	 *         deleted account holds none any more (ADL A8). Until then it was a 500.
	 *
	 *         <p>{@code for key share} is the hold the foreign key of that row asks for a moment later. Taken
	 *         here, a deletion that comes between the name and the row waits for the write instead of leaving
	 *         it a key that points at nobody.
	 * @throws ResponseStatusException 404, when the account was deleted while it was being answered
	 */
	String nameOf(long account) {
		return db.sql("select first_name || ' ' || last_name from account where id = ? for key share")
				.param(account)
				.query(String.class)
				.optional()
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
	}
}
