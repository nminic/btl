package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE TWO QUESTIONS A LIST ASKS ABOUT EVERY ROW AT ONCE ARE ANSWERED FOR A LIST OF NOBODY WITHOUT A STATEMENT.
 *
 * <p>{@link BalanceBook#forEveryOneOf} and {@link LeavingBeforeBecomingAMember#whoOf} each build {@code in (...)}
 * over the keys they are given, and {@code in ()} is not valid SQL, so each answers an empty list before it builds
 * one; their own notes say so. The list of the screen Takmičari ({@link RosterApi}) asks both, and it is empty on a
 * portal nobody has registered on yet. Until phase 5d (PDL P7) the list of who owes of the old screen Uplate reached
 * both with nobody on it ({@code whenEverybodyHasAMembershipForTheSeasonTheListIsEmptyAndStillAnAnswer}); that list
 * went with its screen, so the two answers are asked here, of the two classes themselves.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class AListOfNobodyIsAnsweredWithoutAStatementTest {

	@Autowired
	private BalanceBook book;

	@Autowired
	private LeavingBeforeBecomingAMember neverMembers;

	@Test
	void theBooksOfNobodyAreNoBooks() {
		assertThat(book.forEveryOneOf(Map.of())).isEmpty();
	}

	@Test
	void nobodyOfNobodyMayBeDeleted() {
		assertThat(neverMembers.whoOf(Set.of())).isEmpty();
	}
}
