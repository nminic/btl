import type { Locale } from '../../i18n/config'

/**
 * THE PICTURE OF THE RUNNING PASSPORT AS THE SERVER DRAWS IT: `GET /api/me/passport/{format}/{lang}.jpg`.
 *
 * <p>The member is never named in the request: the route answers whoever the session names, with his own passport and
 * nobody else's. Two shapes of one picture, `feed` (1080 by 1350) for Facebook and Instagram and `story` (1080 by 1920)
 * for TikTok and the stories.
 */
export const PASSPORT_SHAPES = ['feed', 'story'] as const

export type PassportShape = (typeof PASSPORT_SHAPES)[number]

/** Where the picture stands: what the `<img>` draws, what is read into a file, and what is saved. */
export const passportAddress = (shape: PassportShape, locale: Locale): string =>
  `/api/me/passport/${shape}/${locale}.jpg`

/**
 * WHY THERE IS NO PICTURE, each with a sentence of its own on the screen. `busy` is the server saying it is still drawing
 * (503) or that it was asked too often just now (429, the limit in `nginx.conf`), `offline` is a request that reached nobody, and `failed` is every other answer.
 */
export type WhyNoPassport = 'busy' | 'offline' | 'failed'

/** The picture as a file a telephone can be handed, or why there is none. */
export type PassportRead = { file: File } | { why: WhyNoPassport }

const JPEG = 'image/jpeg'

/** The answers that mean „not now". */
const BUSY = [429, 503]

/** The bytes of the picture under the name it is saved by. */
export const passportFile = (bytes: BlobPart[], name: string): File => new File(bytes, name, { type: JPEG })

/** Asks for the picture and answers a file or a reason; it never throws. */
export async function readPassport(address: string, name: string, signal: AbortSignal): Promise<PassportRead> {
  try {
    const answer = await fetch(address, { signal })

    if (!answer.ok) {
      return { why: BUSY.includes(answer.status) ? 'busy' : 'failed' }
    }

    return { file: passportFile([await answer.arrayBuffer()], name) }
  } catch {
    return { why: 'offline' }
  }
}

/**
 * WHETHER THIS BROWSER CAN HAND A PICTURE ON, asked with a file of the very kind that will be handed: a browser may share a
 * link and refuse a file. Asked before the picture has come, so the button does not arrive under the reader's thumb.
 */
export const canShareAPicture = (name: string): boolean =>
  typeof navigator.canShare === 'function' && navigator.canShare({ files: [passportFile([], name)] })

/**
 * SAVES THE PICTURE FROM ITS OWN ADDRESS, and never from a `blob:`: a browser that does not know `download` opens the
 * picture instead, where it can be kept by hand, while a `blob:` opened there is a page of nothing.
 */
export function savePassport(address: string, name: string): void {
  const link = document.createElement('a')

  link.href = address
  link.download = name
  link.click()
}
