/**
 * A STATEMENT OF AIK BANKA THAT NOBODY WAS EVER PAID ON, written here byte by byte, so the suite carries no file it did
 * not write and the server reads a real PDF through the real nginx.
 *
 * <p><b>The layout is the backend's own synthetic statement</b> (`backend/src/test/java/com/btl/portal/domain/statement/
 * ASyntheticStatement.java`), which took it from the first real statement with PDFBox's own reading of the page: where
 * every label, value and column stands, in which face and at which size. The positions below are its numbers, unchanged.
 * The names, accounts and orders are a case's own.
 *
 * <p><b>The faces are the standard ones with a table of differences</b>, as there: the page needs „č", „ć" and „đ"
 * („Račun:", „Članarina"), which the standard encoding lacks and the standard faces' own metrics have, so five codes the
 * encoding does not use are given those glyphs and no font file is written. „š" and „ž" are WinAnsi's own.
 *
 * <p><b>The amounts are aligned on their right edge in Courier-Bold</b>, every glyph of which is 600 thousandths of the
 * size wide, so the width is counted and not measured.
 */

/** One payment that arrived. */
export type Credit = { payer: string; amount: number; reference: string | null; order: string; purpose: string }

/** The account the portal takes statements of (`AikStatement.THE_ACCOUNT`); any other is refused. */
export const THE_ACCOUNT = '105-0000000003284-71'

const WIDTH = 575
const HEIGHT = 842
const FIRST_ITEM = 243.8
const CREDIT_RIGHT = 543.4

const FACES = { regular: 'Times-Roman', bold: 'Times-Bold', boldItalic: 'Times-BoldItalic', courier: 'Courier', courierBold: 'Courier-Bold' } as const

type Face = keyof typeof FACES

const NAMES: Record<Face, string> = { regular: 'F1', bold: 'F2', boldItalic: 'F3', courier: 'F4', courierBold: 'F5' }

/** The codes of the letters the standard encoding lacks, by the table of differences, and WinAnsi's own for the rest. */
const CODES: Record<string, number> = { Č: 128, č: 129, Ć: 130, ć: 131, Đ: 132, đ: 133, Š: 0x8a, š: 0x9a, Ž: 0x8e, ž: 0x9e }

/** A text as a PDF string of this encoding, every byte above the printable ones written in octal, so the file stays ASCII. */
function aString(text: string): string {
  let written = ''

  for (const letter of text) {
    const code = CODES[letter] ?? letter.charCodeAt(0)

    if (code > 255) {
      throw new Error(`the statement cannot write "${letter}"`)
    }

    written += letter === '(' || letter === ')' || letter === '\\' ? `\\${letter}` : code < 32 || code > 126 ? `\\${code.toString(8).padStart(3, '0')}` : letter
  }

  return `(${written})`
}

/** „4,200.00", as the statement prints money. */
export function printed(amount: number): string {
  return amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** The PDF of a statement of the given number and day (`dd.mm.yyyy`) holding the credits in the order given. */
export function aStatement(number: number, dated: string, credits: Credit[]): Buffer {
  const text: string[] = []
  const at = (face: Face, size: number, x: number, baseline: number, what: string) => {
    text.push(`BT /${NAMES[face]} ${String(size)} Tf ${x.toFixed(2)} ${(HEIGHT - baseline).toFixed(2)} Td ${aString(what)} Tj ET`)
  }
  const right = (size: number, edge: number, baseline: number, what: string) => {
    at('courierBold', size, edge - 0.6 * size * what.length, baseline, what)
  }

  at('bold', 6, 15.5, 21.7, 'Asseco SEE 2015 ;ks2izvplkk ; Rel. 1.6')
  at('boldItalic', 8, 334.7, 22.7, 'Strana: 1 od: 1')
  at('bold', 12, 257.9, 46.0, 'AikBank ad Beograd')
  at('bold', 12, 257.9, 60.0, 'Bulevar Primera 1,Beograd')
  at('bold', 14, 17.9, 114.2, `IZVOD BROJ ${String(number)}`)
  at('bold', 12, 285.5, 111.4, 'Komitent:')
  at('bold', 10, 18.2, 127.4, `Od: ${dated}`)
  at('bold', 12, 292.4, 125.0, 'SPORTSKO UDRUŽENJE BTL')
  at('bold', 10, 21.4, 226.2, `Račun: ${THE_ACCOUNT}`)
  at('boldItalic', 8, 418.3, 223.9, 'Duguje')
  at('boldItalic', 8, 512.4, 223.9, 'Potražuje')

  let y = FIRST_ITEM

  credits.forEach((credit, index) => {
    const top = y

    at('boldItalic', 8, 17.6, top, ` ${String(index + 1)}.`)
    right(8, CREDIT_RIGHT, top - 0.7, printed(credit.amount))
    at('bold', 8, 54.9, top - 0.1, credit.payer)
    y = top + 12.2
    at('boldItalic', 8, 60.2, y, 'Račun:')
    at('bold', 8, 87.6, y - 0.2, '200-0000000000001-11')
    y += 11.3
    at('boldItalic', 8, 61.4, y, 'Nalog:')
    at('regular', 8, 88.2, y - 0.1, credit.order)
    at('boldItalic', 8, 301.0, y, 'Šifra pl.:')
    at('regular', 8, 334.6, y - 0.1, '289')

    if (credit.reference !== null) {
      y += 11.3
      at('boldItalic', 8, 61.4, y, 'Poziv na broj:')
      at('regular', 8, 120.0, y - 0.1, credit.reference)
    }

    y += 12.7
    at('regular', 8, 87.5, y, credit.purpose)
    y += 8.3
    y += 4.9
    at('boldItalic', 8, 77.3, y, 'Datum izvršenja:')
    at('courier', 8, 138.8, y - 0.8, dated)
    at('boldItalic', 8, 264.5, y, 'Datum prijema:')
    at('courier', 8, 331.4, y - 0.8, dated)
    y += 14.0
  })

  const total = credits.reduce((sum, one) => sum + one.amount, 0)
  const top = y + 4.5

  at('bold', 10, 19.1, top, 'UKUPNO ZA IZVOD')
  at('boldItalic', 8, 394.7, top - 1.5, 'Dug.promet')
  at('boldItalic', 8, 509.5, top - 1.5, 'Pot.promet')
  at('boldItalic', 8, 141.6, top + 11.9, 'Prethodno stanje:')
  right(8, 319.2, top + 10.3, '0.00')
  at('boldItalic', 8, 124.8, top + 22.0, 'Ukupno stavki duguje:')
  right(8, 214.0, top + 21.2, '0')
  right(8, 436.2, top + 22.7, printed(0))
  at('boldItalic', 8, 116.8, top + 34.5, 'Ukupno stavki potražuje:')
  right(8, 214.2, top + 33.7, String(credits.length))
  right(8, 546.7, top + 33.7, printed(total))
  at('boldItalic', 10, 148.6, top + 45.9, 'Novo stanje:')
  right(10, 319.2, top + 45.8, printed(total))

  const stream = text.join('\n')
  const encoding = '<< /Type /Encoding /BaseEncoding /WinAnsiEncoding /Differences [128 /Ccaron /ccaron /Cacute /cacute /Dcroat /dcroat] >>'
  const faces: Face[] = ['regular', 'bold', 'boldItalic', 'courier', 'courierBold']
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${String(WIDTH)} ${String(HEIGHT)}] /Resources << /Font << ${faces
      .map((face, index) => `/${NAMES[face]} ${String(5 + index)} 0 R`)
      .join(' ')} >> >> /Contents 4 0 R >>`,
    `<< /Length ${String(stream.length)} >>\nstream\n${stream}\nendstream`,
    ...faces.map((face) => `<< /Type /Font /Subtype /Type1 /BaseFont /${FACES[face]} /Encoding ${encoding} >>`),
  ]

  let file = '%PDF-1.4\n'
  const offsets: number[] = []

  objects.forEach((body, index) => {
    offsets.push(file.length)
    file += `${String(index + 1)} 0 obj\n${body}\nendobj\n`
  })

  const xref = file.length

  file += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`
  file += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  file += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`

  return Buffer.from(file, 'ascii')
}
