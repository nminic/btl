/**
 * WHAT A TELEPHONE WOULD READ OFF THE PAYMENT CODE A SCREEN DREW, and what a bank would make of it.
 *
 * <p>The shape is `frontend/src/test/readQr.ts`'s, the portal's own precedent: the portal draws its code itself, in SVG
 * (`components/QrCode.tsx`, one square `M<x> <y>h1v1h-1z` per dark module), and the only question worth asking of the
 * drawing is whether it says what it was given. So the squares are read off the drawing in the page, turned into a grid
 * of pixels, and handed to a decoder that is not the encoder (jsQR), which is somebody else's reading of the standard.
 * The text it gives back is then split into the fields of the NBS IPS payload by their tags, the way a bank's reader
 * splits it, so a case asks for the account, the amount, the payer and the reference by name.
 */
import { expect, type Locator } from '@playwright/test'
import jsQR from 'jsqr'
import { notMeasured } from './stack.ts'

/** The text of the code drawn inside `drawn` (an `svg`), or `NOT MEASURED` when nothing in it can be read as one. */
export async function theCodeIn(drawn: Locator): Promise<string> {
  /* ASKED FIRST, so a slip with no code fails by name in a quarter of a minute (btl/CLAUDE.md, odeljak 25). */
  await expect(drawn, 'no payment code is drawn').toBeVisible({ timeout: 15_000 })

  const box = (await drawn.getAttribute('viewBox')) ?? ''
  const figure = (await drawn.locator('path').first().getAttribute('d')) ?? ''
  const span = Number(box.split(' ')[2])
  const dark = new Set([...figure.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map((one) => `${one[2] ?? ''}:${one[1] ?? ''}`))

  /* Said here rather than left to the decoder: the squares are read by the grammar the drawing writes them in, so a
     drawing that wrote them otherwise leaves nothing to read and the failure names the drawing. */
  if (!Number.isInteger(span) || span <= 0 || dark.size === 0) {
    throw notMeasured(`the code is not drawn as squares in a box: viewBox "${box}", ${String(dark.size)} squares`)
  }

  /* Four pixels to a module: headroom for the decoder's sampling, as in `readQr.ts`. */
  const scale = 4
  const side = span * scale
  const pixels = new Uint8ClampedArray(side * side * 4)

  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const on = dark.has(`${String(Math.floor(y / scale))}:${String(Math.floor(x / scale))}`)
      const at = (y * side + x) * 4
      const shade = on ? 0 : 255

      pixels[at] = shade
      pixels[at + 1] = shade
      pixels[at + 2] = shade
      pixels[at + 3] = 255
    }
  }

  const read = jsQR(pixels, side, side)

  if (read === null) {
    throw notMeasured('the drawn code could not be read by a decoder')
  }

  /* THE BYTES, AS UTF-8, which is how the slip is specified (NBS IPS, `C:1`) and how the portal writes it
     (`QrCode.tsx`); jsQR's own text would read them one byte to a letter. */
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(read.binaryData))
}

/** The fields of an NBS IPS payload by their tags (`K:PR|V:01|...|RO:...`), each tag once. */
export function theFieldsOf(payload: string): Record<string, string> {
  const fields: Record<string, string> = {}

  for (const part of payload.split('|')) {
    const at = part.indexOf(':')
    const tag = part.slice(0, at)

    if (at <= 0 || tag in fields) {
      throw notMeasured(`the code holds "${payload}", which is not an IPS payload of tags each written once`)
    }

    fields[tag] = part.slice(at + 1)
  }

  return fields
}
