import { formatLimit } from '../../i18n/format'
import type { TranslateParams } from '../../i18n/translate'

/**
 * A limit as it stands in a sentence: in whole hours with the word after the figure in its three Serbian forms
 * („24 sata"), and where the limit is no whole number of hours, as a limit is written everywhere (`formatLimit`).
 */
export function limitInWords(limitSeconds: number, t: (key: string, params?: TranslateParams) => string): string {
  const hours = limitSeconds / 3600

  return Number.isInteger(hours) ? t('event.course.hours', { count: hours }) : formatLimit(limitSeconds)
}
