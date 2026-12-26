import { useCallback, useEffect, useState, type SyntheticEvent } from 'react'
import { Loader } from '../../components/Loader'
import { Prompt } from '../../components/Prompt'
import { Unreadable } from '../../components/Unreadable'
import { readAs } from '../../data/shape'
import type { PageInBrief } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import { useHeldRead } from '../member/useHeldRead'
import { isDraft, isWholeVersion, type Draft, type Language } from './pageAnswers'
import { entryOf, HEADING, PROPOSAL } from './PageBoxParts'
import { groupsOf } from './pageBoxes'
import { LOADS, PageEditing } from './PageEditing'
import { PagePublish } from './PagePublish'
import { PageReview, WHAT_IT_IS_READ_AGAINST } from './PageReview'
import { theDraftOf, theVersionInBoxes } from './pageWrites'
import { usePageDraft } from './usePageDraft'

export type WorkProps = {
  page: PageInBrief
  /** The language the work begins in: English from the row that says there is English to read. */
  language: Language
  /** Whether it begins at what is different, which is where a version just restored is looked at. */
  reviewing: boolean
  /** The work is over, with the words of the bubble. */
  onDone: (words: string) => void
  onClose: () => void
}

/**
 * THE WORK ON THE TEXT OF ONE PAGE: writing, then looking at it whole, then publishing it (the plan of 23.12.2026,
 * accepted whole). One draft under all three, so what is looked at is what is published and coming back finds the writing
 * where it was left.
 */
export function PageWork(props: WorkProps) {
  const { t } = useI18n()
  const { slug, title } = props.page
  const read = useCallback(() => readAs(theDraftOf(slug), isDraft), [slug])
  const state = useHeldRead(read, slug, 'The draft of a page could not be read')

  return state.status === 'ready' ? (
    <Working {...props} first={state.data} />
  ) : (
    <Prompt title={t('pageEditor.title', { page: title })} choices={[]} decline={t('form.close')} onDecline={props.onClose}>
      <div className="page-window page-window--wide">
        {state.status === 'loading' ? (
          <Loader inline label={t('pageTable.columns.draft')} />
        ) : (
          <Unreadable
            said={t('data.error')}
            named={t('pageTable.columns.draft')}
            reading={state.reading}
            onRetry={state.readAgain}
          />
        )}
      </div>
    </Prompt>
  )
}

function Working({ page, first, language: begins, reviewing, onDone, onClose }: WorkProps & { first: Draft }) {
  const { slug } = page
  const work = usePageDraft(slug, first)
  const { basedOn } = work.draft
  /* The version the draft is measured against, for the words that changed and for taking a box back to it. */
  const readBase = useCallback(() => readAs(theVersionInBoxes(slug, basedOn), isWholeVersion), [slug, basedOn])
  const base = useHeldRead(readBase, basedOn, 'The version a draft is based on could not be read')
  const [step, setStep] = useState<'writing' | 'looking' | 'publishing'>(reviewing ? 'looking' : 'writing')
  const [language, setLanguage] = useState(begins)
  const [place, setPlace] = useState(() => groupsOf(first.boxes).slice(0, 1).map(entryOf)[0] ?? null)
  /* A box somebody asked for by a button that is not beside it: the focus goes to where its writing begins. */
  const [opened, setOpened] = useState<{ key: string } | null>(null)

  useEffect(() => {
    if (opened !== null) {
      ;(document.getElementById(PROPOSAL) ?? document.getElementById(HEADING))?.focus()
    }
  }, [opened])

  const open = (key: string, where: Language): void => {
    setLanguage(where)
    setPlace(key)
    setStep('writing')
    setOpened({ key })
  }

  /* THE BUTTON THAT COMPARED LEAVES ONCE THE DRAFT IS COMPARED, and the one that led to publishing may be gone on the way
     back from there: the focus stays in the window, on what the draft is read against. */
  useEffect(() => {
    if (step === 'looking' && document.activeElement === document.body) {
      document.getElementById(WHAT_IT_IS_READ_AGAINST)?.focus()
    }
  }, [step, work.draft])

  /* ANY BUTTON AND ANY CHOICE OF THE WINDOWS, whatever it is and in whichever of them it stands, is his going on after „Učitaj
     sačuvano” (the review of PR 985, S1): the window says so while it reads, and a list of them forgot five. */
  const goesOn = ({ target }: SyntheticEvent): void => {
    if (target instanceof Element && target.closest('button')?.id !== LOADS) {
      work.run.goesOn()
    }
  }

  return (
    <div
      className="page-work"
      onClickCapture={goesOn}
      onChangeCapture={goesOn}
      onKeyDownCapture={(pressed) => {
        if (pressed.key === 'Escape') {
          work.run.goesOn()
        }
      }}
    >
      <PageEditing
        page={page}
        work={work}
        base={base.status === 'ready' ? base.data : null}
        language={language}
        onLanguage={setLanguage}
        place={place}
        onPlace={setPlace}
        onOpen={open}
        onReview={() => setStep('looking')}
        onDone={onDone}
        onClose={onClose}
      />

      {step !== 'writing' && (
        <PageReview
          page={page}
          draft={work.draft}
          base={base}
          language={language}
          onLanguage={setLanguage}
          onCompare={() => void work.run.compareWithTheLatest().then((said) => (said === null ? setStep('writing') : undefined))}
          onOpen={open}
          onNext={() => setStep('publishing')}
          onBack={() => setStep('writing')}
        />
      )}

      {step === 'publishing' && (
        <PagePublish
          page={page}
          draft={work.draft}
          onDone={onDone}
          onStale={() => void work.run.readAgain()}
          onBack={() => setStep('looking')}
        />
      )}
    </div>
  )
}
