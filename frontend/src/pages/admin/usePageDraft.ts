import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Draft } from './pageAnswers'
import { runTheDraft, type DraftRun } from './pageDraftRun'
import type { DraftState } from './pageDraftState'

export type PageDraft = DraftState & { run: DraftRun }

/** The draft of a page for the windows that write, look and publish: `pageDraftState.ts`, with its server behind it. */
export function usePageDraft(slug: string, first: Draft): PageDraft {
  const [run] = useState(() => runTheDraft(slug, first))
  const state = useSyncExternalStore(run.listen, run.now)

  useEffect(() => run.open(), [run])

  /* Closing the tab over words that are not saved is asked about by the browser. */
  useEffect(() => {
    const ask = (leaving: BeforeUnloadEvent) => {
      if (run.unsaved.current) {
        leaving.preventDefault()
      }
    }

    window.addEventListener('beforeunload', ask)

    return () => window.removeEventListener('beforeunload', ask)
  }, [run])

  return { ...state, run }
}
