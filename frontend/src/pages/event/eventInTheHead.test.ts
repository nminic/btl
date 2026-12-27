import { describe, expect, it } from 'vitest'
import type { BtlEvent, Race } from '../../data/types'
import en from '../../i18n/en.json'
import sr from '../../i18n/sr.json'
import { translate, type TranslateParams } from '../../i18n/translate'
import cases from './eventInTheHead.cases.json'
import { eventInTheHead } from './eventInTheHead'

/**
 * What the browser says of an event, out of the cases the server is held to as well (`WhatAnEventSaysTest`): the two write
 * the same head of the same page, one before the other, so a word that differs is a title that changes while it is read.
 */
describe('the title and the description of an event', () => {
  const serbian = (key: string, params?: TranslateParams) => translate(sr, 'sr', key, params)
  const english = (key: string, params?: TranslateParams) => translate(en, 'en', key, params)
  /* Read as the browser reads an answer of the server: out of JSON. */
  const event = (one: (typeof cases)[number]): BtlEvent => JSON.parse(JSON.stringify({ ...one.event, id: 1 }))
  /* A race of another event stands before this one's, so the reading of whose race it is is measured in every case. */
  const races = (one: (typeof cases)[number]): Race[] =>
    JSON.parse(
      JSON.stringify([
        { eventId: 2, date: '2031-01-01', kind: 'length', distanceKm: 777, limitSeconds: 0, startTime: '03:00', cutoffSeconds: 9 },
        ...one.event.races.map((race) => ({ ...race, eventId: 1 })),
      ]),
    )

  it.each(cases.map((one) => [one.what, one] as const))('%s', (_what, one) => {
    expect(eventInTheHead(event(one), races(one), serbian, 'sr')).toEqual({ ...one.sr, whole: true })
    expect(eventInTheHead(event(one), races(one), english, 'en')).toEqual({ ...one.en, whole: true })
  })

  /* As the server reads it: an event that holds no races is on the day it carries itself, whatever is written under it. */
  it('reads a training off its own day and never off a race left under it', () => {
    const training = cases.filter((one) => one.what === 'a training with an hour')
    const left: Race[] = JSON.parse('[{ "eventId": 1, "date": "2027-04-17" }]')

    expect(training.map((one) => eventInTheHead(event(one), left, serbian, 'sr').description)).toEqual(['Beograd, 3. mart 2027.'])
  })
})
