/*
 * A SPONSOR KEEPS ITS LOGO CUT FOR EACH PLACE THE FRONT PAGE DRAWS IT IN: THE BOX „SPONZOR DANA” AND THE STRIP.
 *
 * Owner, PDL 19.12.2026, „Sponzor čuva sliku pogodnu za boks „Sponzor dana” i sliku pogodnu za traku na dnu”:
 * „Na nivou sponzora moraju da se sacuvaju i slike pogodnog formata za widget za sponzore i za donju straftu.”
 * With the answer of the same evening, chosen between offered outcomes: „Jedno otpremanje, portal seče.
 * […] Administrator otprema jedan logo, a portal sam pravi obe verzije (opseca prazan prostor i smanjuje za
 * svako mesto) i čuva ih uz sponzora.” So the original stays where V111 put it (`sponsor.logo_id`), and each
 * of the two versions the portal makes from it is a row here: the sponsor, the place, and the picture.
 *
 * THE ROW IS THE SHAPE OF A HOLDER OF A PICTURE, COPIED WITH ITS GUARDS (V54, V108, V111): a surrogate `id`,
 * a pointer into `photo` that is NULLABLE and `on delete set null`, and an index on it, because the trigger
 * below and `PhotoApi` ask „who holds this picture” by it. A cut whose picture is not there is a place with no
 * cut of its own, and the front page then draws the original, as it does for a sponsor whose logo was sent
 * before this file (`SponsorApi`).
 *   - `place` is one of the two places the owner named, `box` and `strip`, and a sponsor has at most one cut
 *     for each (`sponsor_logo_cut_one_per_place`);
 *   - the cut goes with its sponsor (`on delete cascade`), and a cascaded delete fires the trigger of the
 *     table it deletes from, so the picture of the cut goes too, as the logo itself does by V111.
 *
 * THE SEVENTH HOLDER IS TAUGHT TO V54'S RULE IN THE SAME FILE (ADL A68, owner 03.10.2026: „Sliku koju niko
 * ne drži briše sama baza, na kraju radnje ... i to važi i za svaku buduću radnju nad tim kolonama”):
 *   - `a_photo_is_held` asks a seventh question, `sponsor_logo_cut.photo_id`;
 *   - `a_photo_nobody_holds_goes` is NOT replaced: it reads `photo_id` on every table that is not one of the
 *     four whose pointer is `logo_id`, and the pointer here is called `photo_id` for exactly that reason;
 *   - one more deferred constraint trigger, on UPDATE OF the pointer and on DELETE, the six's shape.
 *
 * CLAUDE.md, section 11 (a constraint over rows that already stand) has nothing to measure here: the table
 * is new, so no row stood before this file runs and no `check`, `not null` or `unique` below can meet one.
 * The function replaced changes no existing row; it only answers one more question.
 */
create table sponsor_logo_cut (
    id         bigserial not null,
    sponsor_id bigint    not null,
    place      text      not null,
    photo_id   bigint,

    constraint sponsor_logo_cut_pk primary key (id),
    constraint sponsor_logo_cut_sponsor_fk foreign key (sponsor_id) references sponsor (id) on delete cascade,
    constraint sponsor_logo_cut_photo_fk foreign key (photo_id) references photo (id) on delete set null,

    /* The two places of the front page that draw a logo (PDL P24, 18.11.2026): the box of the day and the
       strip at the foot. */
    constraint sponsor_logo_cut_place_shape check (place in ('box', 'strip')),
    constraint sponsor_logo_cut_one_per_place unique (sponsor_id, place)
);

/* The cut a picture belongs to, which is what the photo's last-holder trigger and the picture route ask by. */
create index sponsor_logo_cut_photo_idx on sponsor_logo_cut (photo_id);


/*
 * Does any of the SEVEN columns point at this photo. V111's function with `sponsor_logo_cut.photo_id` added
 * last; each question is an index lookup (competitor_photo_idx, verification_photo_idx, team_logo_idx,
 * team_proposal_logo_idx, league_logo_idx, sponsor_logo_idx, sponsor_logo_cut_photo_idx).
 */
create or replace function a_photo_is_held(the_photo bigint) returns boolean
    language sql
    stable
as $body$
    select exists (select 1 from competitor where photo_id = the_photo)
        or exists (select 1 from verification where photo_id = the_photo)
        or exists (select 1 from team where logo_id = the_photo)
        or exists (select 1 from team_proposal where logo_id = the_photo)
        or exists (select 1 from league where logo_id = the_photo)
        or exists (select 1 from sponsor where logo_id = the_photo)
        or exists (select 1 from sponsor_logo_cut where photo_id = the_photo)
$body$;


create constraint trigger sponsor_logo_cut_leaves_a_photo_nobody_holds
    after update of photo_id or delete on sponsor_logo_cut
    deferrable initially deferred
    for each row
    execute function a_photo_nobody_holds_goes();
