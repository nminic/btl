/* A SPONSOR'S DESCRIPTION IS AT MOST TWO HUNDRED CHARACTERS, in Serbian and in English.
 *
 * Owner, PDL 20.12.2026, chosen between offered outcomes (his answer to „Koliko znakova da dozvolim?", with my
 * recommendation among them): „Opis sponzora sme da ima do 200 znakova, na srpskom i engleskom; obara granicu od
 * 80 iz odluke od 18.11.2026.” V111 held both descriptions to 80 (`sponsor_description_sr_shape` and
 * `sponsor_description_en_shape`), the owner's „Ograničenje od 80 znakova važi za obe”. After he saw the box with
 * the text at three times its size he asked for „duzi obim teksta" at the size it was, and the proofread texts
 * are 144 to 190 characters, which the 80 refused.
 *
 * ONLY THE BOUND MOVES. The two constraints keep their names and the rest of what they say: the Serbian one is
 * still not blank, the English one is still NULL or not blank (never an empty string standing for none). The
 * name of a sponsor stays at 80 (`sponsor_name_shape` is not touched): the owner spoke of the text.
 *
 * NO ROW STANDING CAN REFUSE IT. A bound that goes up is satisfied by every row the old bound accepted, so
 * this file cannot fail the way V35 did on QA (27.09.2026). The constraints are dropped and added in one
 * transaction, so no row is ever written between the two.
 *
 * This file does not change once it is applied (ADL A2); a correction is the next migration.
 */
alter table sponsor drop constraint sponsor_description_sr_shape;
alter table sponsor add constraint sponsor_description_sr_shape
    check (btrim(description_sr) <> '' and char_length(description_sr) <= 200);

alter table sponsor drop constraint sponsor_description_en_shape;
alter table sponsor add constraint sponsor_description_en_shape
    check (description_en is null or (btrim(description_en) <> '' and char_length(description_en) <= 200));
