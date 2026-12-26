import { lazy, Suspense } from 'react'
import { Room } from '../forms/LongBox'
import { heldControl } from '../forms/held'
import { Markdown } from './Markdown'
import type { EditorProps } from './markdownEditor/props'
import { targetOf } from './references'

/* Loaded the first time it is drawn, and never by a screen that does not draw it. The editor and
   the library under it are a third of the size of the whole portal (measured 17.10.2026, PR
   description), and the only people who ever see it are the administration: a visitor reading the
   calendar would be downloading an editor for nobody. */
const MarkdownEditor = lazy(() => import('./markdownEditor/MarkdownEditor'))

/** How many buttons the editor's row of tools holds: the four that shape the text and the link
 *  (`markdownEditor/MarkdownEditor.tsx`). The place drawn while it loads holds as many squares, so the
 *  row wraps where the editor's will; `TextEditor.test.tsx` counts the editor's buttons against it. */
export const TOOLS_IN_THE_ROW = 5

/** What stands where the text refers to a box, while the editor that draws it is on its way. */
const numbered = (references: EditorProps['references']) =>
  references === undefined ? undefined : (key: string) => targetOf(references, key)?.number ?? '?'

/**
 * The editor of a written text, „vidiš šta dobijaš" (`markdownEditor/MarkdownEditor.tsx`).
 *
 * While it loads, the place it will stand in is held at its height, so the form does not jump when
 * it arrives. The place is the editor's own shape, drawn with the editor's classes and hidden: a row
 * of as many squares as it has buttons, the box with the text in it drawn the way the page draws it
 * (`Markdown.tsx`, which reads a text through the same module the editor does), and the line that
 * counts the room down. Until 05.12.2026 the place was a box 7rem high, and the form moved 67px at
 * 360px and 1280px and 218px at 360px with 200% text when the editor came (review of PR 872);
 * `geometry/textEditorArrival.geometry.ts` holds the arrival at no movement on both forms that draw
 * the editor, an empty description and a written one.
 *
 * Where it is not exact, by construction: a block the editor keeps as its lines (a table, a rule,
 * `.md-editor__kept`) is drawn by the page as what it is, so a text with a table can still move the
 * form by the difference between the two. No text of the administration measured has one.
 *
 * Nothing is drawn that could be typed into or pressed: a box that takes keys for a moment and is
 * then replaced would lose them. The place is hidden from sight and from the reader alike, so a link
 * in the text drawn there is neither seen nor reached.
 */
export function TextEditor(props: EditorProps) {
  return (
    <Suspense
      fallback={
        <div className="md-editor md-editor--waiting" aria-hidden="true">
          <div className="md-editor__tools">
            {Array.from({ length: TOOLS_IN_THE_ROW }, (_, at) => (
              <span key={at} className="md-editor__tool" />
            ))}
          </div>
          <div className={`md-editor__area markdown ${heldControl(props.locked === true)}`}>
            <Markdown text={props.value} reference={numbered(props.references)} />
          </div>
          <Room length={props.value.length} maxLength={props.maxLength} leftId={`${props.leftId}-waiting`} dropped={0} />
        </div>
      }
    >
      <MarkdownEditor {...props} />
    </Suspense>
  )
}
