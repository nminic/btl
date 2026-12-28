import { useEffect, useId, useRef, useState } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionButton } from '../../components/ActionButton'
import { Prompt } from '../../components/Prompt'
import type { RosterRow } from '../../data/types'
import { limitOf } from '../../forms/records'
import { formatNumericDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import {
  A_COMPETITOR_NOTE,
  notesAt,
  notesIn,
  readTheNotes,
  THE_NOTE_HAS_MOVED_ON,
  THE_NOTE_IS_GONE,
  theNotesHaveMoved,
  WHEN_DELETING_A_NOTE,
  WHEN_SAVING_A_NOTE,
  type CompetitorNote,
} from './rosterNotes'
import './RosterNotesWindow.css'

/** What the foot of the window is for at this moment: one field and one way of saying yes, never two. */
type Doing =
  | { act: 'write' }
  /** `gone`: somebody deleted it while its text was being changed, so what is typed is saved as a new one. */
  | { act: 'edit'; note: CompetitorNote; text: string; gone: boolean }
  | { act: 'delete'; note: CompetitorNote }

type Refused = { answer: Exclude<Answer, { got: 'done' }>; refusals: Record<string, string> }

/** Where the focus goes once the window is drawn again: what was pressed is often not there any more. */
type Landing = 'field' | 'question' | 'said' | { edit: number }

/**
 * „BELEŠKE”: what the administration wrote about one competitor, the newest first, and the field for a new one (PDL P21,
 * „interne beleške o članu vidljive samo administraciji”; 27.12.2026, „Početni panel administracije se pravi po nacrtu”: a
 * note is changed and deleted). Plain text: an address in it is not a link and a mark of formatting stands as typed.
 *
 * <p><b>TWO WINDOWS OVER ONE NOTE</b> do not write over each other without saying so: a change and a deletion name the writing
 * they were made over, and where the note has moved on since, the server refuses, the list is read again and what was typed
 * stays in the field. Saving it then is a decision made over the text that stands above it.
 */
export function RosterNotesWindow({ row, onClose }: { row: RosterRow; onClose: () => void }) {
  const { t } = useI18n()
  const [notes, setNotes] = useState<CompetitorNote[] | 'reading' | 'failed'>('reading')
  const [asked, setAsked] = useState(0)
  /* What is written of a new note stands aside while another is changed or deleted, and is there again after. */
  const [draft, setDraft] = useState('')
  const [doing, setDoing] = useState<Doing>({ act: 'write' })
  const [emptyPressed, setEmptyPressed] = useState(false)
  const [refused, setRefused] = useState<Refused | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const [working, setWorking] = useState(false)
  const [landing, setLanding] = useState<Landing | null>(null)
  const outstanding = useRef(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const question = useRef<HTMLParagraphElement>(null)
  const saidAt = useRef<HTMLParagraphElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const fieldId = useId()
  const wrongId = useId()

  useEffect(() => {
    let current = true

    void readTheNotes(row.competitorId).then((read) => {
      if (current) {
        setNotes(read ?? 'failed')
      }
    })

    return () => {
      current = false
    }
  }, [row.competitorId, asked])

  useEffect(() => {
    if (landing === null) {
      return
    }

    const to =
      typeof landing === 'object'
        ? list.current?.querySelector<HTMLElement>(`[data-note="${landing.edit}"] button`)
        : { field, question, said: saidAt }[landing].current

    to?.focus()
    setLanding(null)
  }, [landing])

  const text = doing.act === 'edit' ? doing.text : draft
  const day = (note: CompetitorNote) => formatNumericDate(note.writtenOn)

  function begin(next: Doing, to: Landing) {
    setDoing(next)
    setLanding(to)
    setRefused(null)
    setSaid(null)
    setEmptyPressed(false)
  }

  /** A REFUSAL OVER A NOTE THAT MOVED: the list is read again, and the foot stands over what is there now. */
  async function overWhatStandsNow(answer: Refused['answer'], refusals: Record<string, string>) {
    const read = await readTheNotes(row.competitorId)
    let named = answer

    theNotesHaveMoved()

    if (read !== null && doing.act !== 'write') {
      const now = read.find((one) => one.id === doing.note.id)

      setNotes(read)

      if (now !== undefined) {
        setDoing({ ...doing, note: now })
      } else if (doing.act === 'edit') {
        setDoing({ ...doing, gone: true })
        named = { got: 'refused', reason: THE_NOTE_IS_GONE }
      } else {
        /* Changed and then deleted by somebody else, which is what was asked for. */
        begin({ act: 'write' }, 'said')
        setSaid(t('rosterNotes.deleted'))

        return
      }
    }

    setRefused({ answer: named, refusals })
  }

  function send(request: () => Promise<Answer>, refusals: Record<string, string>, words: string, to: Landing) {
    if (outstanding.current) {
      return
    }

    outstanding.current = true
    setWorking(true)
    setSaid(null)
    setEmptyPressed(false)

    void request()
      .then(async (answer) => {
        if (answer.got === 'refused' && (answer.reason === THE_NOTE_HAS_MOVED_ON || answer.reason === THE_NOTE_IS_GONE)) {
          await overWhatStandsNow(answer, refusals)

          return
        }

        if (answer.got !== 'done') {
          setRefused({ answer, refusals })

          return
        }

        theNotesHaveMoved()
        setNotes(notesIn(answer.body) ?? 'failed')
        setRefused(null)
        setSaid(words)
        setDoing({ act: 'write' })
        setLanding(to)

        if (doing.act === 'write') {
          setDraft('')
        }
      })
      .finally(() => {
        outstanding.current = false
        setWorking(false)
      })
  }

  function save() {
    const body = text.trim()

    if (body === '') {
      setEmptyPressed(true)
      setLanding('field')

      return
    }

    const at = notesAt(row.competitorId)

    if (doing.act !== 'edit' || doing.gone) {
      send(() => askTheServer(at, { body }), WHEN_SAVING_A_NOTE, t('rosterNotes.saved'), 'said')
    } else if (body === doing.note.body) {
      /* Nothing was changed, so nothing is written and nobody is named as having changed it. */
      begin({ act: 'write' }, { edit: doing.note.id })
    } else {
      const { id, revision } = doing.note

      send(
        () => askTheServer(`${at}/${id}`, { body, revision }, 'PUT'),
        WHEN_SAVING_A_NOTE,
        t('rosterNotes.changed'),
        { edit: id },
      )
    }
  }

  const cancel = {
    label: t('rosterNotes.cancel'),
    onChoose: () => begin({ act: 'write' }, doing.act === 'write' || (doing.act === 'edit' && doing.gone) ? 'field' : { edit: doing.note.id }),
  }
  const choices =
    notes === 'reading'
      ? []
      : notes === 'failed'
        ? [
            {
              label: t('data.retry'),
              onChoose: () => {
                setNotes('reading')
                setAsked((was) => was + 1)
              },
            },
          ]
        : doing.act === 'delete'
          ? [
              {
                id: 'yes',
                label: t('rosterNotes.yes'),
                onChoose: () =>
                  send(
                    () =>
                      askTheServer(`${notesAt(row.competitorId)}/${doing.note.id}/${doing.note.revision}`, {}, 'DELETE'),
                    WHEN_DELETING_A_NOTE,
                    t('rosterNotes.deleted'),
                    'said',
                  ),
              },
              cancel,
            ]
          : [
              { id: 'yes', label: t(doing.act === 'edit' && !doing.gone ? 'rosterNotes.saveEdit' : 'rosterNotes.save'), onChoose: save },
              ...(doing.act === 'edit' ? [cancel] : []),
            ]

  return (
    <Prompt
      title={t('rosterNotes.title', { name: [`${row.firstName} ${row.lastName}`, row.memberNumber].filter(Boolean).join(' · ') })}
      choices={choices}
      decline={t('rosterScreen.close')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p className="roster-notes__says">{t('rosterNotes.says')}</p>
      {notes === 'reading' ? (
        <p role="status">{t('rosterScreen.loading')}</p>
      ) : notes === 'failed' ? (
        <p role="alert">{t('rosterNotes.unreadable')}</p>
      ) : (
        <>
          {notes.length === 0 ? (
            <p>{t('rosterNotes.none')}</p>
          ) : (
            <ul className="roster-notes" ref={list} aria-label={t('rosterNotes.action')}>
              {notes.map((note) => (
                <li
                  key={note.id}
                  data-note={note.id}
                  className={doing.act !== 'write' && doing.note.id === note.id ? 'roster-notes__one roster-notes__one--chosen' : 'roster-notes__one'}
                >
                  <p className="roster-notes__text">{note.body}</p>
                  <div className="roster-notes__foot">
                    <p className="roster-notes__when">
                      {t('rosterNotes.written', { day: day(note), who: note.writtenBy })}
                      {note.edited !== undefined && (
                        <>
                          <br />
                          {t('rosterNotes.edited', { day: formatNumericDate(note.edited.on), who: note.edited.by })}
                        </>
                      )}
                    </p>
                    {doing.act === 'write' && (
                      <div className="roster-notes__acts">
                        <ActionButton
                          symbol={SYMBOL.pencil}
                          word={t('rosterNotes.edit')}
                          name={t('rosterNotes.editOf', { day: day(note) })}
                          aria-disabled={working ? true : undefined}
                          onClick={() => {
                            if (!working) {
                              begin({ act: 'edit', note, text: note.body, gone: false }, 'field')
                            }
                          }}
                        />
                        <ActionButton
                          symbol={SYMBOL.cross}
                          word={t('rosterNotes.delete')}
                          name={t('rosterNotes.deleteOf', { day: day(note) })}
                          aria-disabled={working ? true : undefined}
                          onClick={() => {
                            if (!working) {
                              begin({ act: 'delete', note }, 'question')
                            }
                          }}
                        />
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {doing.act === 'delete' ? (
            <div className="roster-notes__write">
              <p ref={question} tabIndex={-1} className="roster-notes__question">
                {t('rosterNotes.question')}
              </p>
              <blockquote className="roster-notes__text roster-notes__quote">{doing.note.body}</blockquote>
            </div>
          ) : (
            <div className="roster-notes__write">
              <label htmlFor={fieldId}>
                {doing.act === 'edit' && !doing.gone ? t('rosterNotes.editing', { day: day(doing.note) }) : t('rosterNotes.new')}
              </label>
              <textarea
                ref={field}
                id={fieldId}
                className="roster__note"
                rows={3}
                required
                maxLength={limitOf(A_COMPETITOR_NOTE, 'body')}
                value={text}
                /* HELD WHILE THE WRITING IS OUT: the answer empties the box or puts back what was sent, so a word
                   added meanwhile would go without a word (review of PR 1094). */
                readOnly={working}
                aria-invalid={emptyPressed ? true : undefined}
                aria-describedby={emptyPressed ? wrongId : undefined}
                onChange={(event) => {
                  setEmptyPressed(false)
                  setSaid(null)

                  if (doing.act === 'edit') {
                    setDoing({ ...doing, text: event.target.value })
                  } else {
                    setDraft(event.target.value)
                  }
                }}
              />
              {emptyPressed && (
                <p className="field__error" id={wrongId}>
                  {t('rosterNotes.empty')}
                </p>
              )}
            </div>
          )}
          <div className="roster-notes__said">
            {refused !== null && <ServerSaid answer={refused.answer} refusals={refused.refusals} />}
            <p role="status" tabIndex={-1} ref={saidAt}>
              {said}
            </p>
          </div>
        </>
      )}
    </Prompt>
  )
}
