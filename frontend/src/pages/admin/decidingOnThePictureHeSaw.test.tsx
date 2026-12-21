import { configure, fireEvent, getConfig, screen, waitFor, within } from '@testing-library/react'
import sr from '../../i18n/sr.json'
import { must } from '../../test/at'
import { renderAt } from '../../test/render'
import { THE_COMMENTS_WAITING, openTheWaitingComments } from '../../test/theScreenOfEvents'
import { did, refused, serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { thePictureArrives } from '../../test/waitingPicture'
import { decisionPath } from './verificationWrites'
import { QUEUE } from './queues'

/**
 * A DECISION ABOUT A PICTURE IS ABOUT THE PICTURE THE CARD DREW, AND THE CARD DRAWS WHAT IT NAMES.
 *
 * <p>PDL, the owner's answers of 10.10.2026. About approving: „Odobrava se samo slika koju je
 * moderator video (odluka nosi otisak; promenjena slika se odbija rečenicom)." About refusing,
 * which he chose between the outcomes offered: „I odbijanje slike traži viđenu sliku. Obe odluke
 * o profilnoj slici, odobravanje i odbijanje, važe samo za sliku koju je moderator video; ako je
 * slika u međuvremenu promenjena, odluka se odbija istom rečenicom „Slika je promenjena, pogledaj
 * je ponovo." i red ostaje."
 *
 * <p><b>Four things have to hold on this side of the wire, and each has a case that fails when it
 * does not.</b>
 *
 * <ul>
 * <li><b>What a decision names is the picture the card drew</b> (`photoId`) <b>and the circle that
 * came with it</b> (`crop`), for all three doors that decide: the card's own Odobri, the box that
 * hands a card back, and the sweep. And it names THAT card's own: two cards side by side, with two
 * circles that are neither each other nor the whole picture, so a screen that sent the first card's
 * key or circle for the second, or the `WHOLE` that stands in for a circle nobody served, is a
 * different request.
 * <li><b>A card that drew no picture names neither</b>, because the route answers 400 to a key or
 * a circle beside a biography.
 * <li><b>The refusal is said on the card and the list is read again</b>, so that the card holds
 * what the row holds now (`readTheQueueAgain`; the review of T5) - and that is the circle as well
 * as the key, including when only the circle moved and the key did not (the member sent the same
 * picture with the circle dragged), which is the case no address can show.
 * <li><b>And the card DRAWS what it holds</b>: the address of the picture moves with the number,
 * because the row's address does not. This is the case that matters most and the one nothing
 * else could see: with the old address a card read again with a new `photoId` keeps its element
 * and its pixels, and the next press names a picture the moderator never saw.
 * </ul>
 *
 * <p>Every case serves the list itself (`serverThat`) and never the disc's, because the disc's
 * `verification.json` carries no `photoId` on any row (`moderatorSeesThePicture.test.tsx` says so)
 * and a card that draws no picture is exactly what these cases are not about.
 *
 * <p><b>Every case that presses says first that the picture arrived</b> (`thePictureArrives`),
 * because since PDL, 11.10.2026 („Dok se slika učitava, oba dugmeta su neaktivna; kad se učita, oba
 * rade.") neither button answers before it has, and jsdom fetches no picture. What a card does while it
 * waits, and what it does for a picture that never comes, is `buttonsWaitForThePicture.test.tsx`'s.
 */

/* EVERY WAIT OF THIS FILE IS GIVEN HALF OF THE TIME A CASE HAS, which is what `saveWhileSaving.test.tsx`
   did for the same reason: the global is `SLOW` for a wait (`test/setup.ts`) and a case without a clock
   of its own has five seconds, so a wait that never succeeded was ended by the clock of its case
   (`Test timed out in 5000ms`), and a series of mutations that does not tell that from an assertion
   counts it as caught. Measured on 10.10.2026 on this file: four mutations of the first series ended
   that way, and none of them says what it was caught by. Every case here is given `SLOW`, every wait
   half of it, and the last case holds that the half is still half. */
configure({ asyncUtilTimeout: SLOW / 2 })

/** The owner's sentence, said whole and with its full stop, and written here rather than read
 *  off the route so that a reworded route fails the case instead of agreeing with itself. */
const THE_PICTURE_WAS_CHANGED = 'Slika je promenjena, pogledaj je ponovo.'

const SOMEBODY_ANSWERED_IT_ALREADY = 'O stavci je već odlučeno.'

const RATING = { organisation: 0, value: 0, ambience: 0 }

/** The circles of the two pictures below. Neither is the other, neither is the whole picture
 *  (`WHOLE`), and none of the three numbers of one repeats in the other, so a request that carries
 *  the wrong card's circle, or the placeholder, or a coordinate taken from elsewhere, is another
 *  request. */
const NEDA_CROP = { x: 0.3, y: 0.7, size: 0.45 }

const MIRA_CROP = { x: 0.125, y: 0.2, size: 0.8 }

/** What Neda's circle becomes when she drags it: a different position over the SAME picture. */
const NEDA_DRAGGED = { x: 0.35, y: 0.6, size: 0.5 }

/** A row the schema really produces for an uploaded photograph, as `moderatorSeesThePicture`
 *  builds one, with the key of the picture it holds and the circle over it, the things the cases
 *  below vary. */
function aPictureOf(
  id: number,
  who: string,
  memberNumber: string,
  photoId: number,
  crop: { x: number; y: number; size: number },
) {
  return {
    queue: 'profiles' as const,
    id,
    date: '2026-09-20',
    memberNumber,
    who,
    subject: who,
    subjectId: '',
    body: '',
    kind: 'photo' as const,
    city: '',
    country: '',
    photoId,
    crop,
    rating: RATING,
  }
}

/** The other sort of row on the same tab, which holds no picture at all and so no circle: the
 *  server answers null for it, and the screen reads that as `WHOLE`. */
const aBiography = {
  ...aPictureOf(22, 'Petar Petrović', '000012', 0, NEDA_CROP),
  body: 'Trčim od malena, najviše volim brdske staze.',
  kind: 'bio' as const,
  photoId: null,
  crop: null,
}

const neda = (photoId = 9, crop = NEDA_CROP) => aPictureOf(21, 'Neda Nedić', '000011', photoId, crop)

const mira = (photoId = 12, crop = MIRA_CROP) => aPictureOf(23, 'Mira Mirić', '000013', photoId, crop)

const asTheList = (rows: unknown[]): Response =>
  new Response(JSON.stringify(rows), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })

const cardOf = (name: string) =>
  within(must(screen.getByRole('heading', { name }).closest('li'), `the card of ${name}`))

const openQueue = () => renderAt(`/sr/${QUEUE.profiles.path}`, 'superadmin')

const pictureOf = (name: string) =>
  cardOf(name).getByRole('img', { name: /Slika koju je poslao/ }).getAttribute('src')

describe('what a decision about a picture names', () => {
  it('is the picture the card drew, on the card whose Odobri was pressed and on no other', async () => {
    /* TWO PICTURES SIDE BY SIDE, and the second one pressed: a screen that named the first
       card's key, the last card's, or the number of a card instead of its picture is a different
       request from the one asserted. Nine and twelve are neither the card numbers (21, 23) nor
       each other. */
    const { asked, stop } = serverThat((path) =>
      path === '/api/verification'
        ? asTheList([neda(), mira()])
        : path === decisionPath('23')
          ? did()
          : null,
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureArrives(cardOf('Mira Mirić'))

      await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' }))

      const sent = asked.filter((one) => one.path.startsWith('/api/verification/') && one.path.endsWith('/decision'))

      expect(sent.map((one) => one.path)).toEqual([decisionPath('23')])
      expect(JSON.parse(String(sent[0]?.init?.body))).toEqual({
        approved: true,
        reason: '',
        seenPhotoId: 12,
        seenCrop: MIRA_CROP,
      })
    } finally {
      stop()
    }
  }, SLOW)

  it('is the picture the card drew when the box hands the card back, with the reason beside it', async () => {
    const { asked, stop } = serverThat((path) =>
      path === '/api/verification'
        ? asTheList([neda(), mira()])
        : path === decisionPath('23')
          ? did()
          : null,
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureArrives(cardOf('Mira Mirić'))

      await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odbij' }))
      await user.type(screen.getByLabelText('Razlog odbijanja'), 'Lice se ne vidi.')
      await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))

      const sent = asked.find((one) => one.path === decisionPath('23'))

      expect(sent, 'a request to the decision route').toBeDefined()
      expect(JSON.parse(String(sent?.init?.body))).toEqual({
        approved: false,
        reason: 'Lice se ne vidi.',
        seenPhotoId: 12,
        seenCrop: MIRA_CROP,
      })
    } finally {
      stop()
    }
  }, SLOW)

  it("is each card's own picture in a sweep, and nothing for the biography between them", async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { asked, stop } = serverThat((path) =>
      path === '/api/verification'
        ? asTheList([neda(), aBiography, mira()])
        : [decisionPath('21'), decisionPath('22'), decisionPath('23')].includes(path)
          ? did()
          : null,
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })
      /* BOTH PICTURES HAVE ARRIVED, and that is what lets the sweep reach them: it leaves a card
         whose picture has not (`buttonsWaitForThePicture.test.tsx`). */
      thePictureArrives(cardOf('Neda Nedić'))
      thePictureArrives(cardOf('Mira Mirić'))

      await user.click(screen.getByRole('button', { name: 'Odobri sve' }))

      await waitFor(() => {
        expect(screen.getByText(/^Rešen/)).toBeVisible()
      })

      const bodyOf =(path: string): unknown =>
        JSON.parse(String(asked.find((one) => one.path === path)?.init?.body))

      expect(bodyOf(decisionPath('21'))).toEqual({
        approved: true,
        reason: '',
        seenPhotoId: 9,
        seenCrop: NEDA_CROP,
      })
      expect(bodyOf(decisionPath('23'))).toEqual({
        approved: true,
        reason: '',
        seenPhotoId: 12,
        seenCrop: MIRA_CROP,
      })
      /* NO PICTURE NAMED beside the biography, neither a key nor the `WHOLE` that stands in for its
         circle: the route answers 400 to either where the row holds no picture, so a sweep that
         named them for every card would settle two of the three. It names its WORDS instead
         (`decidingOnTheTextHeRead.test.tsx` holds that side), which the route asks of a text. */
      expect(bodyOf(decisionPath('22'))).toEqual({
        approved: true,
        reason: '',
        seenText: 'Trčim od malena, najviše volim brdske staze.',
      })
    } finally {
      confirm.mockRestore()
      stop()
    }
  }, SLOW)

  it('is no picture at all for a card that drew none, whichever answer, and the words it drew instead', async () => {
    const { asked, stop } = serverThat((path) =>
      path === '/api/verification'
        ? asTheList([aBiography])
        : path === decisionPath('22')
          ? did()
          : null,
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })

      await user.click(cardOf('Petar Petrović').getByRole('button', { name: 'Odbij' }))
      await user.type(screen.getByLabelText('Razlog odbijanja'), 'Prekratko.')
      await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))

      const sent = asked.find((one) => one.path === decisionPath('22'))

      expect(JSON.parse(String(sent?.init?.body))).toEqual({
        approved: false,
        reason: 'Prekratko.',
        seenText: 'Trčim od malena, najviše volim brdske staze.',
      })
    } finally {
      stop()
    }
  }, SLOW)
})

describe('when the route says the picture is not the one the card drew', () => {
  /**
   * A SERVER THAT CHANGES ITS MIND BETWEEN TWO READS OF THE LIST, which is the whole of what
   * „the member sent another picture while the moderator looked" is on the wire: the first list
   * holds the card with one key, the first decision about it is refused with the owner's
   * sentence, and the list read after that holds the same row with another key.
   *
   * @param lists the lists, in the order they are read; the last one is served to every read after
   * @param decision what the route answers to each decision about the card, in order; the last is
   *                 served to every decision after
   */
  function aServerThatSaysItChanged(lists: unknown[][], decision: Array<() => Response>) {
    let read = 0
    let pressed = 0

    const server = serverThat((path) => {
      if (path === '/api/verification') {
        const list = lists[Math.min(read, lists.length - 1)] ?? []

        read += 1

        return asTheList(list)
      }

      if (path === decisionPath('21')) {
        const answer = decision[Math.min(pressed, decision.length - 1)] ?? did

        pressed += 1

        return answer()
      }

      return null
    })

    return { ...server, reads: () => read }
  }

  const changed = () => refused(THE_PICTURE_WAS_CHANGED, 409)

  it('says so on the card, reads the list again, draws the new picture and names it on the next press', async () => {
    /* ONE CASE FOR THE FOUR THINGS because they are one story and each is only true in the
       order they happen: the sentence stays through the second read, the second read is what
       moves the address, and the address is what the next press has to agree with. */
    const { asked, reads, stop } = aServerThatSaysItChanged(
      [[neda(9)], [neda(10, NEDA_DRAGGED)]],
      [changed, did],
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })

      expect(pictureOf('Neda Nedić')).toBe('/api/verification/21/photo?photo=9')

      const theOldPixels = cardOf('Neda Nedić').getByRole('img', { name: /Slika koju je poslao/ })

      thePictureArrives(cardOf('Neda Nedić'))
      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))

      /* THE SENTENCE, ON THE CARD IT IS ABOUT, in the owner's words. */
      expect(await cardOf('Neda Nedić').findByRole('alert')).toHaveTextContent(
        THE_PICTURE_WAS_CHANGED,
      )

      /* THE LIST WAS READ AGAIN, and the card draws the picture the row holds now. The address
         is asserted and not only the count of reads: the row's own address is the same character
         for character, so a card that was read again and kept its `src` would have drawn the old
         pixels beside a decision that names the new picture. */
      await waitFor(() => {
        expect(pictureOf('Neda Nedić')).toBe('/api/verification/21/photo?photo=10')
      })
      expect(reads()).toBe(2)

      /* AND IT DRAWS IT IN AN ELEMENT OF ITS OWN: an `<img>` whose `src` moves keeps drawing the
         old bitmap until the new one is decoded, and a press in that moment would name the new
         picture over the old one on the screen. The element that drew the old pixels is gone. */
      expect(
        cardOf('Neda Nedić').getByRole('img', { name: /Slika koju je poslao/ }),
        'the same element is drawing the new picture, so the old pixels stay until it is decoded',
      ).not.toBe(theOldPixels)
      expect(theOldPixels.isConnected).toBe(false)

      /* AND THE SENTENCE IS STILL THERE after the read: it is about a card that is still standing,
         and it tells the moderator why the picture under him is another one. */
      expect(cardOf('Neda Nedić').getByRole('alert')).toHaveTextContent(THE_PICTURE_WAS_CHANGED)

      /* AND THE NEW PICTURE IS ONE NOBODY HAS LOOKED AT, so the card waits for it as it waited for the
         first (PDL, 11.10.2026): the button that was live a moment ago is told off until the new element
         reports for itself, and the press that would have named the new key over pixels not yet drawn
         does nothing. */
      expect(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' })).toHaveAttribute(
        'aria-disabled',
        'true',
      )
      thePictureArrives(cardOf('Neda Nedić'))
      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))

      const bodies = asked
        .filter((one) => one.path === decisionPath('21'))
        .map((one) => JSON.parse(String(one.init?.body)))

      expect(bodies).toEqual([
        { approved: true, reason: '', seenPhotoId: 9, seenCrop: NEDA_CROP },
        { approved: true, reason: '', seenPhotoId: 10, seenCrop: NEDA_DRAGGED },
      ])

      await waitFor(() => {
        expect(screen.queryByRole('heading', { name: 'Neda Nedić' })).toBeNull()
      })
    } finally {
      stop()
    }
  }, SLOW)

  it('does the same when it is the box that hands the card back, and the reason he typed goes with the box', async () => {
    const { asked, reads, stop } = aServerThatSaysItChanged(
      [[neda(9)], [neda(10, NEDA_DRAGGED)]],
      [changed, did],
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureArrives(cardOf('Neda Nedić'))

      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odbij' }))
      await user.type(screen.getByLabelText('Razlog odbijanja'), 'Slika je mutna.')
      await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))

      expect(await cardOf('Neda Nedić').findByRole('alert')).toHaveTextContent(
        THE_PICTURE_WAS_CHANGED,
      )
      /* The box closed over the reason, as it closes over every answer (owner, 02.10.2026): a
         reason typed about one picture is not carried over to the next. */
      expect(screen.queryByLabelText('Razlog odbijanja')).toBeNull()

      await waitFor(() => {
        expect(pictureOf('Neda Nedić')).toBe('/api/verification/21/photo?photo=10')
      })
      expect(reads()).toBe(2)

      /* The new picture is waited for before the card's Odbij answers, as the first was. */
      thePictureArrives(cardOf('Neda Nedić'))
      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odbij' }))
      await user.type(screen.getByLabelText('Razlog odbijanja'), 'Slika je i dalje mutna.')
      await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))

      const bodies = asked
        .filter((one) => one.path === decisionPath('21'))
        .map((one) => JSON.parse(String(one.init?.body)))

      expect(bodies).toEqual([
        { approved: false, reason: 'Slika je mutna.', seenPhotoId: 9, seenCrop: NEDA_CROP },
        {
          approved: false,
          reason: 'Slika je i dalje mutna.',
          seenPhotoId: 10,
          seenCrop: NEDA_DRAGGED,
        },
      ])
    } finally {
      stop()
    }
  }, SLOW)

  it('names the circle as it is read again when only the circle moved and the key stayed', async () => {
    /* THE CASE NO ADDRESS CAN SHOW. The member sends the same picture with the circle dragged:
       `MePhotoApi.send` keeps the key and changes the circle on the row, so the card's `src` is the
       same character for character before and after, and the only thing that tells the screen it
       holds a stale card is the circle in the list read again. The decision about the old circle is
       refused with the owner's sentence; the next press has to name the NEW circle, which it can
       only do if the list was really read again and not served from what the data layer kept. */
    const { asked, reads, stop } = aServerThatSaysItChanged(
      [[neda(9, NEDA_CROP)], [neda(9, NEDA_DRAGGED)]],
      [changed, did],
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureArrives(cardOf('Neda Nedić'))

      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))

      expect(await cardOf('Neda Nedić').findByRole('alert')).toHaveTextContent(
        THE_PICTURE_WAS_CHANGED,
      )

      await waitFor(() => {
        expect(reads()).toBe(2)
      })

      /* The key did not move, so nothing about the picture's address did either. */
      expect(pictureOf('Neda Nedić')).toBe('/api/verification/21/photo?photo=9')

      /* AND NO SECOND REPORT IS AWAITED. The element is the same one and draws the same pixels, so
         nothing would ever tell the page again that it arrived: a card that went back to waiting for
         a picture because its circle moved would wait for ever. That is the price the owner accepted
         for a moved circle, that the card read again looks the same to the moderator (PDL, 11.10.2026,
         under „Pomeren krug odbija odluku i dok se isečak ne crta"). */
      expect(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' })).toHaveAttribute(
        'aria-disabled',
        'false',
      )

      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))

      const bodies = asked
        .filter((one) => one.path === decisionPath('21'))
        .map((one) => JSON.parse(String(one.init?.body)))

      expect(bodies).toEqual([
        { approved: true, reason: '', seenPhotoId: 9, seenCrop: NEDA_CROP },
        { approved: true, reason: '', seenPhotoId: 9, seenCrop: NEDA_DRAGGED },
      ])
    } finally {
      stop()
    }
  }, SLOW)

  it('reads the list again once for a whole sweep, however many pictures were refused', async () => {
    /* THREE PICTURES, TWO REFUSED: a read per refusal would be a third read, and the sentence
       says once for the whole walk. */
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    let reads = 0
    const { stop } = serverThat((path) => {
      if (path === '/api/verification') {
        reads += 1

        return asTheList(
          reads === 1
            ? [neda(9), mira(12), aPictureOf(25, 'Zora Zorić', '000014', 14, NEDA_CROP)]
            : [neda(10), mira(13), aPictureOf(25, 'Zora Zorić', '000014', 14, NEDA_CROP)],
        )
      }

      return path === decisionPath('25')
        ? did()
        : path === decisionPath('21') || path === decisionPath('23')
          ? changed()
          : null
    })

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureArrives(cardOf('Neda Nedić'))
      thePictureArrives(cardOf('Mira Mirić'))
      thePictureArrives(cardOf('Zora Zorić'))

      await user.click(screen.getByRole('button', { name: 'Odobri sve' }))

      await waitFor(() => {
        expect(pictureOf('Neda Nedić')).toBe('/api/verification/21/photo?photo=10')
      })
      expect(pictureOf('Mira Mirić')).toBe('/api/verification/23/photo?photo=13')
      expect(reads).toBe(2)
    } finally {
      confirm.mockRestore()
      stop()
    }
  }, SLOW)

  it('says it over the list and not on a card when the card went with the list it was read in', async () => {
    /* ANOTHER MODERATOR GOT THERE FIRST: the route says the row was decided, the list read after
       it no longer holds the card, and the sentence that was about it has nowhere to stand. It is
       said over the list where the card was, the shape `ReviewQueue.tsx` gives the same case. */
    const { stop } = aServerThatSaysItChanged(
      [[neda(9)], []],
      [() => refused(SOMEBODY_ANSWERED_IT_ALREADY, 409)],
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureArrives(cardOf('Neda Nedić'))

      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))

      await waitFor(() => {
        expect(screen.queryByRole('heading', { name: 'Neda Nedić' })).toBeNull()
      })

      expect(screen.getByRole('alert')).toHaveTextContent(SOMEBODY_ANSWERED_IT_ALREADY)
    } finally {
      stop()
    }
  }, SLOW)

  it('does not say it over another queue the moderator goes to afterwards', async () => {
    /* WHAT THE FALLBACK ABOVE RELIES ON, and holds rather than writes: the screen is mounted afresh
       for each queue, so a sentence about a card the list no longer holds is gone with the screen it
       was said on and is never, to the next queue, a sentence about a card that is not in ITS list
       either. Measured on 10.10.2026 by taking the guard `said` once had for this (its queue)
       away: nothing went red, and the guard was removed as the code nothing could fail. If this
       case ever goes red, the screen has started to outlive a change of queue, and the fallback
       has to remember which queue it spoke in. */
    const { stop } = aServerThatSaysItChanged(
      [[neda(9)], []],
      [() => refused(SOMEBODY_ANSWERED_IT_ALREADY, 409)],
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureArrives(cardOf('Neda Nedić'))

      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(SOMEBODY_ANSWERED_IT_ALREADY)
      })

      /* The payments, since the comments are no queue of the strip after phase 4 of „Događaji”. */
      await user.click(screen.getByRole('link', { name: /Uplate i aktivacija/ }))

      /* The other queue's own heading, so the assertion below is made on the other queue and not
         on the one just left. */
      await screen.findByRole('heading', { level: 1, name: 'Uplate i aktivacija članova' })
      expect(screen.queryByRole('alert')).toBeNull()
    } finally {
      stop()
    }
  }, SLOW)

  it('leaves the list as it was when the refusal is about a card that drew neither a picture nor a biography', async () => {
    /* THE EXTENT OF WHAT WAS ASKED: a refusal about a card of the comments says what it says over a
       card that stays where it was, and nothing is read again. (A biography is read again since
       18.10.2026, when a decision began to name the words it read: `decidingOnTheTextHeRead.test.tsx`.)
       Asserted by waiting for the sentence and then for the macrotask a read would have taken, since
       „no second read" cannot be waited for. */
    let reads = 0
    /* On an event the screen „Događaji” draws, whose window holds the comments since its phase 4 (the plan of 20.12.2026). */
    const aComment = {
      ...aBiography,
      queue: 'comments' as const,
      kind: '' as const,
      subject: 'Srebrno jezero polumaraton',
      subjectId: '1114',
    }
    const { stop } = serverThat((path) => {
      if (path === '/api/verification') {
        reads += 1

        return asTheList([aComment])
      }

      return path === decisionPath('22') ? refused(SOMEBODY_ANSWERED_IT_ALREADY, 409) : null
    })

    try {
      const user = setupUser()

      renderAt(THE_COMMENTS_WAITING, 'superadmin')

      const window = within(await openTheWaitingComments(user))
      const before = reads

      expect(before, 'the list was never read').toBeGreaterThan(0)

      await user.click(window.getByRole('button', { name: 'Odobri' }))

      expect(await window.findByRole('alert')).toHaveTextContent(SOMEBODY_ANSWERED_IT_ALREADY)
      await new Promise((resolve) => setTimeout(resolve, 50))

      expect(reads).toBe(before)
    } finally {
      stop()
    }
  }, SLOW)
})

/**
 * THE CIRCLE THE MODERATOR MOVES BEFORE HE APPROVES (owner, 23.11.2026, PDL „Administracija sama podešava
 * krug na članovoj slici": „kad takmičar pošalje sliku na validaciju, ja kao Admin hoću da mogu da se
 * poigram krugom pre nego što mu je odobrim.").
 *
 * <p>What it moves to is unlike both cards' circles in every number, so a request carrying the print, the
 * other card's circle or the placeholder is another request. And the print stays beside it: `seenCrop` is
 * still what the queue served.
 */
describe('the circle the moderator moves', () => {
  /** The browser tells the page the picture arrived, with a size, so the sliders know their floor. */
  const thePictureArrivesAt = (name: string, width: number, height: number) => {
    const picture = cardOf(name).getByRole('img', { name: /Slika koju je poslao/ })

    Object.defineProperty(picture, 'naturalWidth', { value: width, configurable: true })
    Object.defineProperty(picture, 'naturalHeight', { value: height, configurable: true })
    fireEvent.load(picture)
  }

  const slide = (name: string, label: string, value: number) => {
    fireEvent.change(cardOf(name).getByLabelText(label), { target: { value: String(value) } })
  }

  it('is sent with the approval beside the print, on the card it was moved on and on no other', async () => {
    const { asked, stop } = serverThat((path) =>
      path === '/api/verification'
        ? asTheList([neda(), mira()])
        : path === decisionPath('23') || path === decisionPath('21')
          ? did()
          : null,
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureArrivesAt('Mira Mirić', 1200, 1000)
      thePictureArrivesAt('Neda Nedić', 1200, 1000)

      /* THE FLOOR IS THIS PICTURE'S: 240 pixels of its shorter edge of 1000. */
      expect(cardOf('Mira Mirić').getByLabelText(sr.crop.size)).toHaveAttribute('min', '0.24')

      slide('Mira Mirić', sr.crop.x, 0.6)
      slide('Mira Mirić', sr.crop.size, 0.5)

      await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' }))

      const sent = asked.filter((one) => one.path.endsWith('/decision'))

      expect(sent.map((one) => one.path)).toEqual([decisionPath('23')])
      expect(JSON.parse(String(sent[0]?.init?.body))).toEqual({
        approved: true,
        reason: '',
        seenPhotoId: 12,
        seenCrop: MIRA_CROP,
        crop: { x: 0.6, y: MIRA_CROP.y, size: 0.5 },
      })

      /* AND THE CARD HE DID NOT TOUCH SENDS THE MEMBER'S OWN, with nothing beside the print. */
      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))

      expect(JSON.parse(String(asked.find((one) => one.path === decisionPath('21'))?.init?.body))).toEqual({
        approved: true,
        reason: '',
        seenPhotoId: 9,
        seenCrop: NEDA_CROP,
      })
    } finally {
      stop()
    }
  }, SLOW)

  it('is dragged over the picture as the member drags his, and what the drag left is what the approval sends', async () => {
    /* Owner, 24.11.2026: „Na kartici slike koja čeka administrator krug vuče po slici (prstom ili mišem), kao
       član; slika se tada ograničava po visini kao kod člana." The picture takes the pointer, is capped as the
       member's is, and a drag from the middle of the circle to the right carries it across. */
    const { asked, stop } = serverThat((path) =>
      path === '/api/verification' ? asTheList([mira()]) : path === decisionPath('23') ? did() : null,
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureArrivesAt('Mira Mirić', 1000, 1000)

      const box = must(
        cardOf('Mira Mirić').getByRole('img', { name: /Slika koju je poslao/ }).closest<HTMLElement>('.crop__picture'),
        'the box of the picture',
      )

      expect(box.className, 'the picture on the card does not take a drag').toContain('crop__picture--dragged')
      expect(box.style.maxBlockSize, 'the picture that takes a drag is not capped').toBe('60svh')

      box.getBoundingClientRect = () =>
        ({ left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200, x: 0, y: 0, toJSON: () => '' })

      /* Mira's circle is 0,8 of the picture, centred at 0,125 across the room left: its middle is at 0,425. */
      fireEvent.pointerDown(box, { clientX: 0.425 * 200, clientY: 0.24 * 200, pointerId: 1 })
      fireEvent.pointerMove(box, { clientX: 0.5 * 200, clientY: 0.24 * 200, pointerId: 1 })
      fireEvent.pointerUp(box, { pointerId: 1 })

      await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' }))

      const body = JSON.parse(String(asked.find((one) => one.path === decisionPath('23'))?.init?.body))

      expect(body.seenCrop).toEqual(MIRA_CROP)
      expect(body.crop?.x, 'the approval did not carry the circle the drag carried across').toBeGreaterThan(
        MIRA_CROP.x,
      )
      expect(body.crop.y).toBe(MIRA_CROP.y)
      expect(body.crop.size).toBe(MIRA_CROP.size)
    } finally {
      stop()
    }
  }, SLOW)

  it('is offered over a picture smaller than a member may choose today, because a picture already taken is not judged again', async () => {
    /* The control is the member's (`CropChooser`), and a member's new file under 240 pixels is refused; a
       picture that already waits was taken by the portal, and „nebitne su slike koje su već kropovane" (owner,
       23.08.2026). So the moderator gets the circle and both buttons over it, the floor of its size being the
       whole picture. */
    const { stop } = serverThat((path) => (path === '/api/verification' ? asTheList([mira()]) : null))

    try {
      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureArrivesAt('Mira Mirić', 200, 160)

      expect(cardOf('Mira Mirić').getByLabelText(sr.crop.size)).toHaveAttribute('min', '1')
      expect(cardOf('Mira Mirić').queryByText(sr.crop.tooSmall.split('{')[0] ?? '', { exact: false })).toBeNull()
      expect(cardOf('Mira Mirić').getByRole('button', { name: 'Odobri' })).toHaveAttribute('aria-disabled', 'false')
    } finally {
      stop()
    }
  }, SLOW)

  it('is drawn where he moved it, and the rest of the picture is still there', async () => {
    const { stop } = serverThat((path) => (path === '/api/verification' ? asTheList([mira()]) : null))

    try {
      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureArrivesAt('Mira Mirić', 1000, 1000)

      const frame = must(
        cardOf('Mira Mirić').getByRole('img', { name: /Slika koju je poslao/ }).parentElement?.querySelector<HTMLElement>(
          '.crop__frame',
        ),
        'the frame of the circle',
      )
      const before = frame.style.insetInlineStart

      slide('Mira Mirić', sr.crop.x, 0.9)

      expect(frame.style.insetInlineStart).not.toBe(before)
      expect(cardOf('Mira Mirić').getByLabelText(sr.crop.x)).toHaveValue('0.9')
      expect(cardOf('Mira Mirić').getByRole('group', { name: sr.crop.choosing })).toBeVisible()
    } finally {
      stop()
    }
  }, SLOW)

  it('is never sent with a refusal', async () => {
    const { asked, stop } = serverThat((path) =>
      path === '/api/verification' ? asTheList([mira()]) : path === decisionPath('23') ? did() : null,
    )

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureArrivesAt('Mira Mirić', 1200, 1000)
      slide('Mira Mirić', sr.crop.x, 0.6)

      await user.click(cardOf('Mira Mirić').getByRole('button', { name: 'Odbij' }))
      await user.type(screen.getByLabelText('Razlog odbijanja'), 'Lice se ne vidi.')
      await user.click(screen.getByRole('button', { name: 'Odbij uz ovaj razlog' }))

      await waitFor(() => expect(asked.some((one) => one.path === decisionPath('23'))).toBe(true))
      expect(JSON.parse(String(asked.find((one) => one.path === decisionPath('23'))?.init?.body))).toEqual({
        approved: false,
        reason: 'Lice se ne vidi.',
        seenPhotoId: 12,
        seenCrop: MIRA_CROP,
      })
    } finally {
      stop()
    }
  }, SLOW)

  it('is put aside when the member moves hers under it, so the card draws hers and the next press sends hers', async () => {
    /* SHE MOVES HER CIRCLE WHILE HE MOVES HIS: the route refuses his decision, the list comes back with
       her new circle, and what he moved over the old one must not ride on the next press over the new. */
    let read = 0
    let pressed = 0
    const { asked, stop } = serverThat((path) => {
      if (path === '/api/verification') {
        read += 1

        return asTheList([read === 1 ? neda(9) : neda(9, NEDA_DRAGGED)])
      }

      if (path === decisionPath('21')) {
        pressed += 1

        return pressed === 1 ? refused(THE_PICTURE_WAS_CHANGED, 409) : did()
      }

      return null
    })

    try {
      const user = setupUser()

      openQueue()
      await screen.findByRole('list', { name: /Čeka/ })
      thePictureArrivesAt('Neda Nedić', 1200, 1000)
      slide('Neda Nedić', sr.crop.x, 0.9)

      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))

      await waitFor(() => expect(cardOf('Neda Nedić').getByLabelText(sr.crop.x)).toHaveValue(String(NEDA_DRAGGED.x)))

      await user.click(cardOf('Neda Nedić').getByRole('button', { name: 'Odobri' }))

      const bodies = asked
        .filter((one) => one.path === decisionPath('21'))
        .map((one) => JSON.parse(String(one.init?.body)))

      expect(bodies[0]).toEqual({
        approved: true,
        reason: '',
        seenPhotoId: 9,
        seenCrop: NEDA_CROP,
        crop: { x: 0.9, y: NEDA_CROP.y, size: NEDA_CROP.size },
      })
      expect(bodies[1]).toEqual({ approved: true, reason: '', seenPhotoId: 9, seenCrop: NEDA_DRAGGED })
    } finally {
      stop()
    }
  }, SLOW)
})

describe('what a case of this file may end in', () => {
  it('is an assertion and never its own clock: every wait is given less time than a case has', () => {
    /* The floor under the paragraph above. Take the `configure` away and a wait is `SLOW` again, the
       same twenty seconds as the case that is waiting for it. Asked of the number that decides and
       not of the text of the file. */
    expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
  })
})
