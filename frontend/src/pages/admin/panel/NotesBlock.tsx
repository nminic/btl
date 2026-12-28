import { Resource } from '../../../components/Resource'
import { ROSTER_TASKS } from '../../../data/types'
import { usePanelNotes } from '../../../data/useResource'
import { formatNumericDate } from '../../../i18n/format'
import { useI18n } from '../../../i18n/useI18n'
import { addressWithChoice, ROSTER_PATH } from '../rosterList'
import { RosterLink } from './RosterLink'
import { PanelCard } from './PanelCard'
import './NotesBlock.css'

/**
 * „POSLEDNJE BELEŠKE O ČLANOVIMA”: the last three notes the administration wrote about anybody (`CompetitorNotesApi`), each
 * whole, with whom it is about and its day. The name leads to „Takmičari”, where everybody stands and the notes are written.
 * A change of an old note does not bring it back here: the block is about what was written last.
 */
export function NotesBlock() {
  const { locale, t } = useI18n()
  const state = usePanelNotes()
  const title = t('panelNotes.title')
  const everybody = `/${locale}/${ROSTER_PATH}?${addressWithChoice(new URLSearchParams(), 'all', new Set(ROSTER_TASKS)).toString()}`

  return (
    <PanelCard title={title}>
      <Resource inline label={title} state={state}>
        {({ notes }) =>
          notes.length === 0 ? (
            <p className="panel-notes__none">{t('panelNotes.none')}</p>
          ) : (
            <ul className="panel-notes">
              {notes.map((note) => (
                <li key={note.id}>
                  <p className="panel-notes__whose">
                    <RosterLink to={everybody}>
                      {note.firstName} {note.lastName}
                    </RosterLink>
                    {note.memberNumber !== null && <span className="panel-notes__small">{note.memberNumber}</span>}
                  </p>
                  <p className="panel-notes__text">{note.body}</p>
                  <p className="panel-notes__small">{formatNumericDate(note.writtenOn)}</p>
                </li>
              ))}
            </ul>
          )
        }
      </Resource>
    </PanelCard>
  )
}
