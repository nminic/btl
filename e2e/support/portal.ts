/**
 * ONE PERSON TALKING TO THE PORTAL'S ROUTES, with the cookies the portal hands him and the CSRF token
 * echoed the way the portal's own script echoes it (`XSRF-TOKEN` read, `X-XSRF-TOKEN` sent).
 *
 * <p>The seed makes the suite's people with this, straight to the backend: ADL A33, „Podaci za e2e nastaju
 * kroz same rute portala", so nothing here writes a row, and every account is one the portal itself made.
 *
 * <p><b>The session it ends up with is handed to the browser as it is</b> (`storageState`), with the flags
 * the server put on it. The session cookie is `__Host-btl`, `Secure` and host only, so it is kept for
 * `127.0.0.1` without a port and Chrome sends it to nginx on another port of the same machine.
 */
import { readFileSync, writeFileSync } from 'node:fs'

const TOKEN_COOKIE = 'XSRF-TOKEN'
const TOKEN_HEADER = 'X-XSRF-TOKEN'

type Cookie = { value: string; httpOnly: boolean; secure: boolean; sameSite: 'Strict' | 'Lax' | 'None' }

export type Answer = { status: number; text: string; json: () => unknown }

export class Person {
  private readonly jar = new Map<string, Cookie>()

  readonly at: string

  constructor(at: string) {
    this.at = at
  }

  /** A request to a route, with the token the portal asks for on anything that writes. */
  async send(method: string, path: string, body?: unknown): Promise<Answer> {
    if (method !== 'GET' && !this.jar.has(TOKEN_COOKIE)) {
      /* The portal hands the token to whoever reads anything, signed in or not; the codebook of places is
         what its own registration screen reads first, and so is what the backend test of the same
         mechanism reads (`RegistrationOverRealHttpTest`). */
      await this.send('GET', '/api/places')
    }

    const headers: Record<string, string> = {}
    const cookies = [...this.jar].map(([name, one]) => `${name}=${one.value}`).join('; ')

    if (cookies !== '') {
      headers.Cookie = cookies
    }

    const token = this.jar.get(TOKEN_COOKIE)

    if (method !== 'GET' && token !== undefined) {
      headers[TOKEN_HEADER] = token.value
    }

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
    }

    const answered = await fetch(`${this.at}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    })

    this.keep(answered.headers.getSetCookie())

    const text = await answered.text()

    return { status: answered.status, text, json: () => JSON.parse(text) }
  }

  /**
   * A request that carries a file, as the portal's own screens send one (`multipart/form-data`), with the same
   * cookies and token as `send`. The setting of a case that needs a picture to be waiting already, and never the
   * flow a case measures: that one goes through the screen.
   */
  async sendForm(method: string, path: string, form: FormData): Promise<Answer> {
    if (!this.jar.has(TOKEN_COOKIE)) {
      await this.send('GET', '/api/places')
    }

    const token = this.jar.get(TOKEN_COOKIE)
    const headers: Record<string, string> = {
      Cookie: [...this.jar].map(([name, one]) => `${name}=${one.value}`).join('; '),
    }

    if (token !== undefined) {
      headers[TOKEN_HEADER] = token.value
    }

    const answered = await fetch(`${this.at}${path}`, { method, headers, body: form, signal: AbortSignal.timeout(60_000) })

    this.keep(answered.headers.getSetCookie())

    const text = await answered.text()

    return { status: answered.status, text, json: () => JSON.parse(text) }
  }

  private keep(setCookies: string[]) {
    for (const line of setCookies) {
      const [pair = '', ...attributes] = line.split(';').map((part) => part.trim())
      const at = pair.indexOf('=')
      const name = pair.slice(0, at)
      const value = pair.slice(at + 1)
      const flags = attributes.map((one) => one.toLowerCase())

      if (flags.includes('max-age=0') || value === '') {
        this.jar.delete(name)
        continue
      }

      const sameSite = flags.find((one) => one.startsWith('samesite='))?.slice('samesite='.length)

      this.jar.set(name, {
        value,
        httpOnly: flags.includes('httponly'),
        secure: flags.includes('secure'),
        sameSite: sameSite === 'strict' ? 'Strict' : sameSite === 'none' ? 'None' : 'Lax',
      })
    }
  }

  /** Whether the portal has handed this person a cookie of that name. */
  holds(name: string): boolean {
    return this.jar.has(name)
  }

  /** The person whose session a file holds, as `keepTheSessionIn` wrote it: what the server says to HIM, asked from outside any browser. */
  static fromTheSessionIn(at: string, file: string): Person {
    const person = new Person(at)
    const read: unknown = JSON.parse(readFileSync(file, 'utf-8'))
    const cookies: unknown = typeof read === 'object' && read !== null && 'cookies' in read ? read.cookies : []

    for (const one of Array.isArray(cookies) ? cookies : []) {
      if (typeof one === 'object' && one !== null && 'name' in one && 'value' in one && typeof one.name === 'string' && typeof one.value === 'string') {
        person.jar.set(one.name, { value: one.value, httpOnly: true, secure: true, sameSite: 'Lax' })
      }
    }

    return person
  }

  /** The cookies as Playwright's `storageState`, kept for the host only, as the server set them. */
  keepTheSessionIn(file: string) {
    const cookies = [...this.jar].map(([name, one]) => ({
      name,
      value: one.value,
      domain: '127.0.0.1',
      path: '/',
      expires: -1,
      httpOnly: one.httpOnly,
      secure: one.secure,
      sameSite: one.sameSite,
    }))

    writeFileSync(file, JSON.stringify({ cookies, origins: [] }, null, 2))
  }
}
