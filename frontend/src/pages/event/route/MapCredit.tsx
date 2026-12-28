import { Sentence } from '../../../i18n/Sentence'
import { useI18n } from '../../../i18n/useI18n'

/** Names, which are no words of the portal. */
const HEIGHTS = 'Copernicus EU-DEM'

/**
 * WHOSE THE MAP IS, readable beside every one of them, always: the terms the picture may be used under (the contract of
 * 27.12.2026). The names are names, the same in every language. On a telephone the second half stands under the map, where
 * one line does not hold both.
 */
export function MapCredit() {
  const { t } = useI18n()

  return (
    <p className="route-map__credit">
      <span>
        © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
      </span>
      <span>
        <Sentence text={t('event.route.heights')} slot="source">
          <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">{HEIGHTS}</a>
        </Sentence>
      </span>
    </p>
  )
}
