package com.btl.portal.web;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;

/**
 * THE CARD A TEAM AND A LEAGUE ARE SHARED WITH, asked for by its name (owner, 27.12.2026: „Kartica za deljenje za tim i ligu, u
 * istom izgledu kao kartica trke”). Answered exactly as the card of a profile and of an event is
 * ({@link CompetitorCardApi#answered}), and one and the same 404 for a name of the wrong shape, for a team that is not there
 * and for a league a visitor may not see.
 */
@RestController
class TeamAndLeagueCardApi {

	private final TeamAndLeagueCards cards;

	TeamAndLeagueCardApi(TeamAndLeagueCards cards) {
		this.cards = cards;
	}

	@GetMapping(TeamAndLeagueCards.A_TEAM_ASKED_AT)
	ResponseEntity<byte[]> team(@PathVariable String card, HttpServletResponse response) throws IOException {
		return CompetitorCardApi.answered(cards.teamCard(card), response);
	}

	@GetMapping(TeamAndLeagueCards.A_LEAGUE_ASKED_AT)
	ResponseEntity<byte[]> league(@PathVariable String card, HttpServletResponse response) throws IOException {
		return CompetitorCardApi.answered(cards.leagueCard(card), response);
	}
}
