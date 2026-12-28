package com.btl.portal.web;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Where the map of an event stands, for the page of the event and for the administration alike. */
@Component
class EventMaps {

	static final String NONE = "none";

	static final String PREPARING = "preparing";

	static final String READY = "ready";

	static final String FAILED = "failed";

	/** The courses of the event {@code e}, which is what a map is compared with (V150). */
	static final String THE_COURSES = "coalesce((select array_agg(its.id order by its.id) from course its"
			+ " join race of_it on of_it.id = its.race_id where of_it.event_id = e.id), '{}')";

	private final JdbcClient db;

	private final boolean drawn;

	/** @param overpass where the ground is asked for; with no address no map is drawn on this installation */
	EventMaps(JdbcClient db, @Value("${btl.maps.overpass:}") String overpass) {
		this.db = db;
		this.drawn = !overpass.isBlank();
	}

	String stateOf(long event) {
		return db.sql("select case when cardinality(" + THE_COURSES + ") = 0 then '" + NONE + "'"
						+ " when m.drawn_of = " + THE_COURSES + " then '" + READY + "'"
						+ " when not :drawn or m.tried_of = " + THE_COURSES + " and m.failures > 0 then '" + FAILED + "'"
						+ " else '" + PREPARING + "' end"
						+ " from btl_event e left join event_map m on m.event_id = e.id where e.id = :event")
				.param("drawn", drawn).param("event", event).query(String.class).single();
	}
}
