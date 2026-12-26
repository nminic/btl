import { useCallback, useEffect, useRef, useState } from 'react'
import { clearResourceCache } from '../../data/client'
import { recordKey } from '../../session/context'
import { useSession } from '../../session/useSession'
import { MEMBERS } from '../admin/entityForms'
import type { Answer } from '../account/askTheServer'
import { MY_CATEGORY, categoryIn, tellTheServerAt, whatTheServerSaysAt, type MyCategory } from './myCategory'

/**
 * WHAT THE SCREEN NEEDS TO DRAW THE BOX, AND WHAT HAPPENS WHEN SOMEBODY TICKS IT.
 *
 * `standing` is null until the read comes back and stays null where there is nothing to
 * draw - see `whatCategoryTheServerSaysIChose` for why every failure is one outcome. So
 * the screen's condition is `standing !== null`, and nothing about the fee, the calendar
 * or a sum of points is asked on this side at all.
 *
 * **`shut` is true once the route has refused a press for the deadline** (`theChoiceIsShut`), which is
 * the one refusal with a sentence of its own: a member whose deadline passed between drawing the box and
 * pressing it is told so instead of watching a control do nothing, which PDL.md:1659 calls worse than no
 * control. **From then on the box is held**: `standing.open` was read when the box was drawn, and left as
 * it was the screen went on saying the beginners' category was still open to him beside the sentence that
 * the deadline had passed.
 *
 * <p><b>`failure` is every OTHER answer that was not „done", whole</b>, a refusal for another reason
 * included, so the screen can say it the way every other screen of the portal does (`ServerSaid`): a named
 * reason the screen has no sentence for is said in the general one and never as a passed deadline. Owner, 25.10.2026 (`btl-produkt/PDL.md`, „Poruka
 * o probnoj šifri na svakom ekranu koji upisuje: odgovori od 25.10.2026"): the choice of category says
 * every failure - the site locked, a session that ran out, an error of the server, an answer that never
 * came - and not the lock alone. Until then all four were dropped here, and the radio went back to what it
 * was with nothing said, which on a locked site is the very answer the owner decided must be told
 * (ADL, 22.10.2026, „portal to kaže i nudi novu karticu"). The deadline keeps its own sentence.
 *
 * <p><b>`choosing` does not disable the box</b>, the screen only marks it with `aria-disabled`: a control
 * that is disabled while it holds the focus drops the focus to `body`. One request at a time is held here,
 * by a ref, because two presses of one event see the same render.
 */
export type TheCategoryIChoose = {
  standing: MyCategory | null
  choosing: boolean
  shut: boolean
  failure: Exclude<Answer, { got: 'done' }> | null
  choose: (firstSeason: boolean) => Promise<void>
}

export function useMyCategory(): TheCategoryIChoose {
  const { memberNumber, signedIn } = useSession()

  /* ASKED ONLY WHERE THE PORTAL KNOWS THE READER IS SIGNED IN (PDL 07.12.2026, owner, chosen between offered
     outcomes with my recommendation: „Strana Moja članarina ne traži kategoriju dok čitalac nije
     prijavljen, pa nestaje greška u konzoli (401 za `/api/me/category`); niko ne vidi ništa drugačije.").
     The session names nobody both for a visitor and for a member whose cookie `GET /api/me` has not yet
     been asked about (`session/useServerIsStillBeingAsked.ts`), so the one test that answers both moments is
     `signedIn`: null asks nothing, and the read goes out the moment the session names somebody. It is NOT the
     member number: an account with no number (a person who registered and has not paid) is signed in and may
     choose his category (PDL P8, 10.10.2026), and he is asked. */
  return useTheCategoryAt(MY_CATEGORY, memberNumber, signedIn !== null)
}

/**
 * THE SAME BOX AT ANY ADDRESS THAT ANSWERS AND TAKES THE SAME FIVE FIELDS, about the member whose number is
 * given: the member's own (above), and since 24.11.2026 the administration's on his card „Podaci"
 * (`profile/TheMembersCategory.tsx`). One hook for both, so the two boxes cannot come to behave differently:
 * owner, 24.11.2026 (PDL „Administracija bira kategoriju članu u njegovim podacima"), and the rule derived
 * beside it, „radi po istim pravilima kao članov izbor na „Mojoj članarini”".
 *
 * @param memberNumber the member the choice is about, whose row every screen of this visit redraws; null
 *                     for a reader with no member number, who is on no list
 * @param asked whether the read goes out at all: false for a reader the portal does not know to be signed in,
 *              who is answered 401 and would put a failed request in the console. Nothing is drawn then
 */
export function useTheCategoryAt(
  address: string,
  memberNumber: string | null,
  asked: boolean = true,
): TheCategoryIChoose {
  const [standing, setStanding] = useState<MyCategory | null>(null)
  const [choosing, setChoosing] = useState(false)
  const [shut, setShut] = useState(false)
  const outstanding = useRef(false)
  const [failure, setFailure] = useState<TheCategoryIChoose['failure']>(null)
  const { editRecord } = useSession()

  useEffect(() => {
    if (!asked) {
      return undefined
    }

    let stillHere = true

    void whatTheServerSaysAt(address).then((said) => {
      /* Dropped where the screen has gone, because setting state on a screen nobody is
         looking at is a warning in the console and a promise nobody awaited. The same
         shape every other read on this side uses. */
      if (stillHere) {
        setStanding(said)
      }
    })

    return () => {
      stillHere = false
    }
  }, [address, asked])

  const choose = useCallback(async (firstSeason: boolean): Promise<void> => {
    if (outstanding.current) {
      return
    }

    outstanding.current = true
    setChoosing(true)
    setShut(false)
    setFailure(null)

    const answered = await tellTheServerAt(address, firstSeason)

    /* WHAT STANDS AFTERWARDS IS WHAT THE ROUTE ANSWERED, not what was sent. Two of the
       five fields are derived on the server - the right and the category it makes - so a
       screen folding in `{ firstSeason }` alone would leave the member reading the
       category he had before he chose. The route answers the whole state for exactly
       this reason, and `categoryIn` narrows it here the same way the read does. */
    if (answered.got === 'done') {
      const said = categoryIn(answered.body)

      if (said !== null) {
        setStanding(said)

        /* AND EVERY OTHER SCREEN OF THIS VISIT SAYS IT TOO, AT ONCE AND IN BOTH DIRECTIONS
           (PDL P7, owner, 18.10.2026, „Izbor kategorije se vidi odmah i svuda, u oba smera":
           „baš svuda svuda da ostane. Ako vratim na starosnu, treba svuda da se promeni
           ponovo"). Measured on QA before this: the choice was written, and the profile, the
           card, the team and the table went on drawing the list this visit had fetched before
           it, because `data/client.ts` asks for a resource once per visit.

           Two writes and both are needed, which is `ProfileVisibility.tsx`'s own pair: the
           overlay for a screen already holding the list, the dropped cache for the next one to
           read the row. **The overlay names the season the box is FOR** (`said.season`), because the
           category is kept per season since V81: a choice for next season changes the table of next
           season and, where his card speaks of next season, the card, and leaves the running season
           alone (PDL, owner, 30.10.2026, „Koja kategorija se prikazuje kad član ima dve sezone"). And
           it is the CATEGORY the route answered, the wish AND the right, which is what the list
           serves per season (`Competitor.categories`); `data/derive.ts` folds it over that season.

           Nothing for a reader with no member number: he is on no list, so there is no row of
           his for a screen to draw. */
        if (memberNumber !== null) {
          editRecord(recordKey(MEMBERS.id, memberNumber), {
            chosenCategory: `${said.season}:${said.firstSeason && said.firstSeasonAllowed ? 'yes' : 'no'}`,
          })
        }

        clearResourceCache('competitors')
        /* And the list of „Takmičari”, whose row names his category of every season. */
        clearResourceCache('roster')
      }
    }

    if (answered.got === 'refused' && answered.reason === 'theChoiceIsShut') {
      setShut(true)
    } else if (answered.got !== 'done') {
      setFailure(answered)
    }

    outstanding.current = false
    setChoosing(false)
  }, [address, memberNumber, editRecord])

  /* The server has just said the deadline passed, so what was read before it says otherwise no longer. */
  const held = standing !== null && shut ? { ...standing, open: false } : standing

  return { standing: held, choosing, shut, failure, choose }
}
