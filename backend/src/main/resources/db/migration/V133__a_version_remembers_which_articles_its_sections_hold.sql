/* A VERSION OF A WRITTEN PAGE REMEMBERS WHICH ARTICLES EACH OF ITS SECTIONS HOLDS, AND WHERE ITS TEXT REFERS TO ONE.

   WHY. Owner, 25.12.2026: "Zašto ovi dokumenti nisu razbijeni tako da članovi imaju svoje boksove za tekst? Članovi treba
   da se podrazumevaju po naslovima i numerišu redom zavisno od toga gde je šta dodato, a da potpis BTL kakav jeste bude
   automatski dodavan na svakoj od tri strane." The number of an article is worked out from its place, so an article needs
   a name that does not move with it: its key. A published text carries numbers and no keys, and this column is how the two
   are told apart when the next draft begins from it.

   WHAT IS IN IT. For one section: the keys of its articles in the order they stand, and for each language the places in the
   body, counted in characters as Java counts them, where a number was written by the portal, with the key it stands for. A
   number that somebody typed (an article of a statute) is not among them, and that is how it stays a plain number. NO WORD
   OF THE TEXT IS HERE, so the text has one home, the body, as before.

   NULL SAYS THE VERSION WAS WRITTEN BEFORE THIS WAS KNOWN. Its articles are then named by the numbers they carry, clan-58
   for the 58th (PageOutline). Nothing is written into the rows that stand: V129 keeps a version as it was published, and no
   migration after it writes a text of a page. Nobody outside the administration is ever answered with this column. */
alter table page_version_section add column outline jsonb;

comment on column page_version_section.outline is
    'The keys of the articles of this section and the places where its text refers to an article or a section by number; '
        'null on a version written before V133, whose articles are named by their numbers.';
