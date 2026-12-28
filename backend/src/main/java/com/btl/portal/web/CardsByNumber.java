package com.btl.portal.web;

import com.btl.portal.domain.card.EventCard;
import com.btl.portal.domain.card.WhatACardSays;
import com.btl.portal.domain.photo.SmallPicture;

import java.awt.image.BufferedImage;
import java.util.Optional;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * HOW THE CARD OF AN EVENT, OF A TEAM AND OF A LEAGUE IS NAMED AND DRAWN IN ITS TURN, written once for the three.
 *
 * <p>The name is the number of the row, the language, the version of the drawing and sixteen hexadecimal characters of the
 * digest of what is drawn, for instance {@code 17-sr1-0f3a9c2b7d4e6a18}: {@link CompetitorCards}' shape, whose note says why.
 * Only the number and the language are read off it; the digest has to be of the right shape and no more.
 */
final class CardsByNumber {

	private static final Pattern A_NAME = Pattern.compile("^([0-9]{1,18})-(sr|en)[1-9][0-9]{0,3}-[0-9a-f]{16}$");

	private static final int SHORT = 16;

	private CardsByNumber() {
	}

	/** Whose card a name asks for, and in which language. */
	record Asked(long id, WhatACardSays language) {
	}

	/** What a name asks for, or nothing for a name of another shape. */
	static Optional<Asked> read(String name) {
		Matcher spelt = A_NAME.matcher(name);

		return spelt.matches()
				? Optional.of(new Asked(Long.parseLong(spelt.group(1)), WhatACardSays.of(spelt.group(2)).orElseThrow()))
				: Optional.empty();
	}

	/** The address of a card as it stands now. */
	static String addressOf(String folder, long id, WhatACardSays language, EventCard.Face face) {
		return folder + id + "-" + language.code() + EventCard.DESIGN + "-" + face.digest().substring(0, SHORT) + ".jpg";
	}

	/** The card itself, out of the one queue and the one memory every card of the portal stands in. */
	static CompetitorCards.Answer drawn(SmallPictures drawings, EventCard.Face face, Supplier<BufferedImage> mark) {
		return CompetitorCards.answerOf(drawings.of(new SmallPictures.Key(face.digest(), "event"),
				() -> Optional.of(new SmallPicture.Cut(EventCard.jpeg(face, mark.get()), "image/jpeg"))));
	}
}
