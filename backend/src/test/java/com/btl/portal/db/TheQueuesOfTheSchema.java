package com.btl.portal.db;

import org.springframework.jdbc.core.simple.JdbcClient;

import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * THE TABS OF THE VERIFICATION QUEUE AND THE SECTION EACH IS WORKED IN, read off the schema.
 *
 * <p>Since V139 no right carries the name of a tab, so the one place that lists the tabs is the expression
 * {@code verification.right_code} is generated from. A case that has to go over every tab asks here, so a tab added
 * to the schema is a tab every such case meets.
 */
public final class TheQueuesOfTheSchema {

	private static final Pattern ONE_TAB = Pattern.compile("WHEN '(\\w+)'::text THEN '([\\w:]+)'::text");

	private TheQueuesOfTheSchema() {
	}

	/** Every tab, in alphabetical order, with the right that opens it. */
	public static Map<String, String> andTheirSections(JdbcClient db) {
		String expression = db.sql("select pg_get_expr(d.adbin, d.adrelid) from pg_attrdef d"
						+ " join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum"
						+ " where d.adrelid = 'verification'::regclass and a.attname = 'right_code'")
				.query(String.class).single();
		Map<String, String> tabs = new TreeMap<>();
		Matcher each = ONE_TAB.matcher(expression);

		while (each.find()) {
			tabs.put(each.group(1), each.group(2));
		}

		if (tabs.isEmpty()) {
			throw new IllegalStateException("no tab was read out of " + expression);
		}

		return tabs;
	}

	/** The tabs alone. */
	public static List<String> of(JdbcClient db) {
		return List.copyOf(andTheirSections(db).keySet());
	}
}
