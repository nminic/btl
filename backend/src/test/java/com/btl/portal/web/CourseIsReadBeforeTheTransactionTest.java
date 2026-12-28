package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.course.Courses;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * SENDING A COURSE HOLDS NO CONNECTION WHILE THE FILE IS READ ({@link CourseWriteApi#put}). In a class of its own and
 * with no transaction of the test's around it, which would answer for the route's.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class CourseIsReadBeforeTheTransactionTest {

	@Autowired
	private CourseWriteApi api;

	@Test
	void theFileIsReadBeforeTheTransactionBegins() throws IOException {
		List<Boolean> inOne = new ArrayList<>();
		MockMultipartFile file = new MockMultipartFile("file", "a.gpx", "text/plain",
				Courses.gpx(Courses.north(300, at -> 200))) {
			@Override
			public byte[] getBytes() throws IOException {
				inOne.add(TransactionSynchronizationManager.isActualTransactionActive());

				return super.getBytes();
			}
		};

		/* A race nobody has, so nothing is written. */
		assertThat(api.put(-1, file).getStatusCode().value()).isEqualTo(404);
		assertThat(inOne).containsExactly(false);
	}
}
