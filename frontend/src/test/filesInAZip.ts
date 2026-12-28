import { must } from './at'

/** THE FILES IN A ZIP THAT PRESSES NONE OF THEM, by name, read by the list at its end and not by the order they stand in. */
export async function filesIn(zip: Blob): Promise<Map<string, string>> {
  const bytes = new Uint8Array(await bytesOf(zip))
  const says = new DataView(bytes.buffer)
  const text = (from: number, length: number) => new TextDecoder().decode(bytes.subarray(from, from + length))
  const end = bytes.length - 22
  const files = new Map<string, string>()
  let at = says.getUint32(end + 16, true)

  must(says.getUint32(end, true) === 0x06054b50 ? true : undefined, 'the end of a zip')

  for (let left = says.getUint16(end + 10, true); left > 0; left -= 1) {
    const name = says.getUint16(at + 28, true)
    const file = says.getUint32(at + 42, true)

    files.set(text(at + 46, name), text(file + 30 + says.getUint16(file + 26, true), says.getUint32(at + 20, true)))
    at += 46 + name
  }

  return files
}

const bytesOf = (file: Blob): Promise<ArrayBuffer> =>
  new Promise((resolve) => {
    const reader = new FileReader()

    reader.onload = () => {
      if (reader.result !== null && typeof reader.result !== 'string') {
        resolve(reader.result)
      }
    }
    reader.readAsArrayBuffer(file)
  })
