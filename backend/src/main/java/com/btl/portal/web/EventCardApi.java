package com.btl.portal.web;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;

/**
 * THE CARD AN EVENT IS SHARED WITH, asked for by its name (owner, 27.12.2026: „Prihvatam logo kao znak lige, kreni sa
 * izradom”). It is answered exactly as the card of a profile is ({@link CompetitorCardApi#answered}): the picture for a
 * day, „not now” while another card is being drawn, and one and the same 404 for a name of the wrong shape and for an event
 * that is not in the calendar.
 */
@RestController
class EventCardApi {

	private final EventCards cards;

	EventCardApi(EventCards cards) {
		this.cards = cards;
	}

	@GetMapping(EventCards.ASKED_AT)
	ResponseEntity<byte[]> card(@PathVariable String card, HttpServletResponse response) throws IOException {
		return CompetitorCardApi.answered(cards.card(card), response);
	}
}
