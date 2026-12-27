import { useSyncExternalStore } from 'react'
import type { Stage } from './stage'

/** One word of the map as it stands now. What is read has to be the same thing while it has not changed, so it is a
 *  number, a word or something the stage itself holds, and never a list made on the way. */
export const useStage = <T>(stage: Stage, read: (stage: Stage) => T): T =>
  useSyncExternalStore(stage.subscribe, () => read(stage))
