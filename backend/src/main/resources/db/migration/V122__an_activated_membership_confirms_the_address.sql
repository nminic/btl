/* AN ACTIVATED MEMBERSHIP CONFIRMS THE ADDRESS, FOR THE MEMBERS ALREADY ACTIVATED.
 *
 * The owner, 19.12.2026 (PDL, the section „Ekran „Takmičari” u administraciji”), in his words: „Kad nekom
 * odobrim clanarinu, svakako ga racunaj kao da je adresa e-poste potvrdjena tom akcijom. moze?” Recorded with
 * it: it holds for every activation, „i za članove koji su već aktivirani a adresu nisu potvrdili (na
 * produkciji 19.12.2026: 000013, 000018, 000047)”, and, derived by the coordinator, „Nalog bez adrese ili bez
 * naloga se ne dira; potvrda se ne poništava stornom.”
 *
 * From this file on every activation writes the confirmation itself (`AnActivationConfirmsTheAddress`). This
 * statement is for the members activated before it: an account whose member holds at least one season. A
 * season that was cancelled has no row of `membership` (the cancellation deletes it, whatever the reason), so
 * „holds” is exactly „an activation that was not cancelled”.
 *
 * ONLY AN EMPTY COLUMN IS WRITTEN, so an address confirmed earlier keeps its moment. An account with no
 * member, and a member with no season, are not touched; a competitor with no account has nothing to write.
 *
 * THE ROWS THAT ARE ALREADY THERE, production of 19.12.2026, measured read only: three accounts unconfirmed
 * with a season (000013 on an exemption of 2027, 000018 and 000047 on a payment of 2027), none unconfirmed
 * without one, and no member with a season and no account. `db/AnActivationConfirmsTheAddressCarriedOverTest`
 * runs this file over rows of those shapes.
 */

update account a
set email_confirmed_at = now()
where a.email_confirmed_at is null
  and exists (select 1 from membership m where m.competitor_id = a.competitor_id);
