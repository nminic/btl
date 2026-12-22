import { describe, expect, it } from 'vitest'
import { WHOLE } from '../../components/crop'
import type { PendingItem, RosterRow, RosterTask, RosterTaskKind } from '../../data/types'
import { must } from '../../test/at'
import servedRoster from '../../test/mock/roster.json'
import { approvalOfAProfile, profilesInView, scopeOfProfiles, type ProfileTaskKind } from './groupReviewProfiles'

/**
 * WHAT GOES INTO THE GROUP REVIEW OF „TAKMIČARI”, and what each item sends. Every axis in both its states: a row the queue
 * holds the item of and one it does not, an item whose row says it waits and one whose row does not, a member with both kinds
 * and one with one, a kind chosen and one that is not, a picture with a key and one with none.
 */

const CROP = { x: 0.25, y: 0.75, size: 0.5 }

const ITEM: PendingItem = {
  id: '',
  queue: 'profiles',
  date: '',
  memberNumber: '',
  who: '',
  subject: '',
  body: '',
  email: '',
  city: '',
  country: '',
  subjectId: '',
  rating: { organisation: 0, value: 0, ambience: 0 },
  kind: '',
  picture: '',
  photoId: null,
  crop: WHOLE,
  link: '',
  currentDate: '',
  proposedDate: '',
}

const item = (id: string, date: string, memberNumber: string, kind: ProfileTaskKind, photoId: number | null = null): PendingItem => ({
  ...ITEM,
  id,
  date,
  memberNumber,
  kind,
  photoId,
  who: `Član ${memberNumber}`,
  body: kind === 'bio' ? `Reči ${id}` : 'slika.jpg',
  crop: kind === 'bio' ? WHOLE : CROP,
})

const TEMPLATE: RosterRow = JSON.parse(JSON.stringify(must(servedRoster.competitors[3], 'a row of the sample')))
const task = (kind: RosterTaskKind): RosterTask => ({ kind, since: '2026-12-01' })
const row = (memberNumber: string | undefined, ...kinds: RosterTaskKind[]): RosterRow => ({ ...TEMPLATE, memberNumber, tasks: kinds.map(task) })
const BOTH: ReadonlySet<RosterTaskKind> = new Set<RosterTaskKind>(['payment', 'bio', 'photo', 'unconfirmed', 'reminder'])
const ids = (tasks: readonly { item: PendingItem }[]) => tasks.map((one) => one.item.id)

describe('what of the work list the review holds', () => {
  const HIS_BIO = item('1', '2026-12-05', '000030', 'bio')
  const HIS_PHOTO = item('2', '2026-12-02', '000030', 'photo', 7)
  const HER_BIO = item('3', '2026-12-04', '000019', 'bio')

  it('is both items of one member and the one of another, each by his own number', () => {
    const tasks = profilesInView([row('000019', 'bio'), row('000030', 'bio', 'photo')], [HIS_BIO, HIS_PHOTO, HER_BIO], BOTH)

    expect(tasks.map((one) => [one.kind, one.item.id, one.item.memberNumber])).toEqual([
      ['bio', '3', '000019'],
      ['bio', '1', '000030'],
      ['photo', '2', '000030'],
    ])
  })

  it('is only what both readings hold: not a row whose item the queue has not, nor an item whose row says nothing waits', () => {
    expect(profilesInView([row('000030', 'bio', 'photo')], [HIS_BIO, HER_BIO], BOTH)).toEqual([{ kind: 'bio', item: HIS_BIO }])
    expect(profilesInView([row('000030', 'photo')], [HIS_BIO, HIS_PHOTO], BOTH)).toEqual([{ kind: 'photo', item: HIS_PHOTO }])
    expect(profilesInView([row('000030', 'payment'), row('000019')], [HIS_BIO, HER_BIO], BOTH)).toEqual([])
  })

  it('takes in a kind only where it is chosen, of a row that stands by another', () => {
    const rows = [row('000030', 'payment', 'bio', 'photo')]

    expect(ids(profilesInView(rows, [HIS_BIO, HIS_PHOTO], new Set<RosterTaskKind>(['payment', 'photo'])))).toEqual(['2'])
    expect(ids(profilesInView(rows, [HIS_BIO, HIS_PHOTO], new Set<RosterTaskKind>(['payment'])))).toEqual([])
  })

  it('never takes an item of nobody for the one of a man with no number', () => {
    expect(profilesInView([row(undefined, 'bio')], [item('9', '2026-12-01', '', 'bio')], BOTH)).toEqual([])
  })
})

describe('the scope', () => {
  it('is the biographies and then the photographs, the oldest first within each, whatever the order of the rows', () => {
    const scope = scopeOfProfiles([
      { kind: 'photo', item: item('10', '2026-12-01', '000030', 'photo', 7) },
      { kind: 'bio', item: item('11', '2026-12-09', '000030', 'bio') },
      { kind: 'photo', item: item('9', '2026-12-01', '000019', 'photo', 8) },
      { kind: 'bio', item: item('12', '2026-12-03', '000019', 'bio') },
    ])

    expect(ids(scope.fit)).toEqual(['12', '11', '9', '10'])
    expect(scope.barred).toEqual([])
  })

  it('holds back a photograph whose picture has no key, and says why', () => {
    const none = item('5', '2026-12-01', '000003', 'photo')
    const scope = scopeOfProfiles([{ kind: 'photo', item: none }])

    expect(scope).toEqual({ fit: [], barred: [{ task: { kind: 'photo', item: none }, why: 'groupReview.barredWhy.pictureFailed' }] })
  })
})

describe('what an item sends', () => {
  it('is the words of a biography as they were read', () => {
    expect(approvalOfAProfile({ kind: 'bio', item: item('1', '2026-12-05', '000030', 'bio') })).toEqual({ approved: true, reason: '', seenText: 'Reči 1' })
  })

  it('is the key and the circle of a photograph, and never a circle moved', () => {
    expect(approvalOfAProfile({ kind: 'photo', item: item('2', '2026-12-02', '000030', 'photo', 7), photoId: 7 })).toEqual({
      approved: true,
      reason: '',
      seenPhotoId: 7,
      seenCrop: CROP,
    })
  })
})
