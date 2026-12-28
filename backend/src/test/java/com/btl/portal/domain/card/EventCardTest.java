package com.btl.portal.domain.card;

import com.btl.portal.domain.card.EventCard.Cell;
import com.btl.portal.domain.card.EventCard.Face;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * THE CARD OF AN EVENT AS IT IS DRAWN, MEASURED ON ITS PIXELS, as {@link CompetitorCardTest} measures the card of a profile:
 * the size and the weight, the ring by how many races there are, the logo in it, and that nothing typed runs past its
 * column. With a folder in {@code BTL_CARDS_SHOWN} every card drawn here is written there, to be looked at beside the draft.
 */
class EventCardTest {

	private static final List<Cell> THREE = List.of(new Cell("marathon", 1, "42,2 km", "maraton"),
			new Cell("half", 1, "21,1 km", "polumaraton"), new Cell("short", 1, "10 km", "kraća trka"));

	private static Face face(String name, List<String> ring, List<Cell> cells) {
		return new Face("17. i 18. april 2027.", name, "Beograd, Srbija", ring, cells, WhatACardSays.ADDRESS);
	}

	private static BufferedImage drawn(String called, Face face) throws IOException {
		byte[] jpeg = EventCard.jpeg(face);
		String folder = System.getenv("BTL_CARDS_SHOWN");

		if (folder != null) {
			Files.write(Path.of(folder, "kartica-trke-" + called + ".jpg"), jpeg);
		}

		assertThat(jpeg.length).as("heavier than WhatsApp takes").isLessThan(CompetitorCard.AT_MOST_BYTES);

		return ImageIO.read(new ByteArrayInputStream(jpeg));
	}

	/** The colour of the ring at an hour of its clock face. */
	private static Color ringAt(BufferedImage card, double degrees) {
		double angle = Math.toRadians(degrees);

		return new Color(card.getRGB((int) Math.round(330 + 208 * Math.sin(angle)), (int) Math.round(315 - 208 * Math.cos(angle))));
	}

	private static void isAbout(Color found, Color meant) {
		assertThat(Math.abs(found.getRed() - meant.getRed()) + Math.abs(found.getGreen() - meant.getGreen())
				+ Math.abs(found.getBlue() - meant.getBlue())).as("%s is not %s", found, meant).isLessThan(40);
	}

	@Test
	void theRingHasOneSliceForEachRaceAndAllOfThemAreAlikeInLength() throws IOException {
		BufferedImage card = drawn("maraton", face("Beogradski maraton", List.of("marathon", "half", "short"), THREE));

		assertThat(card.getWidth()).isEqualTo(1200);
		assertThat(card.getHeight()).isEqualTo(630);
		isAbout(new Color(card.getRGB(600, 2)), CompetitorCard.GOLD);
		isAbout(ringAt(card, 60), CompetitorCard.KIND_COLOURS.get("marathon"));
		isAbout(ringAt(card, 112), CompetitorCard.KIND_COLOURS.get("marathon"));
		isAbout(ringAt(card, 120), CompetitorCard.BACKGROUND);
		isAbout(ringAt(card, 128), CompetitorCard.KIND_COLOURS.get("half"));
		isAbout(ringAt(card, 300), CompetitorCard.KIND_COLOURS.get("short"));
		isAbout(ringAt(card, 0), CompetitorCard.BACKGROUND);
	}

	@Test
	void oneRaceHasTheWholeRingAndATrainingTheWholeRingInGoldAndSoHasAnEventNobodyHasEnteredTheRacesOf() throws IOException {
		BufferedImage one = drawn("jedna-trka", face("Memorijal „Dragutin Tomašević”", List.of("short"),
				List.of(new Cell("short", 1, "10 km", "kraća trka, start u 18:00"))));
		BufferedImage training = drawn("trening", face("BTL sredom", List.of("whole"),
				List.of(new Cell("whole", 1, "Trening", "početak u 18:00"))));
		BufferedImage empty = drawn("bez-trka", face("Zimski kros", List.of(), List.of()));

		for (double at : new double[] {0, 90, 180, 270}) {
			isAbout(ringAt(one, at), CompetitorCard.KIND_COLOURS.get("short"));
			isAbout(ringAt(training, at), CompetitorCard.GOLD);
			isAbout(ringAt(empty, at), CompetitorCard.GOLD);
		}
	}

	@Test
	void theKindsTheProfileDoesNotHaveHaveTheirOwnColour() throws IOException {
		BufferedImage card = drawn("vreme", face("Ultramaraton Palić", List.of("time", "unmeasured"),
				List.of(new Cell("time", 1, "24 h", "vremenska trka"), new Cell("unmeasured", 1, "Trka", "bez zadate dužine"))));

		isAbout(ringAt(card, 90), CompetitorCard.TEXT);
		isAbout(ringAt(card, 270), CompetitorCard.MUTED);
	}

	/** The logo is the one of the portal, byte for byte, and it stands in the ring. */
	@Test
	void theLogoOfTheLeagueStandsInTheRing() throws IOException {
		assertThat(EventCard.class.getResourceAsStream("/card/btl-logo-640.jpg").readAllBytes())
				.isEqualTo(Files.readAllBytes(Path.of("..", "frontend", "public", "btl-logo-640.jpg")));

		BufferedImage card = drawn("logo", face("Beogradski maraton", List.of("short"), THREE));
		BufferedImage logo = EventCard.picture("/card/btl-logo-640.jpg");
		int differ = 0;

		for (int y = 40; y < 600; y += 40) {
			for (int x = 40; x < 600; x += 40) {
				if (Math.hypot(x - 320, y - 320) < 290) {
					Color there = new Color(card.getRGB(146 + Math.round(x * 0.575f), 131 + Math.round(y * 0.575f)));
					Color meant = new Color(logo.getRGB(x, y));
					differ += Math.abs(there.getRed() - meant.getRed()) + Math.abs(there.getGreen() - meant.getGreen()) > 90 ? 1 : 0;
				}
			}
		}

		assertThat(differ).as("points of the logo that are not in the ring").isLessThan(25);
		assertThatThrownBy(() -> EventCard.picture("/card/none.jpg")).isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> EventCard.picture("/card/broken.jpg")).isInstanceOf(UncheckedIOException.class);
	}

	private static Face marked(String days, String name, String place, List<Cell> cells, String mark) {
		return new Face(days, name, place, List.of("whole"), cells, WhatACardSays.ADDRESS, mark);
	}

	/** A mark stands where the logo does, cut to its circle, on the ground of the team's page where it has holes. */
	@Test
	void aMarkStandsInTheRingInPlaceOfTheLogo() throws IOException {
		BufferedImage mark = new BufferedImage(CompetitorCard.PORTRAIT, CompetitorCard.PORTRAIT, BufferedImage.TYPE_INT_ARGB);
		Graphics2D pen = mark.createGraphics();
		pen.setColor(Color.RED);
		pen.fillRect(0, 0, CompetitorCard.PORTRAIT, CompetitorCard.PORTRAIT / 2);
		pen.dispose();

		BufferedImage card = ImageIO.read(new ByteArrayInputStream(EventCard.jpeg(
				marked("Tim", "Dunavski trkači", "Novi Sad", List.of(new Cell("whole", 1, "9", "članova")), "a mark"), mark)));

		isAbout(new Color(card.getRGB(330, 200)), Color.RED);
		isAbout(new Color(card.getRGB(330, 430)), CompetitorCard.SURFACE);
		isAbout(new Color(card.getRGB(158, 143)), CompetitorCard.BACKGROUND);

		for (double at : new double[] {0, 90, 180, 270}) {
			isAbout(ringAt(card, at), CompetitorCard.GOLD);
		}
	}

	/** A league is in no town: what stands under its name moves up into the room of the line, and the whole stays in the middle. */
	@Test
	void withNoTownTheLineTakesNoRoom() throws IOException {
		List<Cell> one = List.of(new Cell("whole", 1, "10", "događaja"));
		int[] with = goldInTheColumn(drawn("sa-mestom", marked("Sezona 2027", "RunTrace", "Beograd", one, null)));
		int[] without = goldInTheColumn(drawn("bez-mesta", marked("Sezona 2027", "RunTrace", "", one, null)));

		/* The first and the last row of gold right of the ring: the top of the pill and the foot of the dot. */
		assertThat(without[0] - with[0]).isBetween(28, 31);
		assertThat(with[1] - without[1]).isBetween(28, 31);
	}

	private static int[] goldInTheColumn(BufferedImage card) {
		int[] rows = {-1, -1};

		for (int y = 20; y < 560; y++) {
			Color there = new Color(card.getRGB(611, y));

			if (Math.abs(there.getRed() - 0xf0) + Math.abs(there.getGreen() - 0xc9) + Math.abs(there.getBlue() - 0x4a) < 40) {
				rows[0] = rows[0] < 0 ? y : rows[0];
				rows[1] = y;
			}
		}

		return rows;
	}

	@Test
	void nothingTypedRunsPastTheColumn() throws IOException {
		List<Cell> four = List.of(new Cell("ultra", 1, "12.345,6 km", "ultramaraton sa veoma dugim opisom"),
				new Cell("ultra", 1, "108,2 km", "uspon 4.120 m"), new Cell("ultra", 1, "59,6 km", "uspon 2.140 m"),
				new Cell("rest", 1, "još 10", "trka"));
		BufferedImage card = drawn("najduze", new Face("30. septembar i 1. novembar 2027. i još malo", "W".repeat(60) + " " + "W".repeat(50),
				"Mesto sa imenom koje nikako ne može da stane u jedan red, Bosna i Hercegovina", List.of("ultra", "ultra"), four,
				WhatACardSays.ADDRESS));

		for (int y = 10; y < 625; y++) {
			for (int x = 1145; x < 1200; x++) {
				isAbout(new Color(card.getRGB(x, y)), CompetitorCard.BACKGROUND);
			}
		}
	}

	private static EventCard.Name nameOf(String name) {
		Graphics2D pen = CompetitorCard.penOn(new BufferedImage(10, 10, BufferedImage.TYPE_INT_RGB));

		try {
			return EventCard.nameOf(pen, name);
		} finally {
			pen.dispose();
		}
	}

	/** On one line as long as it can stay large, then on two as even as they can be, and then cut. */
	@Test
	void aNameIsOnOneLineOrOnTwoAndNeverOnThree() throws IOException {
		assertThat(nameOf("Kros")).isEqualTo(new EventCard.Name(List.of("Kros"), 72));
		assertThat(nameOf("Kros oko Avalske").lines()).hasSize(1);
		assertThat(nameOf("Kros oko Avalske").size()).isBetween(62, 71);
		assertThat(nameOf("Beogradski maraton")).isEqualTo(new EventCard.Name(List.of("Beogradski", "maraton"), 62));
		assertThat(nameOf("ZAGREB21, Zagrebački proljetni polumaraton").lines())
				.containsExactly("ZAGREB21, Zagrebački", "proljetni polumaraton");
		assertThat(nameOf("ZAGREB21, Zagrebački proljetni polumaraton").size()).isBetween(44, 61);
		assertThat(nameOf("Internacionalnopolumaraton").lines()).hasSize(1);
		assertThat(nameOf("Internacionalnopolumaraton").size()).isBetween(35, 61);

		String long_ = "Međunarodni memorijalni planinski maraton prijateljstva i saradnje opština jugoistočne Srbije";

		assertThat(nameOf(long_).lines()).containsExactly("Međunarodni memorijalni", long_.substring(24));
		assertThat(nameOf(long_).size()).isEqualTo(44);
		assertThat(nameOf("W".repeat(60))).isEqualTo(new EventCard.Name(List.of("W".repeat(60)), 44));
		drawn("dugo-ime", face("ZAGREB21, Zagrebački proljetni polumaraton", List.of("half", "short", "short"), THREE));
		drawn("predugo-ime", face(long_, List.of("half", "short", "short"), THREE));
	}

	@Test
	void everythingDrawnIsInTheDigestAndNothingElseIs() {
		Face face = face("Kros", List.of("short"), THREE);
		List<Face> others = new ArrayList<>(List.of(
				new Face("18. april 2027.", face.name(), face.place(), face.ring(), face.cells(), face.address()),
				new Face(face.days(), "Kros 2", face.place(), face.ring(), face.cells(), face.address()),
				new Face(face.days(), face.name(), "Niš, Srbija", face.ring(), face.cells(), face.address()),
				new Face(face.days(), face.name(), face.place(), List.of("half"), face.cells(), face.address()),
				new Face(face.days(), face.name(), face.place(), List.of("short", "short"), face.cells(), face.address()),
				new Face(face.days(), face.name(), face.place(), face.ring(), THREE.subList(0, 2), face.address()),
				new Face(face.days(), face.name(), face.place(), face.ring(), face.cells(), "elsewhere"),
				new Face(face.days(), face.name(), face.place(), face.ring(), face.cells(), face.address(), "a mark"),
				new Face(face.days(), face.name(), face.place(), face.ring(), face.cells(), face.address(), "another mark")));
		others.add(face("Kros", List.of("short"), List.of(new Cell("marathon", 1, "42,2 km", "uspon 5 m"), THREE.get(1), THREE.get(2))));
		others.add(face("Kros", List.of("short"), List.of(new Cell("marathon", 1, "42,3 km", "maraton"), THREE.get(1), THREE.get(2))));
		others.add(face("Kros", List.of("short"), List.of(new Cell("ultra", 1, "42,2 km", "maraton"), THREE.get(1), THREE.get(2))));

		assertThat(others).extracting(Face::digest).doesNotContain(face.digest()).doesNotHaveDuplicates();
		assertThat(face("Kros", List.of("short"), THREE).digest()).isEqualTo(face.digest());
	}
}
