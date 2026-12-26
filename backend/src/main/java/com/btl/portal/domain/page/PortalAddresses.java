package com.btl.portal.domain.page;

import java.util.List;
import java.util.regex.Pattern;

/**
 * THE ADDRESSES OF THE PORTAL A WRITTEN PAGE MAY LINK TO, so that a link to a page that does not exist is refused before
 * it is published and not found by a reader.
 *
 * <p>The addresses are declared in {@code frontend/src/app/routes.ts} and this is a second copy of them, which only a
 * floor can keep honest: {@code PortalAddressesTest} reads that file and asks that the two are the same list, in both
 * directions, without the administration. {@code :} stands for a value (a member number, the address of an event). Whether
 * a member or an event of that name exists is not asked.
 */
public final class PortalAddresses {

	static final List<String> PAGES = List.of("", "takmicari", "tabela", "top-liste", "lige", "kalendar", "timovi",
			"registracija", "prijava", "nova-lozinka", "potvrda-adrese", "potvrda-nove-adrese", "zaboravljena-lozinka", "novi-tim",
			"kalendar-u-telefonu", "google-kalendar", "moj-profil",
			"moji-podaci", "moji-rezultati", "moja-clanarina", "poruke", "podesavanja", "pravilnik", "politika-privatnosti",
			"uslovi-koriscenja", "takmicar/:", "takmicar/:/priznanja", "takmicar/:/podaci", "kalendar/dan/:",
			"kalendar/:/prijava", "kalendar/:/rezultati", "kalendar/:/ocena", "kalendar/:", "tim/:/izmena", "tim/:",
			"liga/:", "poruke/:", "registracija/:", "rezultat/novi", "ranije-verzije/:", "ranije-verzije/:/:");

	/** The documents served beside the application, {@code frontend/public}. */
	static final List<String> FILES = List.of("BTL%20Statut.pdf");

	private static final List<Pattern> KNOWN = PAGES.stream()
			.map(page -> Pattern.compile(page.replace(":", "[^/]+")))
			.toList();

	private PortalAddresses() {
	}

	/** Whether the portal has this address, given as a link writes it: with the slash in front, and a query or a
	 *  fragment behind it allowed. */
	public static boolean has(String address) {
		String path = address.substring(1).split("[?#]", 2)[0];

		return FILES.contains(path) || KNOWN.stream().anyMatch(known -> known.matcher(path).matches());
	}
}
