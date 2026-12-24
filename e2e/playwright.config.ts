/**
 * THE E2E SUITE: a real Chrome, the real server and a real database together (ADL A33, 05.12.2026), one day
 * of the suite per run (`BTL_E2E_DAY`), one stack per day. This is a package of its own and not the
 * geometry's: `frontend/playwright.config.ts` stays as A63 left it.
 *
 * <p>Two projects, and the second runs after the first: the cases that measure the stack, and then the one
 * case that stops it and asks that the check every case makes first now throws `NOT MEASURED`.
 *
 * <p>The report the job's verdict reads is the JSON one (`test-results/report.json`), never the exit code
 * through a pipe: `support/verdict.ts` says what counts as measured.
 */
import { defineConfig, type ReporterDescription } from '@playwright/test'

const reporter: ReporterDescription[] = [['list'], ['json', { outputFile: 'test-results/report.json' }]]

if (process.env.CI) {
  reporter.push(['github'])
}

export default defineConfig({
  testDir: '.',
  testMatch: '*.e2e.ts',
  outputDir: './test-results/artifacts',
  globalSetup: './support/globalSetup.ts',
  globalTeardown: './support/globalTeardown.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 120_000,
  reporter,
  use: {
    channel: 'chrome',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'off',
  },
  projects: [
    { name: 'the-stack', testMatch: 'stack.e2e.ts', teardown: 'the-stack-gone' },
    { name: 'the-public', testMatch: ['public.e2e.ts', 'ears.e2e.ts', 'preview.e2e.ts', 'unknown.e2e.ts'], dependencies: ['the-stack'] },
    { name: 'the-account', testMatch: ['signIn.e2e.ts', 'registration.e2e.ts', 'readers.e2e.ts', 'doors.e2e.ts'], dependencies: ['the-stack'] },
    { name: 'the-league', testMatch: ['results.e2e.ts', 'events.e2e.ts'], dependencies: ['the-stack'] },
    { name: 'the-profile', testMatch: ['profile.e2e.ts', 'members.e2e.ts'], dependencies: ['the-stack'] },
    { name: 'the-fee', testMatch: 'fee.e2e.ts', dependencies: ['the-stack'] },
    /* The smoke of QA, `deploy/dim-qa.sh` run unchanged over this run's nginx (ADL A39, phase 4): it only reads, and reads nothing the others write. */
    { name: 'the-dim', testMatch: 'dim.e2e.ts', dependencies: ['the-stack'] },
    /* T1, T2, M1 and P4: the teams, the inbox and the privacy of a profile, each case with members of its own. */
    { name: 'the-teams', testMatch: ['teams.e2e.ts', 'inbox.e2e.ts', 'privacy.e2e.ts'], dependencies: ['the-stack'] },
    /* A2 and N2: the moderators and their rights, and the referral, whose reward is a row of the price list C5 changes. */
    { name: 'the-moderators', testMatch: ['moderators.e2e.ts', 'referral.e2e.ts'], dependencies: ['the-stack'] },
    /* N12, D8 and E5: what cannot be undone, each case deleting only records of its own (`deletion.e2e.ts`). */
    { name: 'the-deletion', testMatch: 'deletion.e2e.ts', dependencies: ['the-stack'] },
    /* T3, T4, A4 and A5: the administration of teams and leagues and the editor of text, each case with records of its own. */
    { name: 'the-administration', testMatch: ['teamEdits.e2e.ts', 'leagues.e2e.ts', 'editor.e2e.ts'], dependencies: ['the-stack'] },
    /* A6 publishes new words of the terms of use, which the public cases and the smoke of QA read, so it runs after both. */
    { name: 'the-pages', testMatch: 'pages.e2e.ts', dependencies: ['the-stack', 'the-public', 'the-dim'] },
    /* P7, C4, R8 and T6: the journey, on a stack of its own whose server is restarted at later moments over one database
       (`support/journey.ts`). It reads nothing of the run's stack, so it depends on no project. */
    { name: 'the-journey', testMatch: 'journey.e2e.ts' },
    /* P6: a tab over one release of the portal and the next release brought up under it, on a stack of its own whose
       frontend is made again over the same origin (`support/release.ts`). It reads nothing of the run's stack. */
    { name: 'the-release', testMatch: 'release.e2e.ts' },
    /* C5 changes the price in force, which every project above reads or pays, so it runs after all of them
       (`pricing.e2e.ts`). */
    {
      name: 'the-price',
      testMatch: 'pricing.e2e.ts',
      dependencies: ['the-stack', 'the-public', 'the-account', 'the-league', 'the-profile', 'the-fee', 'the-teams', 'the-moderators', 'the-deletion', 'the-administration', 'the-pages'],
    },
    /* THE CASE THAT STOPS THE STACK IS THE TEARDOWN OF THE ONE THAT MEASURES IT, and not a project that depends on all the
       others (PENDING, PR 884, low): a project whose dependency failed is SKIPPED, so one failing public case used to
       leave „a stopped stack is NOT MEASURED" unmeasured in that run, and the verdict could not say so. Playwright runs the
       teardown of a project after every project that depends on it, whether they passed or not. */
    { name: 'the-stack-gone', testMatch: 'stackGone.e2e.ts' },
  ],
})
