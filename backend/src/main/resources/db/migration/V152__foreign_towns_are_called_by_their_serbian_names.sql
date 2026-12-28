/* Foreign towns are called by their Serbian names (owner, 27.12.2026): the Serbian portal says „Beč", „Prag", „Rim",
   „Atina", and the English one keeps the English name. The 44 towns below are the list the owner approved the same
   day, and no other town is touched. A town that already had an English name of its own keeps it; for the rest the
   name it was called by until today becomes the English one, so the field that offers towns still finds it under both.

   A town of the list that somebody typed by hand, with the same country, is tied to the codebook's row: a country and a
   name are one town there (V52), so the tie is unambiguous, and every table that takes a typed town takes the key
   instead. Typed towns in another country are left as they were written. A town the database does not hold is skipped.

   The events of a renamed town are marked as changed, so a calendar in a telephone receives the new name; an event
   whose typed town is tied is marked by the trigger of V137. */

create temporary table serbian_town (country_code text, was text, becomes text) on commit drop;

insert into serbian_town (country_code, was, becomes) values
    ('GR', 'Atena', 'Atina'),
    ('HU', 'Stolni Biograd', 'Stoni Beograd'),
    ('HU', 'Senandrija', 'Sentandreja'),
    ('GR', 'Zagorochória', 'Zagorohorija'),
    ('BG', 'Tryavna', 'Trjavna'),
    ('AT', 'Vienna', 'Beč'),
    ('AT', 'Salzburg', 'Salcburg'),
    ('AT', 'Klagenfurt am Wörthersee', 'Klagenfurt'),
    ('AT', 'Sankt Pölten', 'Sankt Pelten'),
    ('BE', 'Brussels', 'Brisel'),
    ('CY', 'Larnaca', 'Larnaka'),
    ('CY', 'Limassol', 'Limasol'),
    ('CY', 'Nicosia', 'Nikozija'),
    ('CY', 'Paphos', 'Pafos'),
    ('CZ', 'Prague', 'Prag'),
    ('DE', 'Munich', 'Minhen'),
    ('DE', 'Hannover', 'Hanover'),
    ('DE', 'Frankfurt am Main', 'Frankfurt'),
    ('DK', 'Copenhagen', 'Kopenhagen'),
    ('ES', 'Barcelona', 'Barselona'),
    ('ES', 'Valencia', 'Valensija'),
    ('ES', 'Málaga', 'Malaga'),
    ('FR', 'Paris', 'Pariz'),
    ('FR', 'Nice', 'Nica'),
    ('IL', 'Jerusalem', 'Jerusalim'),
    ('IT', 'Rome', 'Rim'),
    ('IT', 'Milan', 'Milano'),
    ('IT', 'Florence', 'Firenca'),
    ('IT', 'Trieste', 'Trst'),
    ('JP', 'Tokyo', 'Tokio'),
    ('MT', 'Valletta', 'Valeta'),
    ('NL', 'Eindhoven', 'Ajndhoven'),
    ('NL', 'Rotterdam', 'Roterdam'),
    ('PL', 'Kraków', 'Krakov'),
    ('PT', 'Lisbon', 'Lisabon'),
    ('RU', 'Moscow', 'Moskva'),
    ('RU', 'Saint Petersburg', 'Sankt Peterburg'),
    ('SE', 'Stockholm', 'Stokholm'),
    ('SE', 'Uppsala', 'Upsala'),
    ('TW', 'Taipei', 'Tajpej'),
    ('US', 'New York City', 'Njujork'),
    ('US', 'Los Angeles', 'Los Anđeles'),
    ('US', 'Chicago', 'Čikago'),
    ('US', 'San Francisco', 'San Francisko');

with renamed as (
    update place p
       set name = t.becomes,
           english_name = coalesce(p.english_name, p.name)
      from serbian_town t
      join country c on c.code = t.country_code
     where p.country_id = c.id
       and p.name = t.was
    returning p.id
)
update btl_event e
   set changed_at = greatest(clock_timestamp(), e.changed_at + interval '1 second')
  from renamed
 where e.place_id = renamed.id;

update btl_event row
   set place_id = p.id, city = null, country_id = null
  from serbian_town t
  join country c on c.code = t.country_code
  join place p on p.country_id = c.id and p.name = t.becomes
 where row.country_id = c.id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes));

update competitor row
   set place_id = p.id, city = null, country_id = null
  from serbian_town t
  join country c on c.code = t.country_code
  join place p on p.country_id = c.id and p.name = t.becomes
 where row.country_id = c.id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes));

update team row
   set place_id = p.id, city = null, country_id = null
  from serbian_town t
  join country c on c.code = t.country_code
  join place p on p.country_id = c.id and p.name = t.becomes
 where row.country_id = c.id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes));

update team_proposal row
   set place_id = p.id, city = null, country_id = null
  from serbian_town t
  join country c on c.code = t.country_code
  join place p on p.country_id = c.id and p.name = t.becomes
 where row.country_id = c.id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes));

update result_submission row
   set place_id = p.id, city = null, country_id = null
  from serbian_town t
  join country c on c.code = t.country_code
  join place p on p.country_id = c.id and p.name = t.becomes
 where row.country_id = c.id
   and lower(btrim(row.city)) in (lower(t.was), lower(t.becomes));
