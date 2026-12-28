package com.btl.portal.domain.card;

import com.btl.portal.domain.card.WhatACardSays.Forms;

import java.util.ArrayList;
import java.util.List;

/**
 * THE WORDS ON THE CARD OF A TEAM AND ON THE CARD OF A LEAGUE, IN ONE LANGUAGE.
 *
 * <p>Owner, 27.12.2026: „Kartica za deljenje za tim i ligu, u istom izgledu kao kartica trke”. He gave the look and not the
 * words, so what stands on them is what their own pages already say to a visitor and nothing beside it: of a team its name, its
 * town and how many members it has (the head of its page), of a league its name, its season and how many events and races it
 * counts (the list of leagues). WHICH of those stand here is derived and not the owner's word.
 *
 * <p>Every word is the portal's, held to its dictionaries by {@code WhatATeamOrALeagueSaysTest}: „Tim”, „Sezona {season}”
 * and the counted nouns. A count of nought is left out, as the card of a profile leaves out a kind nobody has run.
 */
public final class WhatATeamOrALeagueSays {

	private final WhatACardSays language;
	private final boolean serbian;

	public WhatATeamOrALeagueSays(WhatACardSays language) {
		this.language = language;
		this.serbian = language == WhatACardSays.SERBIAN;
	}

	/** @param mark which picture stands in the ring and which circle of it, or null where the team has none */
	public EventCard.Face team(String name, String city, long members, String mark) {
		return face(serbian ? "Tim" : "Team", name, city, List.of(
				new Counted(members, serbian ? new Forms("član", "člana", "članova") : new Forms("member", "members", "members"))),
				mark);
	}

	/** @param mark as of a team */
	public EventCard.Face league(String name, int season, long events, long races, String mark) {
		return face((serbian ? "Sezona " : "Season ") + season, name, "", List.of(
				new Counted(events, serbian ? new Forms("događaj", "događaja", "događaja") : new Forms("event", "events", "events")),
				new Counted(races, serbian ? new Forms("trka", "trke", "trka") : new Forms("race", "races", "races"))), mark);
	}

	private record Counted(long count, Forms word) {
	}

	private EventCard.Face face(String pill, String name, String place, List<Counted> counts, String mark) {
		List<EventCard.Cell> cells = new ArrayList<>();

		for (Counted one : counts) {
			if (one.count() > 0) {
				cells.add(new EventCard.Cell(WhatAnEventSays.WHOLE, 1, language.count(one.count()),
						language.declined(one.word(), one.count())));
			}
		}

		return new EventCard.Face(pill, name, place, List.of(WhatAnEventSays.WHOLE), cells, WhatACardSays.ADDRESS, mark);
	}
}
