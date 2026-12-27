/**
 * THE ANSWER OF `GET /api/visits` FOR ANY PERIOD, made up and always the same: a portal of a few dozen visits a day, with
 * posts of every kind the screen draws (named, unnamed, two of one day, one with a very long name), every page and every
 * source. `times` makes it a busier one, whose numbers are longer.
 */
type Said = { from: string; to: string; since: string; times?: number }

const DAY = 24 * 60 * 60 * 1000
const written = (at: number) => new Date(at).toISOString().slice(0, 10)
const sum = (numbers: number[]) => numbers.reduce((one, other) => one + other, 0)

const POSTS: readonly { post: string; name: string | null; visits: number; registrations: number }[] = [
  { post: '270315', name: null, visits: 31, registrations: 0 },
  { post: '270314', name: 'Prijave za Beogradski maraton i sve što treba da znaš pre starta, iz prve ruke', visits: 74, registrations: 3 },
  { post: '270309b', name: null, visits: 12, registrations: 0 },
  { post: '270309', name: 'Novi članovi u martu', visits: 41, registrations: 1 },
  { post: '270305', name: 'Zašto se boduje svaka trka', visits: 58, registrations: 2 },
  { post: '270301', name: 'Kalendar trka za mart', visits: 66, registrations: 1 },
  { post: '270225', name: null, visits: 9, registrations: 0 },
  { post: '270221', name: 'Liga ultramaratonaca', visits: 37, registrations: 0 },
  { post: '270218', name: 'Sezona je počela', visits: 80, registrations: 4 },
]

const PAGES = [
  'home', 'calendar', 'event', 'table', 'competitors', 'competitor', 'topBoards', 'teams', 'leagues', 'rulebook', 'register', 'signIn',
]

export function visitsOf({ from, to, since, times = 1 }: Said) {
  const first = Math.max(Date.parse(from), Date.parse(since))
  const days = Array.from({ length: (Date.parse(to) - first) / DAY + 1 }, (_, at) => {
    const day = written(first + at * DAY)
    const posted = POSTS.filter((one) => dayOf(one.post) === day)
    const facebook = (6 + (at % 5) + sum(posted.map((one) => one.visits))) * times
    const visits = facebook + (38 + ((at * 7) % 19)) * times
    const signed = Math.round(visits * 0.29)

    return {
      day,
      visits,
      facebook,
      signedIn: { visits: signed, opened: signed * 4 },
      signedOut: { visits: visits - signed, opened: (visits - signed) * 2 },
    }
  })
  const visits = sum(days.map((one) => one.visits))
  const signedIn = sum(days.map((one) => one.signedIn.visits))
  const facebook = sum(days.map((one) => one.facebook))
  const of = (share: number, whole = visits) => Math.round(whole * share)
  const totals = {
    visits,
    opened: signedIn * 4 + (visits - signedIn) * 2,
    onPhone: of(0.74),
    onePage: of(0.41),
    registrations: 23 * times,
    registrationsFromAKnownVisit: 21 * times,
  }

  return {
    counting: true,
    since,
    from,
    to,
    today: 31 * times,
    totals,
    compared: { days: days.length, visits, before: of(0.85) },
    signedIn: { visits: signedIn, opened: signedIn * 4, onePage: of(0.26, signedIn) },
    signedOut: { visits: visits - signedIn, opened: (visits - signedIn) * 2, onePage: of(0.47, visits - signedIn) },
    days,
    posts: POSTS.map((one) => ({ ...one, day: dayOf(one.post), visits: one.visits * times })),
    pages: PAGES.map((page, at) => ({ page, opened: of(0.8 / (at + 1)), started: of(0.4 / (at + 1)), left: of(0.3 / (at + 1)) })),
    sources: [
      { source: 'facebook', visits: facebook, onePage: of(0.55, facebook), registrations: 11 * times },
      { source: 'direct', visits: visits - facebook - of(0.25), onePage: of(0.14), registrations: 6 * times },
      { source: 'search', visits: of(0.18), onePage: of(0.06), registrations: 4 * times },
      { source: 'site', visits: of(0.07), onePage: of(0.02), registrations: 0 },
    ],
    registrationsFromElsewhere: 2 * times,
    registration: { visits: visits - signedIn, openedTheForm: of(0.09), sent: 23 * times },
    daysOfTheWeek: Array.from({ length: 7 }, (_, at) => days.filter((one) => one.day > since && one.day < to && (new Date(one.day).getUTCDay() + 6) % 7 === at).length),
    hours: Array.from({ length: 7 * 24 }, (_, at) => ({
      weekday: Math.floor(at / 24) + 1,
      hour: at % 24,
      visits: (at % 24 < 6 ? 0 : 2 + ((at * 5) % 17)) * times,
    })),
  }
}

/** „270314” is 14 March 2027, with or without the letter of another post of the day. */
function dayOf(post: string): string {
  return `20${post.slice(0, 2)}-${post.slice(2, 4)}-${post.slice(4, 6)}`
}
