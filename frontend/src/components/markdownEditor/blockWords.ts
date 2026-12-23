import { useI18n } from '../../i18n/useI18n'

/*
 * THE WORDS OF A TABLE AND OF A DRAWING IN THE EDITOR, IN ONE PLACE UNTIL THEY MOVE INTO THE TWO
 * DICTIONARIES (`i18n/sr.json`, `i18n/en.json`), which another change holds while this is written.
 * Nothing else in the editor carries a sentence of its own.
 */

export type BlockWords = {
  /** The button that makes a table, and the name of the row of buttons under one. */
  newTable: string
  strip: string
  addRow: string
  addColumn: string
  deleteRow: string
  deleteColumn: string
  /** What stands in the place of each drawing, and what can be done with it. */
  prices: string
  ducats: string
  stays: string
  up: string
  down: string
  /** Where a drawing stands after it was moved: at the start, or after the block whose first words
   *  are `{words}`. */
  first: string
  after: string
}

type New = Omit<BlockWords, 'up' | 'down'>

const SR: New = {
  newTable: 'Tabela',
  strip: 'Redovi i kolone',
  addRow: 'Dodaj red',
  addColumn: 'Dodaj kolonu',
  deleteRow: 'Obriši red',
  deleteColumn: 'Obriši kolonu',
  prices: 'Ovde portal prikazuje cenovnik članarine.',
  ducats: 'Ovde portal prikazuje dukate.',
  stays: 'Možeš da pomeriš ovaj deo, ali ne i da ga obrišeš.',
  first: 'Pomereno na početak teksta.',
  after: 'Pomereno posle: {words}',
}

const EN: New = {
  newTable: 'Table',
  strip: 'Rows and columns',
  addRow: 'Add a row',
  addColumn: 'Add a column',
  deleteRow: 'Delete the row',
  deleteColumn: 'Delete the column',
  prices: 'The portal shows the membership price list here.',
  ducats: 'The portal shows the ducats here.',
  stays: 'You can move this part, but you cannot delete it.',
  first: 'Moved to the start of the text.',
  after: 'Moved after: {words}',
}

export function useBlockWords(): BlockWords {
  const { locale, t } = useI18n()

  return { ...(locale === 'en' ? EN : SR), up: t('admin.sponsorUp'), down: t('admin.sponsorDown') }
}
