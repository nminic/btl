import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { at } from '../../test/at'
import {
  answeredWith,
  did,
  forgetEveryCookie,
  refused,
  serverThat,
  type Asked,
} from '../../test/serverAnswers'
import { askTheServer } from './askTheServer'

/**
 * THE ONE PIECE OF THIS INCREMENT THAT SPEAKS TO A SERVER, MEASURED AWAY FROM THE
 * TWO SCREENS THAT USE IT.
 *
 * <p>The screens are measured by what a reader sees; this is measured by what goes
 * over the wire, which is the half no rendered sentence can show. The other end of
 * it - that a real server accepts exactly this - is measured in Java, over a real
 * socket, by `SettingAPasswordOverRealHttpTest`. Neither is the other: this one says
 * what is sent, that one says what is accepted, and a mistake in between would leave
 * either alone.
 */

const HEADER = 'X-XSRF-TOKEN'

let server: { asked: Asked[]; stop: () => void } | null = null

/** What the request at this position carried in the header that matters.
 *
 *  Through `at`, so a case that recorded no such request fails saying so rather than
 *  reading `undefined` off nothing and agreeing that no header was sent. */
function echoedBy(asked: Asked[], index: number): unknown {
  return Reflect.get(Object(at(asked, index).init?.headers), HEADER)
}

beforeEach(() => {
  forgetEveryCookie()
})

afterEach(() => {
  server?.stop()
  server = null
  forgetEveryCookie()
})

describe('the token that proves a request came from the portal', () => {
  it('echoes the cookie the browser is already holding, and reads nothing first', async () => {
    document.cookie = 'XSRF-TOKEN=vec-imam'
    server = serverThat((path) => (path === '/api/password-reset' ? did() : null))

    await askTheServer('/api/password-reset', { token: 'x' })

    /* One request and not two: a read to be handed a cookie that is already here is
       a round trip nobody needs, and on the slower half of the portal's readers it
       is the difference the screen is waiting on. */
    expect(server.asked.map((one) => one.path)).toEqual(['/api/password-reset'])
    expect(echoedBy(server.asked, 0)).toBe('vec-imam')
  })

  it('reads an open route first when there is no cookie, and echoes what that left', async () => {
    /* jsdom does not put a `Set-Cookie` off a made-up `Response` into the jar, so
       the read writes the cookie itself. That is the one thing being stood in for:
       `SignInOverRealHttpTest` measures, over a real socket, that a plain read of an
       open route really does hand out a readable `XSRF-TOKEN`. */
    server = serverThat((path) => {
      if (path === '/api/countries') {
        document.cookie = 'XSRF-TOKEN=tek-stigao'
        return answeredWith(200)
      }

      return path === '/api/email-confirmation' ? did() : null
    })

    await askTheServer('/api/email-confirmation', { token: 'x' })

    expect(server.asked.map((one) => one.path)).toEqual([
      '/api/countries',
      '/api/email-confirmation',
    ])
    expect(echoedBy(server.asked, 1)).toBe('tek-stigao')
  })

  it('sends the request anyway when no read produced a token, and lets the server judge', async () => {
    server = serverThat((path) =>
      path === '/api/countries' ? answeredWith(200) : answeredWith(403),
    )

    const answer = await askTheServer('/api/password-reset', { token: 'x' })

    expect(server.asked.map((one) => one.path)).toEqual([
      '/api/countries',
      '/api/password-reset',
    ])
    /* No header rather than a header carrying the four letters of the word `null`,
       which is what writing it out unconditionally would send. */
    expect(echoedBy(server.asked, 1)).toBeUndefined()
    /* And the refusal is carried back rather than swallowed: a screen has to be able
       to say this happened, which is the whole of the next case in the two screens. */
    expect(answer).toEqual({ got: 'rejected' })
  })

  it('is not fooled by a cookie whose name only begins like ours', async () => {
    /* `contains`, and a prefix without the equals sign, are the two ways this has
       gone wrong elsewhere on the portal. A value from the wrong cookie is echoed
       with nothing said, and the server answers 403 to a reader who did everything
       right. */
    document.cookie = 'XSRF-TOKEN-NESTO=tudje'
    server = serverThat((path) => (path === '/api/countries' ? answeredWith(200) : did()))

    await askTheServer('/api/password-reset', { token: 'x' })

    expect(server.asked.map((one) => one.path)).toEqual([
      '/api/countries',
      '/api/password-reset',
    ])
    expect(echoedBy(server.asked, 1)).toBeUndefined()
  })

  it('echoes the value exactly as the cookie carries it', async () => {
    /* Not decoded on the way out. The mechanism is that two values MATCH; a value
       this file "corrects" is a value the server does not recognise, and the door
       stops opening for anybody. */
    document.cookie = 'XSRF-TOKEN=a%20b'
    server = serverThat(() => did())

    await askTheServer('/api/password-reset', { token: 'x' })

    expect(echoedBy(server.asked, 0)).toBe('a%20b')
  })
})

/**
 * THE RACE TWO FAILED E2E RUNS CAUGHT (CI runs 48811128472 and 49081130911, read from their traces):
 * a browser with no cookie yet, `GET /api/me` and `GET /api/countries` out together, each answered with
 * a different fresh token, and the write leaving with the header of one and the cookie of the other.
 *
 * <p>jsdom attaches no cookie to a made-up request, so the server here judges the way `CsrfFilter`
 * does from what it CAN see: the header against the cookie the jar holds when the request arrives.
 * The other answer landing in between is the server writing the jar itself, inside the first write.
 */
describe('a cookie another answer wrote while the write was on its way', () => {
  /** A server that answers like the stack did: the jar is overwritten under the first write. */
  function aRaceOnTheFirstWrite(path: string, afterwards: () => void) {
    let writes = 0

    return serverThat((where, init) => {
      if (where === '/api/countries') {
        document.cookie = 'XSRF-TOKEN=od-citanja'
        return answeredWith(200)
      }

      if (where !== path) {
        return null
      }

      writes += 1

      if (writes === 1) {
        document.cookie = 'XSRF-TOKEN=od-drugog-odgovora'
        return answeredWith(403)
      }

      afterwards()

      const echoed: unknown = Reflect.get(Object(init?.headers), HEADER)
      const inTheJar = document.cookie.split(';').map((one) => one.trim()).find((one) => one.startsWith('XSRF-TOKEN='))

      return inTheJar === `XSRF-TOKEN=${String(echoed)}` ? did() : answeredWith(403)
    })
  }

  it('is sent once more with the token the jar now holds, the same verb and the same body, and that answer is the one carried back', async () => {
    server = aRaceOnTheFirstWrite('/api/email-confirmation', () => undefined)

    const answer = await askTheServer('/api/email-confirmation', { token: 'iz-pisma' })

    expect(server.asked.map((one) => one.path)).toEqual([
      '/api/countries',
      '/api/email-confirmation',
      '/api/email-confirmation',
    ])
    /* The two tokens apart, so the second request cannot pass by echoing the first again. */
    expect(echoedBy(server.asked, 1)).toBe('od-citanja')
    expect(echoedBy(server.asked, 2)).toBe('od-drugog-odgovora')
    expect(at(server.asked, 2).init?.method).toBe('POST')
    expect(at(server.asked, 2).init?.body).toBe(JSON.stringify({ token: 'iz-pisma' }))
    expect(answer).toEqual({ got: 'done', body: undefined })
  })

  it('keeps the verb it was given, and not the one most writes use', async () => {
    server = aRaceOnTheFirstWrite('/api/teams/7', () => undefined)

    const answer = await askTheServer('/api/teams/7', { name: 'Brzi' }, 'PUT')

    expect(at(server.asked, 2).init?.method).toBe('PUT')
    expect(at(server.asked, 2).init?.body).toBe(JSON.stringify({ name: 'Brzi' }))
    expect(answer).toEqual({ got: 'done', body: undefined })
  })

  it('is sent once more and never twice, even when the jar changes again under the second', async () => {
    server = aRaceOnTheFirstWrite('/api/email-confirmation', () => {
      document.cookie = 'XSRF-TOKEN=od-treceg-odgovora'
    })

    const answer = await askTheServer('/api/email-confirmation', { token: 'iz-pisma' })

    expect(server.asked.map((one) => one.path)).toEqual([
      '/api/countries',
      '/api/email-confirmation',
      '/api/email-confirmation',
    ])
    expect(answer).toEqual({ got: 'rejected' })
  })

  it('is sent once more when the jar held no token as the write was sent and holds one now, since a jar that was empty can have been filled', async () => {
    /* The branch `token === null` meets `now !== null`: no read produced a token, the write left without
       a header, and another answer then wrote the cookie. Without this case the guard `now !== token`
       could be changed to `token !== null && now !== token` and every other case would stay green. */
    let writes = 0

    server = serverThat((path) => {
      if (path === '/api/countries') {
        return answeredWith(200)
      }

      if (path !== '/api/email-confirmation') {
        return null
      }

      writes += 1

      if (writes === 1) {
        document.cookie = 'XSRF-TOKEN=stigao-posle'
        return answeredWith(403)
      }

      return did()
    })

    const answer = await askTheServer('/api/email-confirmation', { token: 'iz-pisma' })

    expect(server.asked.map((one) => one.path)).toEqual([
      '/api/countries',
      '/api/email-confirmation',
      '/api/email-confirmation',
    ])
    expect(echoedBy(server.asked, 1)).toBeUndefined()
    expect(echoedBy(server.asked, 2)).toBe('stigao-posle')
    expect(answer).toEqual({ got: 'done', body: undefined })
  })

  it('is not sent again when the jar still holds the token it carried, which is a refusal and not the race', async () => {
    document.cookie = 'XSRF-TOKEN=imam'
    server = serverThat(() => answeredWith(403))

    const answer = await askTheServer('/api/email-confirmation', { token: 'iz-pisma' })

    expect(server.asked.map((one) => one.path)).toEqual(['/api/email-confirmation'])
    expect(answer).toEqual({ got: 'rejected' })
  })

  it('is not sent again when the refusal left the jar empty, since there is nothing new to carry', async () => {
    document.cookie = 'XSRF-TOKEN=imam'
    server = serverThat(() => {
      forgetEveryCookie()
      return answeredWith(403)
    })

    const answer = await askTheServer('/api/email-confirmation', { token: 'iz-pisma' })

    expect(server.asked.map((one) => one.path)).toEqual(['/api/email-confirmation'])
    expect(answer).toEqual({ got: 'rejected' })
  })

  it('is not sent again on any other number, even when the jar changed under it', async () => {
    document.cookie = 'XSRF-TOKEN=imam'
    server = serverThat(() => {
      document.cookie = 'XSRF-TOKEN=nov'
      return refused('theLinkIsNoGood')
    })

    const answer = await askTheServer('/api/email-confirmation', { token: 'iz-pisma' })

    expect(server.asked.map((one) => one.path)).toEqual(['/api/email-confirmation'])
    expect(answer).toEqual({ got: 'refused', reason: 'theLinkIsNoGood' })
  })
})

describe('what one answer is taken to mean', () => {
  beforeEach(() => {
    document.cookie = 'XSRF-TOKEN=imam'
  })

  it('reads 204 as done', async () => {
    server = serverThat(() => did())

    expect(await askTheServer('/api/password-reset', {})).toEqual({ got: 'done' })
  })

  it('reads 201 as done too, which is what /api/teams and /api/comments answer', async () => {
    server = serverThat(() => answeredWith(201))

    expect(await askTheServer('/api/teams', {})).toEqual({ got: 'done' })
  })

  it('reads 403 as a request nobody proved came from the portal', async () => {
    server = serverThat(() => answeredWith(403))

    expect(await askTheServer('/api/password-reset', {})).toEqual({ got: 'rejected' })
  })

  it('carries the route own word for a refusal, and never one of ours', async () => {
    server = serverThat(() => refused('thePasswordHasLeaked'))

    expect(await askTheServer('/api/password-reset', {})).toEqual({
      got: 'refused',
      reason: 'thePasswordHasLeaked',
    })
  })

  it('does not invent a reason for a refusal that carries none', async () => {
    /* Three bodies, one answer, and it is deliberately not `refused`: a screen that
       was handed an empty reason would look it up, miss, and print the word for a
       cause nobody named. */
    for (const body of ['not json at all', '"a string"', '{"reason":""}']) {
      server?.stop()
      server = serverThat(() => new Response(body, { status: 400 }))

      expect(await askTheServer('/api/password-reset', {})).toEqual({ got: 'wrong', status: 400 })
    }
  })

  it('carries the rows a group was refused for, by their place and their word', async () => {
    /* `ResultsByTheLeagueApi` refuses a save of several rows with one word for the whole of it and
       a row for each one to blame (19.10.2026). The rows are what the screen names each row by. */
    const body = { reason: 'aRowIsWrong', rows: [{ row: 1, reason: 'theMemberIsNamedTwice' }, { row: 0, reason: 'theFormIsNotComplete' }] }

    server = serverThat(() => new Response(JSON.stringify(body), { status: 400 }))

    expect(await askTheServer('/api/races/1/results', {})).toEqual({ got: 'refused', ...body })
  })

  it('carries no rows where the body has none, or has a list of something else', async () => {
    /* The second and third: a list with one entry of another shape is not a list of rows and is
       answered as none rather than half read, so a screen never draws a sentence under a row the
       server did not name. The refusal itself still stands. */
    for (const rows of [undefined, [null], [5], [{ row: 1 }], [{ row: '1', reason: 'x' }], 'rows']) {
      server?.stop()
      server = serverThat(
        () => new Response(JSON.stringify({ reason: 'aRowIsWrong', rows }), { status: 400 }),
      )

      expect(await askTheServer('/api/races/1/results', {})).toEqual({ got: 'refused', reason: 'aRowIsWrong' })
    }
  })

  it('answers with the number for anything else, so the screen can say it', async () => {
    server = serverThat(() => answeredWith(500))

    expect(await askTheServer('/api/password-reset', {})).toEqual({ got: 'wrong', status: 500 })
  })

  it('carries a refusal named by a 409 exactly as one named by a 400', async () => {
    /* One route answers 409 for one of its three refusals - registering at an address
       somebody already holds - and names it in the body like every other. The number is
       deliberately not carried back: a name is what the screen looks a sentence up by,
       and a screen that told the two numbers apart would be keeping a fact the name
       already holds. */
    server = serverThat(() => refused('theAddressIsTaken', 409))

    expect(await askTheServer('/api/registration', {})).toEqual({
      got: 'refused',
      reason: 'theAddressIsTaken',
    })
  })

  it('says which number it was when a 409 carries no reason anybody can read', async () => {
    /* THE NUMBER ITSELF, AND IT HAD NO CASE UNTIL 21.09.2026: written back as a literal
       400 the whole package stayed green, and a 409 whose body nobody could read would
       have told the reader „Ništa nije sačuvano (greška 400)" - a number that was never on
       the wire. The reason is not invented either, for the same reason the 400 beside
       this one does not invent one: a refusal nobody can name is not one of the three
       the screens know. */
    server = serverThat(() => new Response('not json at all', { status: 409 }))

    expect(await askTheServer('/api/registration', {})).toEqual({ got: 'wrong', status: 409 })
  })

  it('carries a refusal named by a 429 exactly as one named by a 400', async () => {
    /* The three doors that send a letter to an address the caller names refuse past their hourly
       allowance with 429 and the reason in the body (`AttemptsAtTheDoor`, owner 21.11.2026). */
    server = serverThat(() => refused('tooManyAttempts', 429))

    expect(await askTheServer('/api/email-confirmation/resend', {})).toEqual({
      got: 'refused',
      reason: 'tooManyAttempts',
    })
  })

  it('carries a refusal named by a 503, and leaves one that names nothing the bare number', async () => {
    server = serverThat(() => refused('theTranslatorDidNotAnswer', 503))

    expect(await askTheServer('/api/pages/pravilnik/draft/translated', {})).toEqual({
      got: 'refused',
      reason: 'theTranslatorDidNotAnswer',
    })

    server.stop()
    server = serverThat(() => new Response('<html>503</html>', { status: 503 }))

    expect(await askTheServer('/api/pages/pravilnik/draft/translated', {})).toEqual({ got: 'wrong', status: 503 })
  })

  it('leaves a 429 with no reason in it the bare number, which is the proxy speaking', async () => {
    /* nginx's own per-minute limit answers 429 with a page of its own (`frontend/nginx.conf`). Read
       as `tooManyAttempts` it would tell the reader to wait an hour over a limit that lets him in
       twelve seconds later; the general sentence for a number is the true one. */
    server = serverThat(() => new Response('<html>429 Too Many Requests</html>', { status: 429 }))

    expect(await askTheServer('/api/registration', {})).toEqual({ got: 'wrong', status: 429 })
  })

  it('says nothing came back when the request never got an answer', async () => {
    server = serverThat(() => {
      throw new TypeError('Failed to fetch')
    })

    expect(await askTheServer('/api/password-reset', {})).toEqual({ got: 'nothing' })
  })

  it('says the same when it is the read for the token that cannot be made', async () => {
    forgetEveryCookie()
    server = serverThat(() => {
      throw new TypeError('Failed to fetch')
    })

    /* And nothing is sent: there is no server to send it to, and what this caller
       would have been sending is a password. */
    expect(await askTheServer('/api/password-reset', { password: 'ne-salji-me' })).toEqual({
      got: 'nothing',
    })
    expect(server.asked.map((one) => one.path)).toEqual(['/api/countries'])
  })
})

describe('what is sent', () => {
  beforeEach(() => {
    document.cookie = 'XSRF-TOKEN=imam'
  })

  it('posts what it was given, whole, as the body and nowhere else', async () => {
    server = serverThat(() => did())

    await askTheServer('/api/password-reset', { token: 'tk', password: 'a', passwordRepeat: 'b' })

    const sent = at(server.asked, 0)

    expect(sent.path).toBe('/api/password-reset')
    expect(sent.init?.method).toBe('POST')
    expect(sent.init?.body).toBe('{"token":"tk","password":"a","passwordRepeat":"b"}')
    /* AND IT SAYS WHAT SHAPE THAT BODY IS. Read here beside the body rather than in a
       case of its own, because the header and the body are one decision: JSON goes with
       the JSON header, and the case below is the same decision the other way round. */
    expect(Reflect.get(Object(sent.init?.headers), 'Content-Type')).toBe('application/json')
  })

  it('hands a FormData over whole, and lets the browser write the type', async () => {
    /* THE FOURTH WIDENING OF THIS FILE, AND THE ONE THAT CANNOT BE MEASURED BY A SCREEN.
     *
       `POST /api/me/photo` is the one route that takes a file (`member/photoWrites.ts`),
       and two things have to be true of the request or nothing arrives:
     *
       1. THE BODY IS THE FormData ITSELF. `JSON.stringify` of one is `"{}"` - measured,
          not reasoned: every part of a FormData is on an internal slot and none on an own
          property - so serialised it reaches `MePhotoApi` as an empty object, which
          answers `theFormIsNotComplete` about a picture that was really chosen.
       2. NO `Content-Type` IS SET. `fetch` writes `multipart/form-data` with a boundary of
          its own, and only where nothing else has written one. A `Content-Type` put here
          would name a boundary that is in no body, and the route would read nought parts
          out of a request that carried five megabytes.
     *
       The token still goes: `ApiSecurity` protects what changes something, whatever shape
       it arrived in. */
    const body = new FormData()

    body.append('picture', new File(['bytes'], 'lice.jpg', { type: 'image/jpeg' }))
    body.append('cropX', '0.50000000')

    server = serverThat(() => did())

    await askTheServer('/api/me/photo', body)

    const sent = at(server.asked, 0)

    expect(sent.path).toBe('/api/me/photo')
    expect(sent.init?.method).toBe('POST')
    /* The very object, and never a copy or a rendering of it. */
    expect(sent.init?.body).toBe(body)
    /* Not merely „not application/json": nothing at all, under any spelling, because a
       header of the right name with a wrong boundary is the failure this is about. */
    expect(
      Object.keys(Object(sent.init?.headers)).filter(
        (one) => one.toLowerCase() === 'content-type',
      ),
    ).toEqual([])
    expect(echoedBy(server.asked, 0)).toBe('imam')
  })
})

/**
 * THE PROXY SAYING THE SITE IS LOCKED, TOLD FROM THE PORTAL SAYING NO (owner, 22.10.2026,
 * `btl-produkt/ADL.md`, „portal to kaže i nudi novu karticu").
 *
 * <p>Measured from outside on 22.10.2026, without sending any access word: the proxy answers
 * `401`, `WWW-Authenticate: Basic realm="restricted"`, `Content-Length: 0`. The portal's own 401
 * (`SignInApi`'s `no()`, the chain's entry point) carries no `WWW-Authenticate` at all, and
 * `ApiSecurityTest` and `SignInApiTest` hold THAT half on the server. This file holds the half that
 * reads it: the number is the same on both, so the challenge is the whole of the difference, and every
 * case below is one cell of the table status x challenge.
 *
 * <p>The two sources of the one fact a case can be written from are kept apart: a 401 WITHOUT the
 * challenge is the portal's (and stays `wrong`, which is what makes `SignIn` say „wrong password"),
 * and a challenge on a number that is NOT 401 is not the lock. Written from the number alone, or
 * from the header alone, the first two cases of each table would be red.
 */
describe('the site being locked, which is a 401 that asks the browser for a password', () => {
  const CHALLENGE = 'Basic realm="restricted"'

  /** A 401 as the proxy gives it: no body, the challenge on it. */
  function lockedBy(challenge: string): Response {
    return new Response(null, { status: 401, headers: { 'www-authenticate': challenge } })
  }

  beforeEach(() => {
    document.cookie = 'XSRF-TOKEN=imam'
  })

  it('is told apart from the answer to a write that arrived and was refused', async () => {
    server = serverThat(() => lockedBy(CHALLENGE))

    /* Nothing is carried but the word itself: not the number, not the realm, not the header. */
    expect(await askTheServer('/api/registration', { email: 'a@b.rs' })).toEqual({ got: 'locked' })
  })

  it('reads the challenge and not the realm, which is a word in a configuration this repository does not hold', async () => {
    for (const challenge of ['Basic realm="nesto-drugo"', 'Basic', 'Basic realm=bez-navodnika']) {
      server?.stop()
      server = serverThat(() => lockedBy(challenge))

      expect(await askTheServer('/api/registration', {}), challenge).toEqual({ got: 'locked' })
    }
  })

  it('reads the scheme however it is spelt, because schemes are not case sensitive', async () => {
    for (const challenge of ['basic realm="x"', 'BASIC realm="x"']) {
      server?.stop()
      server = serverThat(() => lockedBy(challenge))

      expect(await askTheServer('/api/registration', {}), challenge).toEqual({ got: 'locked' })
    }
  })

  it('does not take the portal’s own 401 for the lock, which is the same number with no challenge', async () => {
    server = serverThat(() => answeredWith(401))

    /* The cell that fails if the lock is read from the number: this is `SignInApi`'s answer to a
       wrong password, and `SignIn` tells that reader the password was wrong. */
    expect(await askTheServer('/api/sign-in', {})).toEqual({ got: 'wrong', status: 401 })
  })

  it('does not take a challenge of another scheme for something a new tab can answer', async () => {
    for (const challenge of ['Bearer realm="x"', 'Digest realm="x"', 'Basically realm="x"', '']) {
      server?.stop()
      server = serverThat(() => lockedBy(challenge))

      expect(await askTheServer('/api/registration', {}), challenge).toEqual({
        got: 'wrong',
        status: 401,
      })
    }
  })

  it('reads a challenge on any number but 401 as that number, because the proxy asks with 401 and nothing else', async () => {
    const challenge = { 'www-authenticate': CHALLENGE }

    for (const status of [400, 404, 409, 500, 502]) {
      server?.stop()
      server = serverThat(() => new Response(null, { status, headers: challenge }))

      expect(await askTheServer('/api/registration', {}), String(status)).toEqual({
        got: 'wrong',
        status,
      })
    }

    server?.stop()
    server = serverThat(() => new Response(null, { status: 403, headers: challenge }))
    expect(await askTheServer('/api/registration', {})).toEqual({ got: 'rejected' })

    server?.stop()
    server = serverThat(() => new Response(null, { status: 204, headers: challenge }))
    expect(await askTheServer('/api/registration', {})).toEqual({ got: 'done', body: undefined })
  })

  it('says it on a first write too, when the read for the token met the lock as well', async () => {
    /* The case the owner met: a tab brought back after a rest has no cookie AND no password, so the
       read for the token is answered 401 by the proxy and the write after it is answered the same.
       The word is the write's, and the write is still sent: the proxy is what judges it. */
    forgetEveryCookie()
    server = serverThat(() => lockedBy(CHALLENGE))

    expect(await askTheServer('/api/registration', { email: 'a@b.rs' })).toEqual({ got: 'locked' })
    expect(server.asked.map((one) => one.path)).toEqual(['/api/countries', '/api/registration'])
  })

  it('reads it for every verb a write is sent with', async () => {
    for (const how of ['POST', 'PUT', 'DELETE'] as const) {
      server?.stop()
      server = serverThat(() => lockedBy(CHALLENGE))

      expect(await askTheServer('/api/leagues/1', {}, how), how).toEqual({ got: 'locked' })
    }
  })
})
