/* THE ERRORS OF THE SERVER, COUNTED (PDL P21, „Panel ima ... pregled zdravlja sistema i grešaka”; the panel drawn for the
   owner and accepted on 27.12.2026).

   One row is one kind of error at one place in one minute, and how many times it happened. The place and the kind are names
   the compiler wrote: a class and a method of the portal, or the name of a logger, and the class of the exception. What an
   error SAYS is never kept, because it quotes what it failed on, which may be somebody's address or his row. The two shapes
   below hold that as a rule: neither a space nor an @ fits in either.

   A new table; nothing that stands is read or changed. */
create table server_error (
    minute timestamptz not null,
    place  text        not null,
    kind   text        not null,
    times  integer     not null,

    constraint server_error_pk primary key (minute, place, kind),
    constraint server_error_place_is_a_name check (place ~ '^[A-Za-z0-9_.$/<>\[\]-]{1,200}$'),
    constraint server_error_kind_is_a_name check (kind ~ '^[A-Za-z0-9_$]{0,100}$'),
    constraint server_error_times_counted check (times > 0)
);

comment on table server_error is 'The errors of the server by the minute: where, of what kind and how many. Never what they said.';
comment on column server_error.kind is 'The class of the exception underneath, empty where an error carried none.';
