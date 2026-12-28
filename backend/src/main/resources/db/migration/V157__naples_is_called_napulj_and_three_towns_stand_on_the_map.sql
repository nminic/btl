/* Naples is called „Napulj” on the Serbian portal and „Naples” on the English one, and Napulj, Valeta and Jahorina
   stand on the map of races (owner, 28.12.2026, „Da, ispravi”: the town of „Napoli City Half Marathon” of 25.02.2024;
   the name of the race does not change). The town is found by its GeoNames mark, so the Naples of the United States is
   not touched; a town the database does not hold is skipped.

   A town typed by hand in the country of the codebook's row is tied to it, under each spelling of it, in the events of
   the calendar and in the four other tables that take a typed town, as V152, V154 and V155 did. The position of a town
   of the codebook is the codebook's (V153), so a tied event is drawn where its town stands; an event whose typed town
   is tied is marked as changed by the trigger of V137. The events of the renamed town are marked here.

   Jahorina is no town of the codebook: it takes a position of its own, as V153 gave Rtanj and Kopaonik and V154
   Glavica, at the settlement of the ski centre (GeoNames 3205994, a populated place at 1554 m, and not the mountain
   seven kilometres to the south-east). */

create temporary table naples_town (geonames_id bigint, was text, becomes text, english text) on commit drop;

insert into naples_town (geonames_id, was, becomes, english) values
    (3172394, 'Naples', 'Napulj', 'Naples');

with renamed as (
    update place p
       set name = t.becomes,
           english_name = t.english
      from naples_town t
     where p.geonames_id = t.geonames_id
    returning p.id
)
update btl_event e
   set changed_at = greatest(clock_timestamp(), e.changed_at + interval '1 second')
  from renamed
 where e.place_id = renamed.id;

/* The spelling first, in lower case, and the mark of the town it names. */
create temporary table tied_spelling (spelled text, geonames_id bigint) on commit drop;

insert into tied_spelling (spelled, geonames_id) values
    ('napulj', 3172394),
    ('naples', 3172394),
    ('napoli', 3172394),
    ('valeta', 2562305),
    ('valletta', 2562305);

update btl_event row
   set place_id = p.id, city = null, country_id = null
  from tied_spelling t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) = t.spelled;

update competitor row
   set place_id = p.id, city = null, country_id = null
  from tied_spelling t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) = t.spelled;

update team row
   set place_id = p.id, city = null, country_id = null
  from tied_spelling t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) = t.spelled;

update team_proposal row
   set place_id = p.id, city = null, country_id = null
  from tied_spelling t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) = t.spelled;

update result_submission row
   set place_id = p.id, city = null, country_id = null
  from tied_spelling t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) = t.spelled;

insert into typed_town_position (country_id, name, geonames_id, latitude, longitude)
select c.id, 'Jahorina', 3205994, 43.7383, 18.5656
  from country c
 where c.code = 'BA'
    on conflict on constraint typed_town_position_country_name_unique do nothing;
