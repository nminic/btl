/**
 * THE FIRST THING ON THIS PORTAL THAT ASKS THE SERVER TO DO SOMETHING, AND IT IS
 * DELIBERATELY THE SMALLEST THING THAT CAN.
 *
 * **This said everything else reads generated files out of `/mock` and that `BASE` is
 * untouched, and both went out of date on 21.09.2026**, when ADL A50 was carried out and
 * the fourteen resources moved to `/api` in one go (`data/client.ts`). What the paragraph
 * was for survives it: these two routes are not resources and belong on no list of them.
 * They are the other half of a message the server already posted - a link, spent once -
 * so there is nothing of them to cache and no name of them in `RESOURCE_NAMES`.
 *
 * **It is not a client for the portal and must not become one.** Two screens of one
 * increment share it because the alternative is two homes for one fact, and the fact
 * here is the token below. ~~The screen after these may copy this file and change it
 * rather than import it and widen it; that is the cheaper mistake of the two.~~
 *
 * **That last sentence was weighed when the third screen arrived, on 21.09.2026, and
 * the other road was taken.** Registration was widened into rather than copied out of,
 * and the reason is the sentence above it: the fact being shared is the token, and
 * copying would have made a third home for it. What the widening cost is one branch -
 * 409 read exactly as 400 - because the shape was already right: these routes refuse
 * BY NAME, and a name is a name whichever number carries it. Copying would have cost
 * the token, the cookie jar, the read that hands it out, and the four answers, all
 * twice. The sentence stands as a warning about what this file must not grow into; it
 * was not a warning against this.
 *
 * **THE TOKEN, WHICH IS THE ONLY PART OF THIS THAT IS NOT OBVIOUS.** `ApiSecurity`
 * configures `csrf.spa()`, which keeps the token in a cookie readable by script and
 * expects it echoed in a header. The sequence is measured over a real socket rather
 * than read out of the configuration - `SignInOverRealHttpTest` reads the cookie off
 * a plain read of an open route and echoes it, and a wrong value in the same shape is
 * refused - and `SettingAPasswordOverRealHttpTest` measures the very pair of requests
 * this file sends, against the very route it sends them to.
 *
 * **What is echoed is what the cookie holds, character for character.** Nothing is
 * decoded on the way out. The whole mechanism is that two values match, so a value
 * this file "corrects" is a value the server does not recognise, and the one failure
 * that buys is a door nobody can open - which is the fault a security round found in
 * this very mechanism on 12.09.2026, from the other end.
 *
 * **NOTHING HERE WRITES WHAT IT IS GIVEN ANYWHERE BUT INTO THE BODY OF ONE REQUEST.**
 * Not to the console, not into an address, not into storage, and not into anything it
 * answers with. One of the two callers sends a password; `newPassword.test.tsx` holds
 * that rule by sweeping every place a value could land rather than by trusting this
 * paragraph.
 */

/** What the server hands out, and the header it wants it back in. Both measured. */
const TOKEN_COOKIE = 'XSRF-TOKEN'

const TOKEN_HEADER = 'X-XSRF-TOKEN'

/**
 * The read that gets the cookie when the browser has none yet, which on a link out
 * of a message is always: nothing else on the portal has spoken to `/api` at all.
 *
 * One of `ApiSecurity.READ_BY_ANYBODY`, so it needs nobody signed in, and one of the
 * small ones on purpose. Deliberately not `/api/places`, which is the codebook of
 * every town in the world and around 1.3 MB of it (`data/client.ts`): a megabyte
 * fetched to be handed a cookie is a screen that arrives late for no reason.
 */
const A_READ_THAT_HANDS_OUT_THE_TOKEN = '/api/countries'

/**
 * What came back, in the four shapes a caller has anything different to say about.
 *
 * `refused` carries the server's own word for why, never a sentence of ours built on
 * top of it: the routes tell three refusals apart on purpose, and a screen that folds
 * them into "something went wrong" hands the reader a form to press again with no
 * idea what to change.
 */
/** One row of a group a route refused, by its place in what was sent and the word for why. */
export type RowRefused = { row: number; reason: string }

export type Answer =
  /**
   * 204, which is what signing in, signing out and registering answer when they did
   * the thing - or 201, which is what `/api/teams`, `/api/comments` and `/api/leagues`
   * answer instead, because each of those is a ROW now standing somewhere rather than
   * a state simply changed - or 200, which is what a route that CHANGES a record
   * answers with the record as it now stands (`PUT /api/me`, `PUT /api/leagues/{id}`).
   * Read as one outcome and not three: all of them mean the write went through, and
   * which number a route chose is that route's business.
   *
   * <p><b>`body` is what the answer carried, and it is `undefined` where it carried
   * nothing.</b> It said here until 25.09.2026 that no screen reads it, and
   * `POST /api/leagues` is the first that must: it answers 201 with the id the database
   * handed out, and that id is the whole of what the administration screen can then
   * address the new competition by (`admin/AdminLeagues.tsx`). Without it the screen
   * would have to invent one, which is what the session overlay used to do - counting
   * down from nought (`admin/raceIds.ts`) - and the panel underneath would have posted
   * races to `/api/leagues/-1/races`.
   *
   * <p><b>It is `unknown` and is never claimed to be anything</b> (ADL A14). What comes
   * off the wire is narrowed by looking at it, which is the same rule `refusalIn` below
   * reads a refusal by and `admin/leagueCounted.ts` reads a served field by. A body of
   * some other shape therefore answers „nothing of the kind is there" rather than being
   * asserted into a type.
   */
  | { got: 'done'; body: unknown }
  /**
   * A refusal the route named, whether it numbered it 400 or 409.
   *
   * <p><b>The number is deliberately not carried and the name is.</b> Two numbers mean
   * one thing here - „no, and here is why" - and a screen that told them apart would be
   * keeping a fact the reason already carries. `/api/registration` answers 409 for one
   * refusal of its three (`theAddressIsTaken`) and 400 for the other two, and all three
   * end in the same place: a sentence chosen by name.
   *
   * <p><b>And the rows, where a route refused a group and named the row to blame</b>
   * (`ResultsByTheLeagueApi`'s `NotEntered`, `CompetitorWriteApi`'s shape: `{reason, rows: [{row,
   * reason}]}`). Present only where the body carries such a list, so every refusal that never
   * did reads exactly as before. A row is its place in what was sent, counted from nought.
   */
  | { got: 'refused'; reason: string; rows?: RowRefused[] }
  /** 403: the token did not match, or there was none to send. */
  | { got: 'rejected' }
  /**
   * 401 WITH A BASIC CHALLENGE ON IT: the proxy in front of the portal asked for an access word the
   * browser no longer holds, and the request never reached the portal.
   *
   * <p>Owner, 22.10.2026 (`btl-produkt/ADL.md`, „portal to kaže i nudi novu karticu"). While the
   * site is locked (`basic_auth` at the edge, outside this repository) a browser asks for the word
   * when a PAGE loads and then sends it with every request, but it opens no window for a `fetch`:
   * a tab brought back after a long rest has forgotten it, and the first write is answered 401 by
   * the proxy, not by the portal. Measured from outside on 22.10.2026: that answer carries
   * `WWW-Authenticate: Basic realm="restricted"` and no body. <b>The number alone cannot tell it from
   * the portal's own 401</b> (a wrong password, `SignInApi`), so the challenge does, and the portal
   * never sends one (`ApiSecurityTest`, `SignInApiTest` hold that half). Carries nothing: no status,
   * no header, no text of the answer.
   */
  | { got: 'locked' }
  /** Any other answer, carrying the number so the screen can say it rather than
   *  guess at it. A 400 whose body holds no reason lands here too, because a
   *  refusal nobody can name is not one of the three the screens know. */
  | { got: 'wrong'; status: number }
  /** The request never got an answer at all. */
  | { got: 'nothing' }

/**
 * WHETHER THIS ANSWER IS THE PROXY SAYING THE SITE IS LOCKED, and not the portal saying no.
 *
 * <p>A 401 that carries a `Basic` challenge, and nothing else. <b>The status alone is the portal's
 * too</b> (a wrong password is 401 with no challenge), and <b>a challenge on any other status is
 * not read</b>: the proxy asks for its word with 401 and with nothing else, so a 500 that happens to
 * carry the header is a 500.
 *
 * <p><b>The scheme is read and the realm is not.</b> The realm is a word in a proxy configuration
 * that lives outside this repository (`restricted` on 22.10.2026), so a copy of it here would be a
 * second home for a fact the proxy owns, and would stop recognising the lock the day somebody
 * renamed it. The scheme is what makes the sentence true: only a `Basic` word is something the
 * reader can type into a new tab and have the browser keep. Schemes are not case sensitive.
 */
function isTheLock(answer: Response): boolean {
  return answer.status === 401 && /^basic\b/i.test(answer.headers.get('www-authenticate') ?? '')
}

/**
 * The token the browser is holding, or nothing.
 *
 * Matched on the whole name and the equals sign after it, never on a prefix: a cookie
 * called `XSRF-TOKEN-SOMETHING` is a different cookie, and a comparison that let it
 * through would echo a value the server never issued and be refused with nothing said.
 */
function tokenInTheCookieJar(): string | null {
  const found = document.cookie
    .split(';')
    .map((one) => one.trim())
    .find((one) => one.startsWith(`${TOKEN_COOKIE}=`))

  return found === undefined ? null : found.slice(TOKEN_COOKIE.length + 1)
}

/**
 * The token, reading an open route for it first where the browser holds none.
 *
 * The read is not guarded here on purpose. If it cannot be made at all there is no
 * server to talk to, and the caller below turns that into one honest sentence instead
 * of sending a password into a connection that is not there.
 */
async function beHandedTheToken(): Promise<string | null> {
  const already = tokenInTheCookieJar()

  if (already !== null) {
    return already
  }

  await fetch(A_READ_THAT_HANDS_OUT_THE_TOKEN)

  return tokenInTheCookieJar()
}

/**
 * The word a route used for its refusal, or nothing where the body does not carry one.
 *
 * Read without an assertion (ADL A14): what comes off the wire is `unknown` and is
 * narrowed by looking at it, so a body of some other shape answers "no reason" rather
 * than being claimed to hold one.
 */
async function refusalIn(answer: Response): Promise<{ reason: string; rows?: RowRefused[] } | null> {
  let body: unknown

  try {
    body = await answer.json()
  } catch {
    return null
  }

  if (typeof body !== 'object' || body === null) {
    return null
  }

  const reason: unknown = Reflect.get(body, 'reason')

  if (typeof reason !== 'string' || reason === '') {
    return null
  }

  const rows = rowsIn(Reflect.get(body, 'rows'))

  return rows === undefined ? { reason } : { reason, rows }
}

/**
 * THE ROWS A GROUP WAS REFUSED FOR, or nothing where the body carries no such list. Narrowed by
 * looking, like the reason above: a list with one entry of another shape is not a list of rows,
 * and is answered as none rather than half read.
 */
function rowsIn(said: unknown): RowRefused[] | undefined {
  if (!Array.isArray(said)) {
    return undefined
  }

  const items: unknown[] = said
  const rows: RowRefused[] = []

  for (const one of items) {
    if (typeof one !== 'object' || one === null) {
      return undefined
    }

    const row: unknown = Reflect.get(one, 'row')
    const reason: unknown = Reflect.get(one, 'reason')

    if (typeof row !== 'number' || typeof reason !== 'string') {
      return undefined
    }

    rows.push({ row, reason })
  }

  return rows
}

/**
 * Whatever the answer carried, or nothing at all.
 *
 * <p>The same read `refusalIn` makes and for the same reason: 204 carries no body, a 201
 * may carry one, and `json()` throws on both an empty body and a body that is not JSON.
 * Caught rather than guarded by a header, because a route that answers 200 with nothing
 * and a route that answers 200 with a record are the same outcome to every caller but
 * one, and the one may look.
 */
async function bodyIn(answer: Response): Promise<unknown> {
  try {
    return await answer.json()
  } catch {
    return undefined
  }
}

/**
 * Sends one thing to one route and says what came back.
 *
 * @param path what is being asked, an address under `/api`
 * @param said the body, which is the only place anything given here is written.
 *
 *             **A `FormData` IS A BODY TOO, SINCE 26.09.2026, AND THAT IS THE FOURTH
 *             WIDENING OF THIS FILE FOR THE THIRD TIME ON ONE REASON.** Registration
 *             (21.09.2026), `DELETE` (24.09.2026) and `PUT` back with its caller
 *             (25.09.2026) were each weighed against copying this file, and each time the
 *             answer was the same sentence: the fact being shared is the TOKEN. Sending a
 *             file is the same question asked about the SHAPE OF THE BODY rather than
 *             about the verb, and the copy would have been a second home for the name of
 *             the cookie, the name of the header, the read that hands the token out and
 *             all five answers - so that one `if` could differ.
 *
 *             **What the branch really is: the `Content-Type` is NOT SET.** A multipart
 *             body is not one header but a header carrying a boundary, and the boundary is
 *             a string only whoever encoded the body knows. Written by hand here it would
 *             be a header naming a boundary that is not in the body, and the server would
 *             read nought parts out of a request that carried a file. So the browser is
 *             left to write it, which it does only where nothing else has.
 *
 *             **And nothing here learns what is IN it.** `POST /api/me/photo`
 *             (`member/photoWrites.ts`) is the one caller, it builds its own parts, and
 *             this file goes on taking an address and a body and reporting one of five
 *             answers.
 * @param how  the verb, and `POST` where nothing says otherwise.
 *
 *             **Widened on 24.09.2026 for ONE verb and no more, on the same reasoning that
 *             widened this file for registration: the fact being shared is the TOKEN.**
 *             Taking a race out of a competition is `DELETE
 *             /api/leagues/{id}/races/{raceId}` (`admin/LeagueRaceModeration.tsx`), and a
 *             copy of this file with one word changed would have been a second home for the
 *             cookie jar, the read that hands the token out and the five answers - all so
 *             that one string could differ. Everything else about that route is the shape
 *             this file already had: it refuses BY NAME, and a name is a name whichever verb
 *             carried it.
 *
 *             **`PUT` STOOD HERE FOR AN AFTERNOON, WENT, AND CAME BACK ON 25.09.2026 WITH
 *             ITS CALLER, which is what the line it left behind said would happen.** That
 *             line read „it comes back with its caller", and the caller is
 *             `PUT /api/leagues/{id}`, now sent by `admin/AdminLeagues.tsx` (and until
 *             21.11.2026 by the terms and the prizes on the public list of competitions as
 *             well, which the owner sent to that form on that day). The branch is
 *             therefore reachable from a screen rather than claimed to be needed, which is
 *             the whole difference from the afternoon it was removed.
 *
 *             **`tellTheServer` STOOD BESIDE THIS AND IS GONE IN THE SAME BREATH.** It was
 *             written on 24.09.2026 as a MERGE decision and said so in its own words - „the
 *             day both have landed these fold into one function with one `method`
 *             parameter; the `method` argument here is already that parameter, so the
 *             folding is a deletion rather than a rewrite". Both landed (PR 361 and PR 362),
 *             so this is that deletion. What it carried that this did not is the 200 below.
 *
 *             **Two entry points would not have been a tidiness question but a second home
 *             for one fact.** Both would have taken `PUT`, and they read a different set of
 *             numbers as success, so the day a third route answered 200 the answer would
 *             have depended on which of the two a screen happened to import.
 *
 *             **What is NOT widened:** nothing here learns anything about a resource. It
 *             takes an address and a body and reports one of five answers, as before.
 */
export async function askTheServer(
  path: string,
  said: object,
  how: 'POST' | 'PUT' | 'DELETE' = 'POST',
): Promise<Answer> {
  let answer: Response

  try {
    const token = await beHandedTheToken()

    answer = await send(path, said, how, token)

    /* SENT ONCE MORE, AND ONLY ONCE, WHEN THE JAR CHANGED UNDER THE REQUEST. Measured on 11.12 and
       13.12.2026 in the traces of two failed e2e runs (CI runs 48811128472 and 49081130911): a browser
       holding no cookie yet opened the link out of a letter, and the shell's `GET /api/me` and this
       file's `GET /api/countries` went out together. Each was answered with a DIFFERENT fresh
       `XSRF-TOKEN`, because `csrf.spa()` mints one for every request that carries none. The read here
       finished first, its token went into the header, the other answer then overwrote the cookie, and
       `POST /api/email-confirmation` left carrying the header of one and the cookie of the other: 403,
       and a member told his link was refused. Every member who opens a link in a fresh browser is
       that browser, since the cookie lives only until the browser closes.

       The race is not ours to win by reading later: the header is written when the request is built
       and the cookie is attached when it leaves, so any answer landing in between splits them. What
       IS ours is to see it afterwards. A 403 is `CsrfFilter`'s, which refuses before any route runs
       (the portal answers 404 and never 403 for a right it lacks, ADL A8), so nothing was written and
       sending again is safe. And a jar that now holds another token than the one sent is the proof
       the refusal was this race and not a request nobody can prove: a jar that did not change, or
       holds nothing, is answered `rejected` exactly as before. Once, so a jar that keeps changing
       cannot turn one press into a loop. */
    const now = tokenInTheCookieJar()

    if (answer.status === 403 && now !== null && now !== token) {
      answer = await send(path, said, how, now)
    }
  } catch {
    return { got: 'nothing' }
  }

  return whatItMeans(answer)
}

/** One request, carrying the token it is given and nothing read anew. */
async function send(
  path: string,
  said: object,
  how: 'POST' | 'PUT' | 'DELETE',
  token: string | null,
): Promise<Response> {
  /* Built rather than written out, because a header carrying `null` is a header
     carrying the four letters of the word. Without the token the request is still
     sent: the server is what judges it, and being refused by it out loud is worth
     more than this file deciding on its own that there is no point.

     AND EMPTY FOR A FILE, WHICH IS THE WHOLE OF THE WIDENING. `fetch` writes
     `Content-Type: multipart/form-data; boundary=...` itself for a `FormData` body,
     and only where nothing else has written one - so a `Content-Type` set here is not
     an extra header but a boundary that belongs to no body, and the route reads nought
     parts out of a request that carried a picture. The token goes with it either way:
     `ApiSecurity` protects what changes something, whatever shape it arrived in. */
  const headers: Record<string, string> =
    said instanceof FormData ? {} : { 'Content-Type': 'application/json' }

  if (token !== null) {
    headers[TOKEN_HEADER] = token
  }

  return fetch(path, {
    method: how,
    headers,
    /* Handed over whole rather than serialised. `JSON.stringify` of a `FormData` is
       `"{}"` - measured, not reasoned: every part of it is on the internal slot and
       none on an own property - so a file sent this way arrives as an empty object and
       `MePhotoApi` answers `theFormIsNotComplete` about a picture that was really
       chosen. `askTheServer.test.ts` holds that shape by reading what was sent. */
    body: said instanceof FormData ? said : JSON.stringify(said),
  })
}

/** Which of the five answers a response is. */
async function whatItMeans(answer: Response): Promise<Answer> {
  /* 201 READ EXACTLY AS 204 IS, the identical widening `askTheServer.test.ts` measures
     for 409 beside 400: both numbers say the write happened, and which of the two a
     route answers with is that route's business and not a fact this file keeps twice.

     200 IS BACK BESIDE THEM, WITH `PUT`, AND NOW HAS TWO CALLERS. It was removed on
     24.09.2026 as a branch no screen could reach; it came back the same day in
     `tellTheServer`, for `PUT /api/me`, and that function has now been folded in here.
     A route that CHANGES a record answers with the record rather than with nothing -
     `MeWriteApi.write` ends `ResponseEntity.ok(...)` and so does `LeagueWriteApi.change` -
     and read without this branch a save that WORKED came back `{got:'wrong', status:200}`,
     which is the worst of the wrong answers: the reader types it all again over a save
     that landed.

     THE BODY IS READ HERE AND NOWHERE ELSE, for every one of the three numbers rather
     than for 201 alone. Asked only of the number that happens to carry one today, this
     would be a fourth place holding the fact „which route answers with what", and that
     fact already lives in the routes. `bodyIn` answers `undefined` where there is
     nothing, which is what a 204 always is. */
  if (answer.status === 200 || answer.status === 201 || answer.status === 204) {
    return { got: 'done', body: await bodyIn(answer) }
  }

  if (answer.status === 403) {
    return { got: 'rejected' }
  }

  /* BEFORE THE BARE NUMBER BELOW, which is where this answer went until 22.10.2026 and said „Server
     je odgovorio brojem 401 i ništa nije promenjeno" about a request the portal never saw. */
  if (isTheLock(answer)) {
    return { got: 'locked' }
  }

  /* 409 READ EXACTLY AS 400 IS, and it is one route's one refusal that puts it here.
     Registering at an address somebody already holds is answered 409 with the reason
     named in the body, like every other refusal these routes make. Left out, that body
     fell to the branch below and the reader was told „the server answered 409 and
     nothing changed, try again in a minute" - wrong twice over, since trying again will
     never work and the one thing he can act on was never said.

     That he is told at all is the owner's own decision and not this file's caution
     (`btl-produkt/ADL.md`, 08.09.2026): „Registracija na vec zauzetu adresu kaze da je
     zauzeta." He was shown the price before choosing it - anybody can then test whether
     an address is a member of the league - and took it. */
  /* AND 429 READ THE SAME WAY, since 21.11.2026: the three doors that send a letter to an address
     the caller names refuse past their hourly allowance with 429 and the reason in the body
     (`AttemptsAtTheDoor`, owner 21.11.2026), and the screen says „Previše pokušaja" for it. A 429
     with no reason in it is the proxy's own per-minute limit (`frontend/nginx.conf`), which answers
     with a page of its own, and stays the bare number: the general sentence („Pokušaj ponovo za koji
     minut") is the true one for it, while „za sat vremena" would not be. */
  /* AND 503 READ THE SAME WAY, since 23.12.2026: the proposal of a translation refuses with it and names why (the translator
     did not answer, or its month is spent), and the writer is told to type the English himself. A 503 with no reason is a
     portal that is not there, and stays the bare number. */
  if (answer.status === 400 || answer.status === 409 || answer.status === 429 || answer.status === 503) {
    const refusal = await refusalIn(answer)

    return refusal === null
      ? { got: 'wrong', status: answer.status }
      : { got: 'refused', ...refusal }
  }

  return { got: 'wrong', status: answer.status }
}
