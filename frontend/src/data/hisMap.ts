import { useResource, type ResourceState } from './useResource'

/** A place he ran in or plans to. The `id` only joins it to the races of the same answer: it is below nought for a town an
 *  event names by hand. The English name is there only where it differs. */
export type MapPlace = {
  id: number
  name: string
  englishName: string | null
  country: string
  latitude: number
  longitude: number
}

/** Where one thing stands. No place means that only the country is known. */
type Somewhere = { place: number | null; country: string }

/** `GET /api/competitors/{memberNumber}/map`. A run is named by the key of the result and a planned race by the key of the
 *  race, and everything else about the two the profile already holds. */
export type HisMap = {
  places: MapPlace[]
  races: (Somewhere & { result: number })[]
  planned: (Somewhere & { race: number })[]
}

/**
 * WHERE ONE MEMBER RAN AND WHERE HE PLANS TO (owner, 28.12.2026, PDL „Mapa trka"). The server decides who is told what:
 * the planned ones only to who may see them, and nothing of a hidden profile. Dropped with the results, the races, the
 * events and who is going, which it is put together out of (`client.ts`, `GO_WITH`).
 */
export const useHisMap = (memberNumber: string): ResourceState<HisMap> =>
  useResource<HisMap>('map', { member: memberNumber })
