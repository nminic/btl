import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { must } from '../../test/at'
import { sayNo, sayYes } from '../../test/deleteSheet'
import { renderWithI18n } from '../../test/render'
import { refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { timesDropped } from '../../data/client'
import { raceCourseIn } from './courseOfARace'
import { EventRaces } from './EventRaces'
import { newRaceRow, type RaceRow } from './raceRows'

/**
 * THE COURSE OF A RACE IN THE WINDOW OF ITS EVENT (owner, 27.12.2026, PDL „Staze trka sa kartom i visinskim profilom dolaze na
 * stranu događaja"): the file is sent at once and apart from the event, its measures stand beside those entered and change
 * nothing, each of its points is told what it is, and the course is deleted at once.
 *
 * <p>Three races: the first has no course and the third is not saved yet, so an address built off another row than the one
 * that was pressed goes elsewhere.
 */
/* Every wait has half of what its case has, so what does not come is told by the assertion and not by the clock. */
vi.setConfig({ testTimeout: SLOW })
configure({ asyncUtilTimeout: SLOW / 2 })

const point = (id: number, name: string, kind: string, km: number) => ({ id, name, kind, km, lat: 43.2, lon: 31 })

const NOTHING_WARNED: string[] = []

const COURSE = {
  raceId: 812,
  fileName: 'NG_Maraton_2027.gpx',
  fileBytes: 106341,
  addedAt: '2026-12-27T18:05:00+01:00',
  measured: { km: 42.66, ascentM: 1052, descentM: 1051 },
  entered: { km: 42.7, ascentM: 1050, descentM: 1049 },
  warnings: NOTHING_WARNED,
  mapState: 'ready',
  points: [point(31, 'Jozina čuka', 'control', 3.4), point(32, 'Ribnjak Žabokrek', 'aid', 11.2), point(33, 'Kapela', 'other', 20)],
}

const row = (over: Partial<RaceRow>): RaceRow => ({ ...newRaceRow('Nigdina', '16/01/2027', []), distanceKm: '42,7', ...over })

const RACES = [row({ place: 'a', id: '811' }), row({ place: 'b', id: '812' }), row({ place: 'c', id: '' })]

function Table({ locked = false }: { locked?: boolean }) {
  const [rows, setRows] = useState(RACES)
  const [saving, setSaving] = useState(locked)

  return (
    <>
      <EventRaces eventName="Nigdina" eventDate="16/01/2027" rows={rows} onRows={setRows} refused={false} hasRaces locked={saving} />
      <button type="button" onClick={() => setSaving(true)}>
        Sačuvaj događaj
      </button>
      {/* What a save does: the race gets its number while the save is still out, and then the save ends. */}
      <button type="button" onClick={() => setRows(rows.map((one) => (one.id === '' ? { ...one, id: '813' } : one)))}>
        Trka je upisana
      </button>
      <button type="button" onClick={() => setSaving(false)}>
        Čuvanje je gotovo
      </button>
    </>
  )
}

const stops: (() => void)[] = []

afterEach(() => {
  stops.splice(0).forEach((stop) => stop())
})

const none = () => Response.json({ raceId: 811, noCourse: true })

/** The window with its races, where the second has the course handed in and `writing` answers what is sent. */
function open({
  stands = () => Response.json(COURSE),
  writing = () => Response.json(COURSE),
  locked = false,
  locale = 'sr',
}: {
  stands?: () => Response | Promise<Response>
  writing?: (init: RequestInit, path: string) => Response | Promise<Response>
  locked?: boolean
  locale?: 'sr' | 'en'
} = {}): Asked[] {
  const { asked, stop } = serverThat((path, init) => {
    if (!path.endsWith('/course')) {
      return null
    }

    return (init?.method ?? 'GET') !== 'GET' ? writing(must(init, 'a write'), path) : path === '/api/races/812/course' ? stands() : none()
  })

  stops.push(stop)
  renderWithI18n(<Table locked={locked} />, locale)

  return asked
}

const ofRace = (n: number) => within(screen.getByRole('group', { name: `Staza, ${String(n)}. trka` }))

const writes = (asked: Asked[]) => asked.filter((one) => (one.init?.method ?? 'GET') !== 'GET')

const A_FILE = new File(['<gpx/>'], 'nova.gpx', { type: 'application/gpx+xml' })

const said = (n: number) => ofRace(n).queryByRole('status')?.textContent

describe('the course of a race in the window of its event', () => {
  it('says what the file measures beside what was entered, and that a race not saved yet takes none', async () => {
    const asked = open()

    expect(ofRace(2).getByText('Učitava se staza.')).toBeVisible()
    expect(await ofRace(2).findByText('NG_Maraton_2027.gpx')).toBeVisible()
    expect(ofRace(2).getByText('104 KB')).toBeVisible()
    expect(ofRace(2).getAllByRole('listitem').slice(0, 3).map((one) => one.textContent)).toEqual([
      'Dužina se slaže: u fajlu 42,7 km, upisano 42,7 km.',
      'Uspon i spust se slažu: u fajlu oko 1.052 m naviše i 1.051 m naniže, upisano 1.050 m naviše i 1.049 m naniže.',
      'Karta je nacrtana.',
    ])
    expect(ofRace(2).queryByText(/^Upisane mere ostaju/)).toBeNull()

    expect(await ofRace(1).findByText(/^Ova trka još nema stazu/)).toBeVisible()
    expect(ofRace(1).queryByRole('button', { name: 'Obriši stazu' })).toBeNull()

    expect(ofRace(3).getByText('Fajl staze možeš da dodaš kad sačuvaš događaj sa ovom trkom.')).toBeVisible()
    expect(ofRace(3).queryByLabelText('Dodaj fajl staze')).toBeNull()
    expect(asked.map((one) => one.path)).toEqual(['/api/races/811/course', '/api/races/812/course'])
  })

  it('says a difference in words and refuses nothing for it', async () => {
    open({
      stands: () =>
        Response.json({ ...COURSE, warnings: ['theLengthDiffers', 'theAscentDiffers'], entered: { km: 40, ascentM: 700, descentM: 700 }, mapState: 'preparing' }),
    })

    expect(await ofRace(2).findByText('Dužina se razlikuje: u fajlu 42,7 km, upisano 40,0 km.')).toHaveClass('race-course__differs')
    expect(ofRace(2).getByText('Uspon i spust se ne slažu: u fajlu oko 1.052 m naviše i 1.051 m naniže, upisano 700 m naviše i 700 m naniže.')).toHaveClass('race-course__differs')
    expect(ofRace(2).getByText('Upisane mere ostaju kakve jesu. Ako su pogrešne, ispravi ih gore u poljima trke.')).toBeVisible()
    expect(ofRace(2).getByText(/^Karta se crta/)).toBeVisible()
    expect(ofRace(2).getByRole('button', { name: 'Obriši stazu' })).toBeVisible()
  })

  it.each([
    ['theLengthDiffers', ['Dužina se razlikuje', 'Uspon i spust se slažu']],
    ['theAscentDiffers', ['Dužina se slaže', 'Uspon i spust se ne slažu']],
  ])('says it of the measure it is about and of no other (%s)', async (warning, said) => {
    open({ stands: () => Response.json({ ...COURSE, warnings: [warning] }) })
    await ofRace(2).findByText('NG_Maraton_2027.gpx')

    expect(ofRace(2).getAllByRole('listitem').slice(0, 2).map((one) => one.textContent?.split(':')[0])).toEqual(said)
  })

  it('says that a file without its heights has no profile, and does not ask for other measures', async () => {
    open({ stands: () => Response.json({ ...COURSE, warnings: ['theCourseHasNoHeights'], measured: { km: 42.66, ascentM: null, descentM: null } }) })

    expect(await ofRace(2).findByText('Fajl ne zna visine cele staze, pa je na strani događaja samo karta, bez visinskog profila.')).toHaveClass('race-course__differs')
    expect(ofRace(2).queryByText(/^Uspon/)).toBeNull()
    expect(ofRace(2).queryByText(/^Upisane mere ostaju/)).toBeNull()
  })

  it('says only what the file measures where nothing was entered, and that a map is still tried for', async () => {
    open({ stands: () => Response.json({ ...COURSE, entered: { km: null, ascentM: null }, mapState: 'failed' }) })

    expect(await ofRace(2).findByText('Dužina staze u fajlu: 42,7 km.')).toBeVisible()
    expect(ofRace(2).getByText('Uspon i spust u fajlu: oko 1.052 m naviše i 1.051 m naniže.')).toBeVisible()
    expect(ofRace(2).getByText(/^Karta još nije nacrtana/)).toBeVisible()
  })

  it('sends the file as soon as it is chosen, for that race, and lets go of the courses that were read', async () => {
    const user = setupUser()
    let arrived = (_: Response) => {}
    const asked = open({ writing: () => new Promise((answer) => (arrived = answer)) })
    const dropped = timesDropped('courses')

    await user.upload(await ofRace(1).findByLabelText('Dodaj fajl staze'), A_FILE)

    expect(await ofRace(1).findByText('Šalje se.')).toBeVisible()
    /* Held while it is out: a second file waits for the answer to the first. */
    expect(ofRace(1).getByLabelText('Dodaj fajl staze')).toHaveAttribute('aria-disabled', 'true')
    await user.upload(ofRace(1).getByLabelText('Dodaj fajl staze'), A_FILE)
    arrived(Response.json({ ...COURSE, fileName: 'nova.gpx' }))

    await waitFor(() => expect(ofRace(1).getByText('Staza je sačuvana i stoji na strani događaja.')).toHaveFocus())
    expect(ofRace(1).getByText('nova.gpx')).toBeVisible()
    expect(ofRace(1).queryByText('Šalje se.')).toBeNull()

    const [write, ...others] = writes(asked)
    const body = must(write, 'the write').init?.body

    expect(others).toEqual([])
    expect([write?.path, write?.init?.method]).toEqual(['/api/races/811/course', 'POST'])
    expect(body instanceof FormData ? [...body.keys(), body.get('file')] : body).toEqual(['file', A_FILE])
    expect(timesDropped('courses')).toBe(dropped + 1)
  })

  it('sends nothing where the choice of a file was put away', async () => {
    const user = setupUser()
    const asked = open()

    await user.upload(await ofRace(2).findByLabelText('Zameni fajl staze'), [])

    expect(writes(asked)).toEqual([])
  })

  it.each([
    ['theFormIsNotComplete', 'Fajl je prazan ili nije stigao. Izaberi ga ponovo.'],
    ['theCourseIsTooBig', 'Fajl je veći od 5 MB. Izvezi stazu bez dodatnih podataka i pokušaj ponovo.'],
    ['thisIsNotACourse', 'Ovo nije ispravan fajl staze. Izvezi stazu kao fajl za sat i pokušaj ponovo.'],
    ['theCourseHasNoTrack', 'U fajlu nema nijedne staze.'],
    ['theCourseHasMoreThanOneTrack', 'U fajlu ima više staza. Pošalji fajl samo sa stazom ove trke.'],
    ['theCourseHasTooManyPoints', 'Fajl ima previše tačaka: najviše 50.000 na stazi i 200 uz nju.'],
    ['theCourseIsOffTheMap', 'Koordinate u fajlu nisu ispravne ili je staza preduga za jednu kartu.'],
  ])('says why a file was refused (%s), and the course that stood stays', async (reason, words) => {
    const user = setupUser()

    open({ writing: () => refused(reason) })
    await user.upload(await ofRace(2).findByLabelText('Zameni fajl staze'), A_FILE)

    expect(await ofRace(2).findByRole('alert')).toHaveTextContent(words)
    expect(ofRace(2).getByText('NG_Maraton_2027.gpx')).toBeVisible()
    expect(said(2)).toBeUndefined()
  })

  it('says that a file is too big where it never reached the route', async () => {
    const user = setupUser()

    open({ writing: () => new Response(null, { status: 413 }) })
    await user.upload(await ofRace(2).findByLabelText('Zameni fajl staze'), A_FILE)

    expect(await ofRace(2).findByRole('alert')).toHaveTextContent('Fajl je veći od 5 MB.')
  })

  it('deletes the course at once, once it is asked and told what goes with it', async () => {
    const user = setupUser()
    const asked = open({ writing: () => new Response(null, { status: 204 }) })
    const question = 'Obrisati stazu za ovu trku (2. trka)?'

    await user.click(await ofRace(2).findByRole('button', { name: 'Obriši stazu' }))
    expect(screen.getByRole('dialog', { name: question })).toHaveTextContent('Trka i njeni podaci ostaju.')
    await sayNo(user, question)
    expect(writes(asked)).toEqual([])

    const dropped = timesDropped('courses')

    await user.click(ofRace(2).getByRole('button', { name: 'Obriši stazu' }))
    await sayYes(user, question)

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(ofRace(2).getByText('Staza je obrisana sa strane događaja.')).toHaveFocus())
    expect(ofRace(2).getByLabelText('Dodaj fajl staze')).toBeVisible()
    expect(ofRace(2).queryByText('NG_Maraton_2027.gpx')).toBeNull()
    expect(writes(asked).map((one) => [one.path, one.init?.method])).toEqual([['/api/races/812/course', 'DELETE']])
    expect(timesDropped('courses')).toBe(dropped + 1)
  })

  it('keeps the course where the server did not delete it, and says so', async () => {
    const user = setupUser()

    open({ writing: () => new Response(null, { status: 500 }) })
    await user.click(await ofRace(2).findByRole('button', { name: 'Obriši stazu' }))
    await sayYes(user, 'Obrisati stazu za ovu trku (2. trka)?')

    expect(await ofRace(2).findByRole('alert')).toBeVisible()
    expect(ofRace(2).getByText('NG_Maraton_2027.gpx')).toBeVisible()
  })

  it('tells what each point is, and sends every one of them once', async () => {
    const user = setupUser()
    const asked = open({
      writing: () => Response.json({ ...COURSE, points: COURSE.points.map((one) => (one.id === 33 ? { ...one, kind: 'aid' } : one)) }),
    })
    const kinds = async () => (await ofRace(2).findAllByRole('combobox')).map((one) => (one instanceof HTMLSelectElement ? one.value : null))
    const save = () => ofRace(2).getByRole('button', { name: 'Sačuvaj vrste tačaka' })

    expect(await kinds()).toEqual(['control', 'aid', 'other'])
    expect(ofRace(2).getByLabelText('Ribnjak Žabokrek 11,2 km')).toHaveValue('aid')

    /* Nothing has changed, so there is nothing to send. */
    expect(save()).toHaveAttribute('aria-disabled', 'true')
    await user.click(save())
    expect(writes(asked)).toEqual([])

    await user.selectOptions(ofRace(2).getByLabelText('Kapela 20,0 km'), 'Okrepa')
    expect(save()).toHaveAttribute('aria-disabled', 'false')
    await user.click(save())

    await waitFor(() => expect(said(2)).toBe('Vrste tačaka su sačuvane.'))
    expect(await kinds()).toEqual(['control', 'aid', 'aid'])
    expect(save()).toHaveAttribute('aria-disabled', 'true')

    const write = must(writes(asked)[0], 'the write')

    expect([write.path, write.init?.method, JSON.parse(String(write.init?.body))]).toEqual([
      '/api/races/812/course',
      'PUT',
      { points: [{ id: 31, kind: 'control' }, { id: 32, kind: 'aid' }, { id: 33, kind: 'aid' }] },
    ])
  })

  it.each(['thePointsAreNotOfThisCourse', 'theKindIsNotKnown'])('keeps what was chosen where the points were refused (%s)', async (reason) => {
    const user = setupUser()

    open({ writing: () => refused(reason) })
    await user.selectOptions(await ofRace(2).findByLabelText('Jozina čuka 3,4 km'), 'Drugo')
    await user.click(ofRace(2).getByRole('button', { name: 'Sačuvaj vrste tačaka' }))

    expect(await ofRace(2).findByRole('alert')).toHaveTextContent('Tačke su se u međuvremenu promenile.')
    expect(ofRace(2).getByLabelText('Jozina čuka 3,4 km')).toHaveValue('other')
  })

  it('is held with the rest of the table while the event is being saved', async () => {
    const user = setupUser()
    const asked = open({ locked: true })
    const file = await ofRace(2).findByLabelText('Zameni fajl staze')

    expect(file).toHaveAttribute('aria-disabled', 'true')
    await user.upload(file, A_FILE)
    /* A file dropped on the field comes with no press. */
    fireEvent.change(file, { target: { files: [A_FILE] } })
    await user.selectOptions(ofRace(2).getByLabelText('Jozina čuka 3,4 km'), 'Drugo')

    expect(ofRace(2).getByLabelText('Jozina čuka 3,4 km')).toHaveValue('control')
    await user.click(ofRace(2).getByRole('button', { name: 'Obriši stazu' }))
    expect(ofRace(2).getByRole('button', { name: 'Obriši stazu' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(writes(asked)).toEqual([])
  })

  it('draws nothing new under a race that was made in this window, during the save and after it', async () => {
    const user = setupUser()
    const asked = open()

    await user.click(screen.getByRole('button', { name: 'Sačuvaj događaj' }))
    await user.click(screen.getByRole('button', { name: 'Trka je upisana' }))
    expect(ofRace(3).getByText(/^Fajl staze možeš da dodaš/)).toBeVisible()
    expect(ofRace(3).queryByLabelText('Dodaj fajl staze')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Čuvanje je gotovo' }))
    expect(ofRace(3).getByText(/^Fajl staze možeš da dodaš/)).toBeVisible()
    expect(asked.map((one) => one.path)).not.toContain('/api/races/813/course')
  })

  it('keeps the question open until the answer to the deletion is in, and answers nothing on it meanwhile', async () => {
    const user = setupUser()
    const question = 'Obrisati stazu za ovu trku (2. trka)?'
    let answer: ((one: Response) => void) | undefined
    const asked = open({ writing: () => new Promise((done) => { answer = done }) })

    await user.click(await ofRace(2).findByRole('button', { name: 'Obriši stazu' }))
    await sayYes(user, question)
    await waitFor(() => expect(writes(asked)).toHaveLength(1))
    expect(within(screen.getByRole('dialog', { name: question })).getByRole('status')).toBeVisible()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: question })).toBeVisible()

    must(answer, 'the deletion is out')(new Response(null, { status: 204 }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await ofRace(2).findByLabelText('Dodaj fajl staze')).toBeVisible()
  })

  it('sends no kinds chosen before the event began to be saved until it is', async () => {
    const user = setupUser()
    const asked = open()

    await user.selectOptions(await ofRace(2).findByLabelText('Jozina čuka 3,4 km'), 'Drugo')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj događaj' }))
    await user.click(ofRace(2).getByRole('button', { name: 'Sačuvaj vrste tačaka' }))

    expect(writes(asked)).toEqual([])
    expect(ofRace(2).getByLabelText('Jozina čuka 3,4 km')).toHaveValue('other')
  })

  it.each<[string, () => Response | Promise<Response>]>([
    ['the server failed', () => new Response(null, { status: 500 })],
    ['the race is gone', () => new Response(null, { status: 404 })],
    ['nothing answered', () => Promise.reject(new Error('gone'))],
    ['the answer is not a course', () => Response.json({ fileName: 'a.gpx' })],
  ])('says that it could not be read where %s, never that there is none, and asks again', async (_, first) => {
    const user = setupUser()
    const answers = [first, () => Response.json(COURSE)]

    open({ stands: () => must(answers.shift(), 'an answer')() })

    expect(await ofRace(2).findByText(/^Ne možemo da pročitamo/)).toBeVisible()
    expect(ofRace(2).queryByLabelText(/fajl staze/)).toBeNull()

    await user.click(ofRace(2).getByRole('button', { name: 'Pokušaj ponovo' }))

    expect(await ofRace(2).findByText('NG_Maraton_2027.gpx')).toBeVisible()
  })

  it('lets a race that was taken away while its course was read go without a word', async () => {
    const user = setupUser()
    let arrived = (_: Response) => {}

    open({ stands: () => new Promise((answer) => (arrived = answer)) })
    await ofRace(1).findByText(/^Ova trka još nema stazu/)
    await user.click(screen.getByRole('button', { name: 'Obriši 2. trku' }))
    arrived(Response.json(COURSE))

    expect(await ofRace(2).findByText(/^Fajl staze možeš da dodaš/)).toBeVisible()
    expect(screen.queryByText('NG_Maraton_2027.gpx')).toBeNull()
  })

  it('reads the course again where a write answered something else', async () => {
    const user = setupUser()

    open({ writing: () => new Response(null, { status: 204 }) })
    await user.upload(await ofRace(2).findByLabelText('Zameni fajl staze'), A_FILE)

    expect(await ofRace(2).findByText('NG_Maraton_2027.gpx')).toBeVisible()
    expect(said(2)).toBe('Staza je sačuvana i stoji na strani događaja.')
  })

  it('is said in English', async () => {
    open({ locale: 'en' })

    expect(await screen.findByText('The distance agrees: 42.7 km in the file, 42.7 km entered.')).toBeVisible()
    expect(screen.getByRole('group', { name: 'Course, Race 2' })).toBeVisible()
  })
})

describe('what the route answers, read off the wire', () => {
  it.each([null, 'text', {}, { ...COURSE, fileBytes: '7' }, { ...COURSE, mapState: 'none' }])('is not a course: %j', (body) => {
    expect(raceCourseIn(body)).toBeNull()
  })

  it('leaves out what it does not know', () => {
    expect(
      raceCourseIn({ ...COURSE, warnings: ['another', 'theAscentDiffers'], points: [...COURSE.points.slice(0, 1), { id: 9 }, { km: 9 }, point(8, 'x', 'bench', 1), { id: 7, km: 2, kind: 'aid' }] }),
    ).toMatchObject({ warnings: ['theAscentDiffers'], points: [{ id: 31, name: 'Jozina čuka' }, { id: 8, kind: 'other' }, { id: 7, name: '', kind: 'aid' }] })
    expect(raceCourseIn({ ...COURSE, points: undefined })?.points).toEqual([])
  })
})
