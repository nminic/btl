package com.btl.portal.domain.course;

import tools.jackson.databind.JsonNode;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * THE NAME OF A PLACE IN LATIN LETTERS, which is the only script the portal is written in: as it stands there, or as Serbian
 * writes it, or its own Cyrillic letter for letter where every letter is one Serbian has, or as the world knows it. A place
 * known in none of these has no name here.
 */
final class LatinName {

	private static final List<String> AS_THE_WORLD_KNOWS_IT = List.of("int_name", "name:en");

	/** Vuk's thirty, each written as Serbian writes it in Latin. */
	private static final Map<Integer, String> SERBIAN = new HashMap<>();

	static {
		String cyrillic = "абвгдђежзијклљмнњопрстћуфхцчџш";
		List<String> latin = List.of("a", "b", "v", "g", "d", "đ", "e", "ž", "z", "i", "j", "k", "l", "lj", "m", "n", "nj",
				"o", "p", "r", "s", "t", "ć", "u", "f", "h", "c", "č", "dž", "š");

		for (int at = 0; at < latin.size(); at++) {
			String one = latin.get(at);
			SERBIAN.put((int) cyrillic.charAt(at), one);
			SERBIAN.put(Character.toUpperCase((int) cyrillic.charAt(at)),
					Character.toUpperCase(one.charAt(0)) + one.substring(1));
		}
	}

	private LatinName() {
	}

	static Optional<String> of(JsonNode tags) {
		String name = tags.path("name").asString("").strip();

		return Stream.concat(Stream.of(name, tags.path("name:sr-Latn").asString(""), inLatin(name)),
						AS_THE_WORLD_KNOWS_IT.stream().map(tag -> tags.path(tag).asString("")))
				.filter(LatinName::isLatin)
				.findFirst();
	}

	private static boolean isLatin(String name) {
		return !name.isBlank() && name.codePoints().filter(Character::isLetter)
				.allMatch(letter -> Character.UnicodeScript.of(letter) == Character.UnicodeScript.LATIN);
	}

	private static String inLatin(String name) {
		return name.codePoints().mapToObj(letter -> SERBIAN.getOrDefault(letter, Character.toString(letter)))
				.collect(Collectors.joining());
	}
}
