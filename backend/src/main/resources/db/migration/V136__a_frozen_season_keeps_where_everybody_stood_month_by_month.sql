/*
 * A FROZEN SEASON KEEPS WHERE EVERY MEMBER STOOD AT THE END OF EACH MONTH, WRITTEN BY THE FREEZE AT 16:00
 * ON 1 JANUARY.
 *
 * PDL, 26.12.2026, chosen by the owner among what he was offered: „Od sezone 2027. portal trajno čuva mesto
 * na kraju svakog meseca", in the general standing and in the category, so the line on a profile stays whole
 * once the season has ended. Until then the months of a finished season were written nowhere, and they may not
 * be worked out later: a result may be entered, corrected and deleted after the freeze (PDL, 31.07.2026), and
 * a frozen season is constants that are never worked out again (PDL, 03.10.2026).
 *
 * A row is the end of one month of one member's frozen row, from the month of his first scored run on, a month
 * he did not run in among them.
 *
 * DECEMBER IS NOT HERE, AND THE CHECK BELOW SAYS SO. The place at the end of December is the final place, and
 * `season_competitor` holds it already; a second copy could disagree with it.
 *
 * Hung off the member's frozen row and not off `competitor`, the shape `season_team_length` has (V85): whatever
 * becomes of the member empties the pointer or the name of that row and leaves it, so his months stay with it,
 * and the cascade reaches them only when the frozen row itself goes, which nothing does. No row names a member,
 * so the job that deletes a member after five years and the trigger that forgets a name have nothing to do here.
 *
 * WHAT NO KEY HERE HOLDS, named: that two members of one gender do not share a place in one month, because the
 * season and the gender stand on the row above. The ladder gives every place once (`SeasonTables.placed`).
 *
 * The first season that freezes is 2027, on 1.1.2028, so no frozen row stands yet and none is owed its months.
 */
create table season_competitor_month (
    season_competitor_id bigint  not null,
    month                integer not null,
    position             integer not null,
    category_position    integer not null,

    constraint season_competitor_month_pk primary key (season_competitor_id, month),
    constraint season_competitor_month_standing_fk foreign key (season_competitor_id)
        references season_competitor (id) on delete cascade,

    constraint season_competitor_month_before_december check (month between 1 and 11),
    constraint season_competitor_month_category_position_positive check (category_position > 0),
    /* Everybody ahead of him in his category is ahead of him in the general standing as well. */
    constraint season_competitor_month_category_within_overall check (category_position <= position)
);
