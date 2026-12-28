import { afterEach, describe, expect, it, vi } from 'vitest'
import { must } from '../../test/at'
import { filesIn } from '../../test/filesInAZip'
import { checksumOf, saveFile, shirtsWorkbook, XLSX } from './shirtsWorkbook'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the order of shirts as an Excel file', () => {
  it('is checked by the sum every zip is checked by', () => {
    /* The check value of CRC-32 as its catalogue gives it. */
    expect(checksumOf(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
    expect(checksumOf(new Uint8Array())).toBe(0)
  })

  it('holds the three columns, the lines it was given and their sum, and nothing else', async () => {
    const file = shirtsWorkbook(
      'Majice 2027',
      ['Veličina', 'M', 'Ž'],
      [
        { name: 'S', men: 2, women: 4 },
        { name: 'XXXL', men: 1, women: 0 },
      ],
      { name: 'Ukupno', men: 3, women: 5 },
    )
    const files = await filesIn(file)

    expect(file.type).toBe(XLSX)
    expect([...files.keys()]).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ])

    const drawn = [...files].map(([name, text]) => {
      const read = new DOMParser().parseFromString(text, 'application/xml')

      expect(read.querySelector('parsererror'), name).toBeNull()

      return read
    })
    const sheet = must(drawn.at(-1), 'the sheet')
    const cells = [...sheet.querySelectorAll('row')].map((row) => [...row.children].map((cell) => [cell.getAttribute('r'), cell.textContent]))

    expect(cells).toEqual([
      [['A1', 'Veličina'], ['B1', 'M'], ['C1', 'Ž']],
      [['A2', 'S'], ['B2', '2'], ['C2', '4']],
      [['A3', 'XXXL'], ['B3', '1'], ['C3', '0']],
      [['A4', 'Ukupno'], ['B4', '3'], ['C4', '5']],
    ])
    expect(sheet.querySelector('dimension')?.getAttribute('ref')).toBe('A1:C4')
    expect(files.get('xl/workbook.xml')).toContain('<sheet name="Majice 2027"')
  })
})

describe('a file handed to the browser', () => {
  it('goes under its name, and its address is let go only later', () => {
    vi.useFakeTimers()

    const letGo = vi.fn()
    const pressed: (string | null)[] = []

    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:majice', revokeObjectURL: letGo }))
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function press(this: HTMLAnchorElement) {
      pressed.push(this.getAttribute('href'), this.download)
    })

    saveFile(new Blob(['x']), 'BTL-majice-2027.xlsx')

    expect(pressed).toEqual(['blob:majice', 'BTL-majice-2027.xlsx'])
    expect(letGo).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(letGo).toHaveBeenCalledExactlyOnceWith('blob:majice')
  })
})
