/* Towns of the region and of the brackets are called correctly (owner, 28.12.2026). Nineteen towns of the codebook
   carried the Croatian or a wrong spelling („Srijemski Karlovci”, „Općina Kobarid”), or a bigger town in brackets
   under its English or wrong name („Kallithéa (Atena)”). Towns in Croatia keep their own names. The list is one row a
   town, found by its GeoNames mark, so changing a row changes one town; a town the database does not hold is skipped.

   `english` is null where the English portal writes the same form as the Serbian one. The Greek and the American towns
   keep their English name (ForeignTowns).

   A town of the list that somebody typed by hand, with the same country, is tied to the codebook's row, under the old
   name or a new one, as V152 did. The events of a renamed town are marked as changed, so a calendar in a telephone
   receives the new name; an event whose typed town is tied is marked by the trigger of V137. */

create temporary table called_town (geonames_id bigint, was text, becomes text, english text) on commit drop;

insert into called_town (geonames_id, was, becomes, english) values
    (3190101, 'Srijemski Karlovci', 'Sremski Karlovci', null),
    (3190104, 'Srijemska Kamenica', 'Sremska Kamenica', null),
    (3190102, 'Srijemska Rača', 'Sremska Rača', null),
    (791483, 'Ðinovce', 'Đinovce', null),
    (791043, 'Drenovac (Deçan)', 'Drenovac (Dečani)', null),
    (3199394, 'Herceg-Novi', 'Herceg Novi', null),
    (787624, 'Općina Novaci', 'Novaci', null),
    (3197983, 'Općina Kobarid', 'Kobarid', null),
    (3197943, 'Općina Kočevje', 'Kočevje', null),
    (8358613, 'Općina Kostel', 'Kostel', null),
    (3196425, 'Općina Litija', 'Litija', null),
    (3190712, 'Općina Škofljica', 'Škofljica', null),
    (3188128, 'Općina Velike Lašče', 'Velike Lašče', null),
    (261414, 'Kallithéa (Atena)', 'Kalitea (Atina)', 'Kallithéa (Athens)'),
    (5125771, 'Manhattan (New York City)', 'Menhetn (Njujork)', 'Manhattan (New York City)'),
    (5112540, 'Chinatown (New York City)', 'Chinatown (Njujork)', 'Chinatown (New York City)'),
    (5101798, 'Newark (New York City)', 'Newark (Njujork)', 'Newark (New York City)'),
    (5352423, 'Glendale (Los Angeles)', 'Glendale (Los Anđeles)', 'Glendale (Los Angeles)'),
    (5367929, 'Long Beach (Los Angeles)', 'Long Beach (Los Anđeles)', 'Long Beach (Los Angeles)');

with renamed as (
    update place p
       set name = t.becomes,
           english_name = t.english
      from called_town t
     where p.geonames_id = t.geonames_id
    returning p.id
)
update btl_event e
   set changed_at = greatest(clock_timestamp(), e.changed_at + interval '1 second')
  from renamed
 where e.place_id = renamed.id;

update btl_event row
   set place_id = p.id, city = null, country_id = null
  from called_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes), lower(coalesce(t.english, t.becomes)));

update competitor row
   set place_id = p.id, city = null, country_id = null
  from called_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes), lower(coalesce(t.english, t.becomes)));

update team row
   set place_id = p.id, city = null, country_id = null
  from called_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes), lower(coalesce(t.english, t.becomes)));

update team_proposal row
   set place_id = p.id, city = null, country_id = null
  from called_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes), lower(coalesce(t.english, t.becomes)));

update result_submission row
   set place_id = p.id, city = null, country_id = null
  from called_town t
  join place p on p.geonames_id = t.geonames_id
 where row.country_id = p.country_id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes), lower(coalesce(t.english, t.becomes)));

/* Glavica on Fruška gora, typed on three events of 2015, 2016 and 2018, is no town of the codebook: it takes a
   position of its own, as V153 gave Rtanj and Kopaonik, at the point of Fruška gora the owner approved. */
insert into typed_town_position (country_id, name, geonames_id, latitude, longitude)
select c.id, 'Glavica', null, 45.1565, 19.7094
  from country c
 where c.code = 'RS'
    on conflict on constraint typed_town_position_country_name_unique do nothing;
