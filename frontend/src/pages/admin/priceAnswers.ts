import { isFlag, isListOf, isNullOr, isNumber, isRecordOf, isText, type Is } from '../../data/shape'
import type { PriceChange, PriceStanding } from '../../data/types'

/**
 * WHAT THE ROUTES OF THE PRICE LIST ANSWER THE ADMINISTRATION (`PriceEffectApi`), narrowed before a window draws it. A
 * window sends the price it shows back as the one it was looking at, so an answer that is not one is never shown.
 */
const isWritten = isRecordOf({ key: isText, label: isText, eur: isNumber, rsd: isNullOr(isNumber) })

const isChange: Is<PriceChange> = isRecordOf({ changedAt: isText, changedBy: isText, before: isWritten, after: isWritten })

const isMembers = isRecordOf({ owing: isNumber, codePrepared: isNumber, nothingToTransfer: isNumber })

export const isListOfChanges = isListOf(isChange)

export const isPriceStanding: Is<PriceStanding> = isRecordOf({
  countedAt: isText,
  seasonOnSale: isNumber,
  nextPeriod: isRecordOf({ key: isText, startsOn: isText }),
  rows: isListOf(
    isRecordOf({
      key: isText,
      label: isText,
      kind: isText,
      from: isNullOr(isText),
      to: isNullOr(isText),
      eur: isNumber,
      rsd: isNullOr(isNumber),
      ranking: isNullOr(isFlag),
      inSaleNow: isFlag,
      startsOn: isNullOr(isText),
      startsForSeason: isNullOr(isNumber),
      locked: isFlag,
      lockMovesOn: isNullOr(isText),
      alsoMovesSeason: isNullOr(isNumber),
      inDinars: isMembers,
      inEuro: isMembers,
      recorded: isNumber,
      lastChange: isNullOr(isChange),
    }),
  ),
})
