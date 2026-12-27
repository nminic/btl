import countries from './countries.json'

/**
 * What a country code is called, read off the same file the select is filled
 * from.
 *
 * The dictionary held five of these, the five of the region, and two screens
 * asked it for whatever code they had. The select offers two hundred and forty
 * six: eleven of the region at the top and the rest of the world under them, so
 * a team proposed from Slovenia reached the moderator as the words
 * `country.SI`. There is no second list to keep in step now, and no code without
 * a name.
 *
 * The code itself where the file does not have it, which is what a code that is
 * not a country is: a value typed in by hand or arriving from an older record.
 */
export function countryName(code: string): string {
  return [...countries.region, ...countries.rest].find((one) => one.code === code)?.name ?? code
}

/**
 * And in the language of the page, where the towns beside it are in that language too: the English names are the ones
 * the running passport and the calendar of a telephone write (`MyPassport`, `MyCalendarApi`), out of the same public
 * list of names (Unicode CLDR), which every browser carries.
 */
export function countryNameIn(code: string, locale: string): string {
  return locale === 'en' ? (new Intl.DisplayNames(['en'], { type: 'region', fallback: 'code' }).of(code) ?? code) : countryName(code)
}
