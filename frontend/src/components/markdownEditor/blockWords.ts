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

const SR: BlockWords = {
  newTable: 'Tabela',
  strip: 'Redovi i kolone',
  addRow: 'Dodaj red',
  addColumn: 'Dodaj kolonu',
  deleteRow: 'Obriši red',
  deleteColumn: 'Obriši kolonu',
  prices: 'Ovde portal crta tabelu cena.',
  ducats: 'Ovde portal crta zid dukata.',
  stays: 'Ovaj deo može da se premesti, ali ne i da se obriše.',
  up: 'Pomeri gore',
  down: 'Pomeri dole',
  first: 'Crtež je sada na početku teksta.',
  after: 'Crtež je sada posle: {words}',
}

const EN: BlockWords = {
  newTable: 'Table',
  strip: 'Rows and columns',
  addRow: 'Add a row',
  addColumn: 'Add a column',
  deleteRow: 'Delete the row',
  deleteColumn: 'Delete the column',
  prices: 'The portal draws the table of prices here.',
  ducats: 'The portal draws the wall of ducats here.',
  stays: 'This part can be moved, but not deleted.',
  up: 'Move up',
  down: 'Move down',
  first: 'The drawing is now at the start of the text.',
  after: 'The drawing is now after: {words}',
}

export function useBlockWords(): BlockWords {
  return useI18n().locale === 'en' ? EN : SR
}
