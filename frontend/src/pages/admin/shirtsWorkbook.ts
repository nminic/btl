/**
 * THE ORDER OF SHIRTS AS AN EXCEL FILE (owner, 28.12.2026: „dugme eksport koje skine excel sa samo te tri kolone
 * (veličina, m, ž) kako bih poslao na izradu narudžbinu”).
 *
 * <p><b>Put together here and not on the server, and without a library.</b> What goes to the maker has to be what the
 * window shows and what „Označi kao naručene” then names, and the one way to be sure of it is to write the file out of the
 * very numbers on the screen. An `.xlsx` is six short texts in a zip, and a zip may hold them as they are, so what is
 * needed is a checksum and three kinds of header.
 */

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const SHEETS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006'
const KIND = 'application/vnd.openxmlformats-officedocument.spreadsheetml'

export const XLSX = `${KIND}.sheet`

/** The checksum a zip carries of every file in it (CRC-32). */
export function checksumOf(bytes: Uint8Array): number {
  let sum = 0xffffffff

  for (const byte of bytes) {
    sum ^= byte

    for (let bit = 0; bit < 8; bit += 1) {
      sum = sum & 1 ? (sum >>> 1) ^ 0xedb88320 : sum >>> 1
    }
  }

  return (sum ^ 0xffffffff) >>> 0
}

/** Numbers one after another, each in so many bytes, the lowest first, as a zip writes them. */
const header = (...numbers: [value: number, bytes: number][]): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(numbers.flatMap(([value, bytes]) => Array.from({ length: bytes }, (_, at) => (value >>> (8 * at)) & 255)))

/** The files as one zip, none of them pressed. Every one carries 01.01.2026, since the format asks for a day. */
function zipOf(files: readonly (readonly [name: string, text: string])[]): Uint8Array<ArrayBuffer>[] {
  const parts: Uint8Array<ArrayBuffer>[] = []
  const list: Uint8Array<ArrayBuffer>[] = []
  const sizeOf = (some: Uint8Array[]) => some.reduce((all, one) => all + one.length, 0)

  for (const [name, text] of files) {
    const called = new TextEncoder().encode(name)
    const bytes = new TextEncoder().encode(text)
    const says: [number, number][] = [
      [20, 2],
      [0, 2],
      [0, 2],
      [0, 2],
      [0x5c21, 2],
      [checksumOf(bytes), 4],
      [bytes.length, 4],
      [bytes.length, 4],
      [called.length, 2],
      [0, 2],
    ]

    list.push(header([0x02014b50, 4], [20, 2], ...says, [0, 2], [0, 2], [0, 2], [0, 4], [sizeOf(parts), 4]), called)
    parts.push(header([0x04034b50, 4], ...says), called, bytes)
  }

  const end = header([0x06054b50, 4], [0, 4], [files.length, 2], [files.length, 2], [sizeOf(list), 4], [sizeOf(parts), 4], [0, 2])

  return [...parts, ...list, end]
}

/** The four looks of a cell (`cellXfs` below), by their place: plain, bold, bold in the middle, in the middle. */
const PLAIN = 0
const BOLD = 1
const BOLD_IN_THE_MIDDLE = 2
const IN_THE_MIDDLE = 3

const LOOKS =
  `<styleSheet xmlns="${SHEETS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font>` +
  '<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center"/></xf>' +
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'

/** A line of the file: what it is of, and the two numbers. */
export type LineOfTheOrder = { name: string; men: number; women: number }

/**
 * The file: the three heads, a line for every size and the sum. The words come from the dictionary and the sizes from the
 * list of seven, so nothing in them has to be written differently for XML.
 */
export function shirtsWorkbook(
  sheet: string,
  heads: readonly [size: string, men: string, women: string],
  lines: readonly LineOfTheOrder[],
  sum: LineOfTheOrder,
): Blob {
  const words = (at: string, says: string, look: number) => `<c r="${at}" t="inlineStr" s="${look}"><is><t>${says}</t></is></c>`
  const number = (at: string, value: number, look: number) => `<c r="${at}" s="${look}"><v>${value}</v></c>`
  const line = (one: LineOfTheOrder, at: number, name: number, numbers: number) =>
    `<row r="${at}">${words(`A${at}`, one.name, name)}${number(`B${at}`, one.men, numbers)}${number(`C${at}`, one.women, numbers)}</row>`
  const last = lines.length + 2
  const rows = [
    `<row r="1">${words('A1', heads[0], BOLD)}${words('B1', heads[1], BOLD_IN_THE_MIDDLE)}${words('C1', heads[2], BOLD_IN_THE_MIDDLE)}</row>`,
    ...lines.map((one, at) => line(one, at + 2, PLAIN, IN_THE_MIDDLE)),
    line(sum, last, BOLD, BOLD_IN_THE_MIDDLE),
  ].join('')

  return new Blob(
    zipOf([
      [
        '[Content_Types].xml',
        `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
          `<Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${KIND}.sheet.main+xml"/>` +
          `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="${KIND}.worksheet+xml"/>` +
          `<Override PartName="/xl/styles.xml" ContentType="${KIND}.styles+xml"/></Types>`,
      ],
      [
        '_rels/.rels',
        `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      ],
      [
        'xl/workbook.xml',
        `${XML}<workbook xmlns="${SHEETS}" xmlns:r="${OFFICE}"><sheets><sheet name="${sheet}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      ],
      [
        'xl/_rels/workbook.xml.rels',
        `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/worksheet" Target="worksheets/sheet1.xml"/>` +
          `<Relationship Id="rId2" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`,
      ],
      ['xl/styles.xml', `${XML}${LOOKS}`],
      [
        'xl/worksheets/sheet1.xml',
        `${XML}<worksheet xmlns="${SHEETS}"><dimension ref="A1:C${last}"/><cols><col min="1" max="1" width="12" customWidth="1"/>` +
          `<col min="2" max="3" width="9" customWidth="1"/></cols><sheetData>${rows}</sheetData></worksheet>`,
      ],
    ]),
    { type: XLSX },
  )
}

/** Hands the file to the browser to keep. The address is let go a while later, since some browsers read it after the press. */
export function saveFile(file: Blob, name: string): void {
  const link = document.createElement('a')

  link.href = URL.createObjectURL(file)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
