/* Nine towns of Croatia are written with the letter D with stroke on the English portal too (owner, 28.12.2026).
   The English name of each carried the Icelandic letter Eth (U+00D0) where the letter D with stroke (U+0110) belongs.
   The towns keep their Croatian names, and with the letter put right the English name is the same as the name, so it
   is null (place_english_name_differs). The list is one row a town, found by its GeoNames mark; a town the database
   does not hold is skipped.

   A town of the list that somebody typed by hand, with the same country, is tied to the codebook's row, under the name
   or the old English one, as V155 did; TypedTown never asked these nine by their English name, so a row typed so stayed
   as typed. The events of these towns are marked as changed, so a calendar in a telephone in English receives the new
   letter; an event whose typed town is tied is marked by the trigger of V137. */

create temporary table eth_town (geonames_id bigint, was_english text) on commit drop;

insert into eth_town (geonames_id, was_english) values
    (3202109, 'Ðelekovec'),
    (3195069, 'Ðulovac'),
    (3200963, 'Ðurđekovec'),
    (3200962, 'Ðurđenovac'),
    (3200943, 'Ðurmanec'),
    (3191249, 'Satnica Ðakovačka'),
    (3191126, 'Selci Ðakovački'),
    (3189351, 'Sveti Ðurađ'),
    (3189350, 'Sveti Ðurđ');

with put_right as (
    update place p
       set english_name = null
      from eth_town t
     where p.geonames_id = t.geonames_id
    returning p.id
)
update btl_event e
   set changed_at = greatest(clock_timestamp(), e.changed_at + interval '1 second')
  from put_right
 where e.place_id = put_right.id;

update btl_event row
   set place_id = p.id, city = null, country_id = null
  from eth_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(p.name), lower(t.was_english));

update competitor row
   set place_id = p.id, city = null, country_id = null
  from eth_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(p.name), lower(t.was_english));

update team row
   set place_id = p.id, city = null, country_id = null
  from eth_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(p.name), lower(t.was_english));

update team_proposal row
   set place_id = p.id, city = null, country_id = null
  from eth_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(p.name), lower(t.was_english));

update result_submission row
   set place_id = p.id, city = null, country_id = null
  from eth_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(p.name), lower(t.was_english));
