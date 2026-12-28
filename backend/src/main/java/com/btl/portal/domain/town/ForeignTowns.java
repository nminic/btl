package com.btl.portal.domain.town;

import java.util.List;

/**
 * THE FOREIGN TOWNS THE PORTAL CALLS BY TWO NAMES (owner, 27.12.2026): „Beč" on the Serbian portal and „Vienna" on the
 * English one, the 44 towns of the list he approved (V152) and the
 * six of Greece and America with a town in brackets (owner, 28.12.2026, V154) and seven more of America, Japan and
 * Austria with one (owner, 28.12.2026, V155), Naples (owner, 28.12.2026, V157), and Warsaw, Alicante,
 * Rio de Janeiro and Shanghai (owner, 28.12.2026, V158), by their marks ({@code geonames_id}).
 *
 * <p>Every other town is written the same in both languages, although the codebook holds an English name of many: Beograd
 * is „Beograd" on the English portal too, where the browser writes it so ({@code townShown.ts}), and what the server writes
 * into a title, a card or a map has to say what the page it leads to says.
 */
public final class ForeignTowns {

	public static final List<Long> MARKS = List.of(
			264371L, 3044774L, 3044681L, 7522499L, 726287L, 2761369L, 2766824L, 2774326L,
			2766429L, 2800866L, 146400L, 146384L, 146268L, 146214L, 3067696L, 2867714L,
			2910831L, 2925533L, 2618425L, 3128760L, 2509954L, 2514256L, 2988507L, 2990440L,
			281184L, 3169070L, 3173435L, 3176959L, 3165185L, 1850147L, 2562305L, 2756253L,
			2747891L, 3094802L, 2267057L, 524901L, 498817L, 2673730L, 2666199L, 1668341L,
			5128581L, 5368361L, 4887398L, 5391959L,
			261414L, 5125771L, 5112540L, 5101798L, 5352423L, 5367929L,
			4883817L, 4885565L, 4509177L, 4921100L, 5336477L, 8715035L,
			2766447L,
			3172394L,
			756135L, 2521978L, 3451190L, 1796236L);

	private ForeignTowns() {
	}

	/**
	 * @param mark    the town of the codebook, or null for one somebody typed
	 * @param english the English name the codebook holds of it, or null
	 * @return the name the English portal writes the town by where it is not the Serbian one, and null otherwise
	 */
	public static String englishName(Long mark, String english) {
		return mark != null && MARKS.contains(mark) ? english : null;
	}
}
