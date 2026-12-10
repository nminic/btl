/**
 * EVERY SOURCE OF THE SUITE, read off the disk and not named by hand, for the guards that ask a question of all of them
 * (`answers.test.ts`, `oneHome.test.ts`): every `.ts` under `e2e/`, the cases of the root and the helpers of `support/`
 * alike (PENDING, PR 902, medium 1: the guard read the root's `*.e2e.ts` only, and five helpers of `support/` carried
 * messages it never saw). What is not the suite's own is left out: `node_modules`, and what a run writes (`test-results`
 * and every folder whose name starts with a dot, `.state` among them).
 *
 * <p>Its floor is git's own list (`theSourcesGitKeeps`): a source git keeps that this walk does not read fails the guards.
 */
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { E2E } from './stack.ts'

export type Source = { file: string; text: string }

const NOT_THE_SUITES = new Set(['node_modules', 'test-results'])

/** Every `.ts` under `e2e/`, by its path from `e2e/` written with `/`, and its text. */
export function everySourceOfTheSuite(): Source[] {
  const found: Source[] = []
  const walk = (folder: string): void => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const at = join(folder, entry.name)

      if (entry.isDirectory() && !entry.name.startsWith('.') && !NOT_THE_SUITES.has(entry.name)) {
        walk(at)
      } else if (entry.isFile() && entry.name.endsWith('.ts')) {
        found.push({ file: relative(E2E, at).split(sep).join('/'), text: readFileSync(at, 'utf-8') })
      }
    }
  }

  walk(E2E)

  return found.sort((a, b) => a.file.localeCompare(b.file))
}

/** Every `.ts` git keeps under `e2e/`, by its path from `e2e/`: the floor of {@link everySourceOfTheSuite}. */
export function theSourcesGitKeeps(): string[] {
  const asked = spawnSync('git', ['ls-files', '--', '*.ts'], { cwd: E2E, encoding: 'utf-8' })

  if (asked.status !== 0) {
    throw new Error(`git ls-files answered ${String(asked.status)}: ${asked.stderr}`)
  }

  return asked.stdout.split(/\r?\n/).filter((one) => one !== '')
}
