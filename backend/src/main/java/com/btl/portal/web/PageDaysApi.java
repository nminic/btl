package com.btl.portal.web;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * WHEN THE TEXT OF EACH WRITTEN PAGE LAST CHANGED, AND THE DAY IT CHANGES NEXT, for anybody.
 *
 * <p>Two days and nothing else, on purpose: not what the scheduled version says, not the note the administration wrote
 * beside it, not who published it, not that there is a draft. A version that was withdrawn is not spoken of. It is an
 * address of its own and not two more fields of {@code GET /api/pages}, because that answer is held to the bytes it had
 * before there were versions, for the pages already loaded in somebody's browser.
 *
 * <p>The day of the last change is the day the version in force came into force, by the calendar in Belgrade. The version
 * V129 carried has none: its day stands in the text itself, as the line „Poslednja izmena: …”, which is why the screen
 * writes a day of its own only where the text does not end with one.
 */
@RestController
class PageDaysApi {

	private final JdbcClient db;

	private final PageVersions versions;

	PageDaysApi(JdbcClient db, PageVersions versions) {
		this.db = db;
		this.versions = versions;
	}

	/**
	 * @param lastChangedOn null while the page is read from the version V129 carried
	 * @param changesOn     the first day still to come on which a scheduled version comes into force, or null
	 */
	record PageDays(String slug, LocalDate lastChangedOn, LocalDate changesOn) {
	}

	@GetMapping("/api/page-days")
	List<PageDays> days() {
		return db.sql("select p.slug, v.valid_from, (select min(n.valid_from) from page_version n where n.page_id = p.id"
						+ " and n.withdrawn_at is null and n.valid_from > :today)"
						+ " from static_page p join page_version v on v.id = " + PageVersions.IN_FORCE + " order by p.id")
				.param("today", versions.today())
				.query((row, at) -> new PageDays(row.getString(1), row.getObject(2, LocalDate.class),
						row.getObject(3, LocalDate.class)))
				.list();
	}
}
