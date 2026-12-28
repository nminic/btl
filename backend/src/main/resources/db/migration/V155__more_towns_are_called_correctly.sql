/* Thirteen more towns of the codebook are called correctly (owner, 28.12.2026: "Da, ispravi imena i podigni obe").
   Three Serbian and Montenegrin towns and two Vietnamese ones were written with the Icelandic letter Eth (U+00D0)
   where the letter D with stroke (U+0110) belongs, so that typing the name did not find them; Deçan is Dečani; and
   seven towns still carried the English name of a bigger town in brackets. The list is one row a town, found by its
   GeoNames mark; a town the database does not hold is skipped.

   `english` is null where the English portal writes the same form as the Serbian one. The seven towns in brackets
   keep their English name (ForeignTowns).

   A town of the list that somebody typed by hand, with the same country, is tied to the codebook's row, under the old
   name or a new one, as V154 did. The events of a renamed town are marked as changed, so a calendar in a telephone
   receives the new name; an event whose typed town is tied is marked by the trigger of V137. */

create temporary table more_called_town (geonames_id bigint, was text, becomes text, english text) on commit drop;

insert into more_called_town (geonames_id, was, becomes, english) values
    (790898, 'Ðurđevo', 'Đurđevo', null),
    (3300709, 'Ðurići', 'Đurići', null),
    (3202096, 'Ðenovići', 'Đenovići', null),
    (791580, 'Deçan', 'Dečani', null),
    (4883817, 'Aurora (Chicago)', 'Aurora (Čikago)', 'Aurora (Chicago)'),
    (4885565, 'Bridgeport (Chicago)', 'Bridgeport (Čikago)', 'Bridgeport (Chicago)'),
    (4509177, 'Columbus (Chicago)', 'Columbus (Čikago)', 'Columbus (Chicago)'),
    (4921100, 'Hammond (Chicago)', 'Hammond (Čikago)', 'Hammond (Chicago)'),
    (5336477, 'Chinatown (San Francisco)', 'Chinatown (San Francisko)', 'Chinatown (San Francisco)'),
    (8715035, 'Nakano (Tokyo)', 'Nakano (Tokio)', 'Nakano (Tokyo)'),
    (2766447, 'Sankt Peter (Klagenfurt am Wörthersee)', 'Sankt Peter (Klagenfurt)', 'Sankt Peter (Klagenfurt am Wörthersee)'),
    (1584071, 'Ðà Lạt', 'Đà Lạt', null),
    (1582926, 'Ðông Hà', 'Đông Hà', null);

with renamed as (
    update place p
       set name = t.becomes,
           english_name = t.english
      from more_called_town t
     where p.geonames_id = t.geonames_id
    returning p.id
)
update btl_event e
   set changed_at = greatest(clock_timestamp(), e.changed_at + interval '1 second')
  from renamed
 where e.place_id = renamed.id;

update btl_event row
   set place_id = p.id, city = null, country_id = null
  from more_called_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes), lower(coalesce(t.english, t.becomes)));

update competitor row
   set place_id = p.id, city = null, country_id = null
  from more_called_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes), lower(coalesce(t.english, t.becomes)));

update team row
   set place_id = p.id, city = null, country_id = null
  from more_called_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes), lower(coalesce(t.english, t.becomes)));

update team_proposal row
   set place_id = p.id, city = null, country_id = null
  from more_called_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes), lower(coalesce(t.english, t.becomes)));

update result_submission row
   set place_id = p.id, city = null, country_id = null
  from more_called_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes), lower(coalesce(t.english, t.becomes)));
