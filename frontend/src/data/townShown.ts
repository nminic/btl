import foreignTowns from './foreignTowns.json'

/**
 * A town as a public screen writes it (owner, 27.12.2026): the Serbian portal says „Beč", „Prag", „Rim", and
 * the English one keeps the English name. The server serves the Serbian name of a town of the codebook, and a
 * town somebody typed by hand may be in either, so both forms of a town of the list are read, with its country,
 * and the one of this language is written. Every other town, and a town of the list in another country (there
 * is a Valencia in Venezuela), is written as it arrived.
 *
 * `foreignTowns.json` is the list the owner approved, each with its GeoNames mark, country and both names; the
 * migrations V152, V154, V155, V157 and V158 rename those towns and `btl-produkt/istorijski-podaci/napravi-mesta.py` reads the same file,
 * so that a rebuilt codebook keeps the Serbian names.
 */
const TOWNS = new Map<string, { serbian: string; english: string }>()

for (const { country, serbian, english } of foreignTowns) {
  TOWNS.set(`${country} ${serbian}`, { serbian, english })
  TOWNS.set(`${country} ${english}`, { serbian, english })
}

/** Both names of a town, for a search: the owner had it find either (27.12.2026), on either portal. */
export function townBothWays(city: string, country: string): string {
  return `${townShown(city, country, 'sr')} ${townShown(city, country, 'en')}`
}

export function townShown(city: string, country: string, locale: string): string {
  const town = TOWNS.get(`${country} ${city}`)

  if (town === undefined) {
    return city
  }

  return locale === 'en' ? town.english : town.serbian
}
