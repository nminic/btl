package com.btl.portal.web;

import com.btl.portal.domain.passport.PassportPage.Format;
import com.btl.portal.domain.passport.WhatAPassportSays;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpServletResponseWrapper;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.ServletWebRequest;

import java.io.IOException;
import java.util.Map;
import java.util.Optional;

/**
 * THE RUNNING PASSPORT OF WHOEVER ASKS, AS A PICTURE HE CAN POST.
 *
 * <p>PDL, 26.12.2026, „trkački pasoš". <b>Whose it is comes from the session and from nowhere else</b>: the address
 * names a measure and a language and no member, so there is no number to change into somebody else's.
 *
 * <p>The picture; 401 for a caller nobody knows, by the chain; 404 where there is no passport ({@link MyPassport}) and
 * for a measure or a language the portal does not have; and 503 while the server draws for others and the turn has not
 * come in time, and whenever there is no picture to send. No refusal carries the tag of a picture.
 *
 * <p><b>Asked again every time and sent again only when it changed.</b> {@code no-cache} with a tag of everything it
 * shows: a race added today is on the passport today, and the second asking of one screen, which is how the picture
 * reaches the telephone's own share, costs no second drawing.
 */
@RestController
class MePassportApi {

	private static final Map<String, Format> FORMATS = Map.of("feed", Format.FEED, "story", Format.STORY);

	private final MemberOfAccount members;
	private final MyPassport passport;

	MePassportApi(MemberOfAccount members, MyPassport passport) {
		this.members = members;
		this.passport = passport;
	}

	@GetMapping("/api/me/passport/{format}/{language}.jpg")
	ResponseEntity<byte[]> passport(@AuthenticationPrincipal WhoIsAsking.Member asking, @PathVariable String format,
			@PathVariable String language, HttpServletRequest request, HttpServletResponse response) throws IOException {
		Optional<MyPassport.Shown> his = Optional.ofNullable(FORMATS.get(format))
				.flatMap(measure -> WhatAPassportSays.of(language)
						.flatMap(says -> Optional.ofNullable(members.competitorId(asking.account()))
								.flatMap(member -> passport.of(member, measure, says))));

		if (his.isEmpty()) {
			return PhotoApi.nothingIsHere(response);
		}

		CacheControl askedAgain = CacheControl.noCache().cachePrivate();
		String tag = "\"" + his.get().page().digest() + "\"";

		/* Before anything is drawn, which is what the tag is for. */
		if (new ServletWebRequest(request, withoutATag(response)).checkNotModified(tag)) {
			response.setHeader(HttpHeaders.ETAG, tag);
			response.setHeader(HttpHeaders.CACHE_CONTROL, askedAgain.getHeaderValue());
			return null;
		}

		SmallPictures.Answer answer = passport.drawn(his.get());

		if (answer.cut().isEmpty()) {
			response.sendError(HttpStatus.SERVICE_UNAVAILABLE.value());
			return null;
		}

		return ResponseEntity.ok().contentType(MediaType.IMAGE_JPEG).cacheControl(askedAgain).eTag(tag)
				.body(answer.cut().get().bytes());
	}

	/**
	 * The response as the question „has it changed" is given it. Spring writes the tag on it whatever the answer is, and
	 * the answer may still be a refusal, which must not carry the tag of a picture it did not send; so the tag is kept
	 * off here and written by the two answers that have one.
	 */
	private static HttpServletResponse withoutATag(HttpServletResponse response) {
		return new HttpServletResponseWrapper(response) {
			@Override
			public void setHeader(String name, String value) {
				if (!HttpHeaders.ETAG.equalsIgnoreCase(name)) {
					super.setHeader(name, value);
				}
			}

			@Override
			public void addHeader(String name, String value) {
				if (!HttpHeaders.ETAG.equalsIgnoreCase(name)) {
					super.addHeader(name, value);
				}
			}
		};
	}
}
