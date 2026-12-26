package com.btl.portal.web;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;

import java.io.IOException;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Which failure of handing the answer over lets the letter go on, and which is still seen. */
class AnsweredBeforeTheLetterTest {

	@Test
	void aConnectionThatIsGoneIsNotAFailureOfTheRequest() {
		MockHttpServletResponse gone = new MockHttpServletResponse() {
			@Override
			public void flushBuffer() {
				sneaky(new IOException("reset"));
			}
		};

		assertThatCode(() -> AnsweredBeforeTheLetter.with(gone, "secret")).doesNotThrowAnyException();
	}

	@Test
	void anythingElseIsThrownAsBefore() {
		MockHttpServletResponse broken = new MockHttpServletResponse() {
			@Override
			public void flushBuffer() {
				throw new IllegalStateException("not the connection");
			}
		};

		assertThatThrownBy(() -> AnsweredBeforeTheLetter.with(broken, "secret")).isInstanceOf(IllegalStateException.class);
	}

	/** {@code MockHttpServletResponse#flushBuffer} declares nothing, and a real one throws an {@code IOException}. */
	@SuppressWarnings("unchecked")
	private static <T extends Throwable> void sneaky(Throwable failure) throws T {
		throw (T) failure;
	}
}
