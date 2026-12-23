package com.btl.portal.domain.page;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The floors under the two lists the check of a written page's links copies from the frontend: the addresses the portal
 * has, and what the page draws as a link.
 */
class PortalAddressesTest {

	private static final Path FRONTEND = Path.of("..", "frontend");

	private static final Pattern A_CONSTANT = Pattern.compile("(?m)^export const ([A-Z_]+) = '([^']*)'");

	private static final Pattern A_PATH = Pattern.compile("\\bpath: (?:'([^']*)'|([A-Z_]+))");

	private static String read(String file) throws IOException {
		return Files.readString(FRONTEND.resolve(file), StandardCharsets.UTF_8).replace("\r\n", "\n");
	}

	/**
	 * The administration is left out by its first word, so the screens it gains and loses do not come here. Everything else
	 * that the router declares is in the list, and nothing that it does not.
	 */
	@Test
	void theListIsEveryAddressTheFrontendDeclaresOutsideTheAdministration() throws IOException {
		String routes = read("src/app/routes.ts");
		Map<String, String> constants = new HashMap<>();
		Matcher constant = A_CONSTANT.matcher(routes);

		while (constant.find()) {
			constants.put(constant.group(1), constant.group(2));
		}

		Set<String> declared = new TreeSet<>();
		Matcher path = A_PATH.matcher(routes);

		while (path.find()) {
			String address = path.group(1) == null ? constants.get(path.group(2)) : path.group(1);

			assertThat(address).as("path: %s is no constant this file declares", path.group(2)).isNotNull();

			if (!address.startsWith("administracija")) {
				declared.add(address.replaceAll(":[A-Za-z]+", ":"));
			}
		}

		assertThat(declared).hasSizeGreaterThan(30);
		assertThat(new TreeSet<>(PortalAddresses.PAGES)).isEqualTo(declared);
		assertThat(PortalAddresses.PAGES).doesNotHaveDuplicates();
	}

	@Test
	void theDocumentsAreTheOnesServedBesideTheApplication() throws IOException {
		try (var files = Files.list(FRONTEND.resolve("public"))) {
			List<String> documents = files.map(file -> file.getFileName().toString()).filter(name -> name.endsWith(".pdf")).toList();

			assertThat(PortalAddresses.FILES.stream().map(file -> URLDecoder.decode(file, StandardCharsets.UTF_8)))
					.containsExactlyInAnyOrderElementsOf(documents);
		}
	}

	/**
	 * WHAT THE PAGE DRAWS AS A LINK, as it is written in the frontend, word for word without its comments. The server lets
	 * through what this function draws ({@link WrittenLinks}), and a test here cannot run it, so its source is held:
	 * a scheme added to it and a scheme taken out of it both stop here, and whoever changed it changes
	 * {@link WrittenLinks#isDrawn} with it and then this text. What the two answer is compared in {@link WrittenLinksTest}.
	 */
	@Test
	void whatMayBeALinkIsWhatThePageDrawsAsOne() throws IOException {
		String source = read("src/components/markdownText.ts");
		int from = source.indexOf("export function addressOf(");

		assertThat(from).isPositive();

		String function = source.substring(from, source.indexOf("\n}\n", from) + 2)
				.replaceAll("(?s)/\\*.*?\\*/", "").replaceAll("\\s+", " ").strip();

		assertThat(function).isEqualTo("export function addressOf( url: string, hostChecked: boolean, )"
				+ ": { inside: boolean; href: string } | undefined {"
				+ " if (url.startsWith('/') && !/^\\/[/\\\\]/.test(url)) {"
				+ " return { inside: !/\\.[a-z0-9]{2,4}(?=$|[?#])/i.test(url), href: url } }"
				+ " if (url.startsWith('mailto:')) {"
				+ " return !hostChecked || mailOf(url.slice('mailto:'.length)) === url ? { inside: false, href: url } : undefined }"
				+ " if (url.startsWith('https://') || url.startsWith('http://')) {"
				+ " return !hostChecked || opensAsTyped(url) !== undefined ? { inside: false, href: url } : undefined }"
				+ " return undefined }");

		assertThat(source).as("the shape a link is written in, which WrittenLinks reads mark by mark")
				.contains("\\]\\(([^)\\s]+)\\)");
		assertThat(source).contains("export const MARKER = '" + PageDraftChecks.MARKER + "'");
	}
}
