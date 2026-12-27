import { useEffect, type ReactNode } from 'react'
import { Resource } from '../../../components/Resource'
import { clearResourceCache } from '../../../data/client'
import type { BackupRecord, SystemHealth } from '../../../data/types'
import { useSystemHealth } from '../../../data/useResource'
import { formatMoment, formatNumber } from '../../../i18n/format'
import { useI18n } from '../../../i18n/useI18n'
import { PanelCard } from './PanelCard'
import './HealthBlock.css'

/** How a line of the block is: it works, somebody should look at it, or it is not known. Always beside words that say it. */
type Mark = 'good' | 'attention' | 'unknown'

const DRAWN: Record<Mark, string[]> = {
  good: ['M5 12.5l4.5 4.5L19 7.5'],
  attention: ['M12 4l9 16H3z', 'M12 10.5v4M12 17.2v.1'],
  unknown: ['M9 9a3 3 0 1 1 4.2 2.8c-.8.4-1.2 1-1.2 2', 'M12 17.2v.1'],
}

const OF_A_BACKUP: Record<BackupRecord['state'], Mark> = {
  good: 'good',
  failed: 'attention',
  old: 'attention',
  unknown: 'unknown',
}

const OF_THE_DISK: Record<SystemHealth['disk']['state'], Mark> = {
  good: 'good',
  low: 'attention',
  unknown: 'unknown',
}

/**
 * WHEN THE SCREENS WERE BUILT, which `vite.config.ts` writes into the page. The server says when IT was built, and either may go
 * up without the other, so the last version is the later of the two. Of the page this tab was opened with.
 */
function screensBuiltAt(): string | null {
  return document.querySelector('meta[name="btl-built"]')?.getAttribute('content') ?? null
}

function laterOf(one: string | null, other: string | null): string | null {
  return [one, other]
    .filter((moment) => moment !== null)
    .reduce<string | null>((last, moment) => (last === null || Date.parse(moment) > Date.parse(last) ? moment : last), null)
}

function Line({ mark, says, children }: { mark: Mark; says: string; children?: ReactNode }) {
  return (
    <li className="health__line">
      <svg viewBox="0 0 24 24" className={`health__mark health__mark--${mark}`} aria-hidden="true">
        {DRAWN[mark].map((path) => (
          <path key={path} d={path} />
        ))}
      </svg>
      <div className="health__words">
        <b className="health__says">{says}</b>
        {children}
      </div>
    </li>
  )
}

/**
 * HOW THE SYSTEM IS (PDL P21, „Panel ima ... pregled zdravlja sistema i grešaka”; the panel accepted on 27.12.2026).
 *
 * That the portal works is not said, because a portal that does not would not draw this. And what is not known says so, with a
 * mark of its own: a line that could not be found out is never drawn as one that is well.
 */
export function HealthBlock() {
  const { t } = useI18n()
  const health = useSystemHealth()
  const title = t('panelHealth.title')

  /* Opened again in the same visit, it is asked again: how the system was an hour ago is not what this says. */
  useEffect(() => () => clearResourceCache('panel/health'), [])

  return (
    <PanelCard title={title}>
      <Resource state={health} inline label={title}>
        {(is) => (
          <ul className="health">
            <Errors of={is.errors} />
            <Version server={is.builtAt} />
            <Backup which="copy" of={is.copy} />
            <Backup which="proof" of={is.proof} />
            <Disk of={is.disk} />
            <Calendars of={is.calendars} />
          </ul>
        )}
      </Resource>
    </PanelCard>
  )
}

function Errors({ of: errors }: { of: SystemHealth['errors'] }) {
  const { t } = useI18n()

  if (errors.kinds.length === 0) {
    return (
      <Line mark="good" says={t('panelHealth.errors.none')}>
        <small>
          {errors.last === null
            ? t('panelHealth.errors.never')
            : t('panelHealth.errors.lastWas', { when: formatMoment(errors.last) })}
        </small>
      </Line>
    )
  }

  return (
    <Line mark="attention" says={t('panelHealth.errors.some', { count: errors.lastDay })}>
      <small>{t('panelHealth.errors.last', { when: formatMoment(String(errors.last)) })}</small>
      <details className="health__more">
        <summary>{t('panelHealth.errors.show')}</summary>
        <ul className="health__errors">
          {errors.kinds.map(({ at, place, kind, times }) => (
            <li key={`${place} ${kind}`}>
              {formatMoment(at)} <span translate="no">{place}</span>
              {kind !== '' && (
                <>
                  {': '}
                  <span translate="no">{kind}</span>
                </>
              )}
              {times > 1 && ` ${t('panelHealth.errors.times', { count: times })}`}
            </li>
          ))}
        </ul>
      </details>
    </Line>
  )
}

function Version({ server }: { server: string | null }) {
  const { t } = useI18n()
  const built = laterOf(server, screensBuiltAt())

  return built === null ? (
    <Line mark="unknown" says={t('panelHealth.version.unknown')} />
  ) : (
    <Line mark="good" says={t('panelHealth.version.is')}>
      <small>{formatMoment(built)}</small>
    </Line>
  )
}

function Backup({ which, of: record }: { which: 'copy' | 'proof'; of: BackupRecord }) {
  const { t, locale } = useI18n()
  const good = record.good === null ? null : formatMoment(record.good)
  const run = record.run === null ? null : formatMoment(record.run)

  return (
    <Line mark={OF_A_BACKUP[record.state]} says={t(`panelHealth.${which}.${record.state}`)}>
      <small>
        {record.state === 'unknown' && t('panelHealth.noRecord')}
        {record.state === 'good' &&
          (which === 'copy'
            ? t('panelHealth.copy.size', { when: String(good), size: formatNumber(Number(record.bytes) / 1e6, locale) })
            : good)}
        {record.state === 'old' && t(`panelHealth.${which}.oldSince`, { when: String(good) })}
        {record.state === 'failed' &&
          (good === null
            ? t('panelHealth.neverGood', { run: String(run) })
            : t('panelHealth.lastGood', { run: String(run), when: good }))}
      </small>
    </Line>
  )
}

function Disk({ of: disk }: { of: SystemHealth['disk'] }) {
  const { t, locale } = useI18n()
  const gigabytes = (bytes: number | null) => formatNumber(Number(bytes) / 1e9, locale)

  return (
    <Line mark={OF_THE_DISK[disk.state]} says={t(`panelHealth.disk.${disk.state}`)}>
      {disk.state !== 'unknown' && (
        <small>{t('panelHealth.disk.free', { free: gigabytes(disk.free), total: gigabytes(disk.total) })}</small>
      )}
    </Line>
  )
}

function Calendars({ of: calendars }: { of: SystemHealth['calendars'] }) {
  const { t } = useI18n()
  const { offered, linked, failing, broken, lastWritten } = calendars

  if (!offered) {
    return <Line mark="unknown" says={t('panelHealth.google.notOffered')} />
  }

  if (linked + broken === 0) {
    return <Line mark="good" says={t('panelHealth.google.nobody')} />
  }

  const inTrouble = failing + broken > 0

  return (
    <Line mark={inTrouble ? 'attention' : 'good'} says={t(inTrouble ? 'panelHealth.google.stuck' : 'panelHealth.google.written')}>
      <small>
        {[
          t('panelHealth.google.linked', { count: linked }),
          failing > 0 && t('panelHealth.google.failing', { count: failing }),
          broken > 0 && t('panelHealth.google.broken', { count: broken }),
          lastWritten !== null && t('panelHealth.google.last', { when: formatMoment(lastWritten) }),
        ]
          .filter((part) => part !== false)
          .join('; ')}
      </small>
    </Line>
  )
}
