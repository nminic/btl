package com.btl.portal.web;

import com.btl.portal.domain.rights.TheNamedSuperadmin;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * AN ACTIVATED MEMBERSHIP CONFIRMS THE MEMBER'S ADDRESS, AND THE LETTER OF A FIRST CONFIRMATION GOES WITH IT.
 *
 * <p>The owner, 19.12.2026 (PDL, „Ekran „Takmičari” u administraciji”), in his words: „Kad nekom odobrim
 * clanarinu, svakako ga racunaj kao da je adresa e-poste potvrdjena tom akcijom. moze?” Recorded with it: it
 * holds for every activation, „uplata, oslobođenje, balans, ponovno aktiviranje”, and, derived by the
 * coordinator, „Nalog bez adrese ili bez naloga se ne dira; potvrda se ne poništava stornom.” And the same
 * evening, chosen with the recommendation: „Pismo posle prve potvrde (odluka od 24.10.2026) odlazi pri
 * aktiviranju kad adresa pre toga nije bila potvrđena, da nijedan član ne ostane bez njega.”
 *
 * <p><b>Called beside every {@code insert into membership} an administrator's act writes</b>:
 * {@link BookingAPayment} (a payment from the row, from the old payments screen, from a line of a statement and
 * over an exemption), {@link GrantingASeason} (an exemption and an activation from the balance, from either
 * screen) and {@code MemberMembershipApi.reactivated}. The fourth statement that writes a membership,
 * {@code MyMembershipWriteApi.letHimIn}, is the member's own activation from his balance; he is signed in, and
 * nobody whose address is unconfirmed signs in ({@code SignIn.decide}), so his address is confirmed already and
 * nothing is called there. <b>The boundary, written down rather than found:</b> nothing makes a fifth statement
 * call this; the members who held a season before this rule are confirmed by V122, which sends no letter.
 *
 * <p><b>Only an empty column is written</b>, so an address confirmed earlier keeps its moment, the shape of
 * {@code PasswordResetApi} („{@code coalesce} and not a bare {@code now()}”). A competitor with no account
 * matches no row. Nothing empties the column again, so a cancellation leaves it as it is.
 *
 * <p><b>NEVER AN ADDRESS THE SETTINGS NAME AS THE SUPERADMIN'S</b> (review of PR 932, round 2; derived from the
 * owner's decision of 23.10.2026, PDL „Administracija ne sme da ispravi adresu pošte člana na adresu imenovanog
 * superadmina", whose cause is „put do lažnog superadmina"; my reasoning, not a new decision). The superadmin is
 * the account that carries a named address <i>and has confirmed it</i> ({@code TheNamedSuperadmin.covers}), and
 * confirming it here would be confirmation with no proof that anybody reads that mailbox: a registration at a named
 * address nobody holds yet, activated by a moderator, would hold every right there is. So the activation goes
 * through as it does for anybody, the season is written, and that address stays unconfirmed until its holder
 * confirms it by the link in his mail; no letter goes either, since none of its first sentences is true of an
 * address nobody confirmed. The cost: the member at a named address is not confirmed by an activation.
 *
 * <p><b>THE LETTER GOES ONCE PER ACCOUNT, BY CONSTRUCTION.</b> It is the letter of
 * {@link TheLetterAfterTheAddress}, sent only when THIS statement moved the column from empty, which is the rule
 * of the two roads that confirm an address the member himself proved ({@code EmailConfirmationApi},
 * {@code PasswordResetApi}): each sends it only when its own statement confirmed it. So a second activation, a
 * change of basis that writes the season again in the same transaction, and a link to confirm spent after the
 * activation all find the column written and send nothing.
 *
 * <p><b>AFTER THE ACTIVATION HAS COMMITTED, AND IN A TRANSACTION OF ITS OWN</b>, the shape
 * {@link TheLetterAfterTheAddress} asks of its callers („the confirmation is the member's and does not wait on
 * this, nor fail with it”): the letter is written in one new transaction and the row of its sending, where it has one, in
 * another, and the send stands between them, so no row of his is held while the relay is waited for (review of PR 989, N4: sent inside one,
 * it kept the member's sign-in waiting for the post). <b>A connection to the database is held, though</b>: the
 * committed transaction's own stays bound to the request until the send returns (review of PR 992, N3). An
 * activation refused or rolled back sends nothing, and a letter that fails costs the activation nothing. The callers are several and deep inside a route's transaction, so the
 * letter is put after that transaction's commit ({@link TransactionSynchronization#afterCommit}, the shape
 * {@code WhatFacebookHasRead} uses), and its own readings are new transactions, because at that point the committed
 * one is still bound to the thread.
 */
@Component
class AnActivationConfirmsTheAddress {

	private final JdbcClient db;

	private final TheLetterAfterTheAddress welcome;

	private final TransactionTemplate ofItsOwn;

	private final TheNamedSuperadmin superadmin;

	AnActivationConfirmsTheAddress(JdbcClient db, TheLetterAfterTheAddress welcome,
			PlatformTransactionManager transactions, TheNamedSuperadmin superadmin) {
		this.superadmin = superadmin;
		this.db = db;
		this.welcome = welcome;
		this.ofItsOwn = new TransactionTemplate(transactions);
		this.ofItsOwn.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
	}

	/**
	 * @param competitor {@code competitor.id} of the member whose season was just written, in the caller's
	 *                   transaction
	 */
	void of(long competitor) {
		/* The column is read first, under the hold, and written only when the address is not a named one: the
		   settings are not in the database, so the question cannot be put to the statement. The account is held
		   already, before the member's row, by every door that activates
		   (`BalanceBook.holdHisAccountAndTheOlderReferrerFirst`), and as hard as this asks and no harder: a stronger
		   hold here would be taken after the member's row, which is the order a deletion does not keep. */
		db.sql("select id, email from account where competitor_id = ? and email_confirmed_at is null"
						+ " for no key update")
				.param(competitor).query((row, i) -> new Unconfirmed(row.getLong(1), row.getString(2))).optional()
				.filter(account -> !superadmin.names(account.email()))
				.ifPresent(account -> {
					db.sql("update account set email_confirmed_at = now() where id = ?").param(account.id()).update();
					TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {

						@Override
						public void afterCommit() {
							welcome.sendAfterAnActivation(account.id(), ofItsOwn);
						}
					});
				});
	}

	private record Unconfirmed(long id, String email) {
	}
}
