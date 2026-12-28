/* Warsaw, Alicante, Rio de Janeiro and Shanghai are called „Varšava”, „Alikante”, „Rio de Žaneiro” and „Šangaj” on the
   Serbian portal and keep these names on the English one (owner, 27.12.2026 and 28.12.2026: the foreign towns are written
   in Serbian). The towns are found by their GeoNames marks, so a town of the same name elsewhere, and a part of one of
   these cities („Suzhou (Shanghai)”), is not touched; a town the database does not hold is skipped.

   A town typed by hand in the country of the codebook's row is tied to it, under each spelling of it, in the events of
   the calendar and in the four other tables that take a typed town, as V152, V154, V155 and V157 did. An event whose
   typed town is tied is marked as changed by the trigger of V137; the events of the renamed towns are marked here. */

create temporary table renamed_town (geonames_id bigint, was text, becomes text, english text) on commit drop;

insert into renamed_town (geonames_id, was, becomes, english) values
    (756135, 'Warsaw', 'Varšava', 'Warsaw'),
    (2521978, 'Alicante', 'Alikante', 'Alicante'),
    (3451190, 'Rio de Janeiro', 'Rio de Žaneiro', 'Rio de Janeiro'),
    (1796236, 'Shanghai', 'Šangaj', 'Shanghai');

with renamed as (
    update place p
       set name = t.becomes,
           english_name = t.english
      from renamed_town t
     where p.geonames_id = t.geonames_id
    returning p.id
)
update btl_event e
   set changed_at = greatest(clock_timestamp(), e.changed_at + interval '1 second')
  from renamed
 where e.place_id = renamed.id;

/* The spelling first, in lower case, and the mark of the town it names. */
create temporary table renamed_spelling (spelled text, geonames_id bigint) on commit drop;

insert into renamed_spelling (spelled, geonames_id) values
    ('varšava', 756135),
    ('warsaw', 756135),
    ('warszawa', 756135),
    ('alikante', 2521978),
    ('alicante', 2521978),
    ('rio de žaneiro', 3451190),
    ('rio de janeiro', 3451190),
    ('šangaj', 1796236),
    ('shanghai', 1796236);

update btl_event row
   set place_id = p.id, city = null, country_id = null
  from renamed_spelling t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) = t.spelled;

update competitor row
   set place_id = p.id, city = null, country_id = null
  from renamed_spelling t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) = t.spelled;

update team row
   set place_id = p.id, city = null, country_id = null
  from renamed_spelling t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) = t.spelled;

update team_proposal row
   set place_id = p.id, city = null, country_id = null
  from renamed_spelling t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) = t.spelled;

update result_submission row
   set place_id = p.id, city = null, country_id = null
  from renamed_spelling t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) = t.spelled;
