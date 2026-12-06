/**
 * THE TWO IMAGES OF THIS RUN, built from backend/Dockerfile and frontend/Dockerfile as they are, and the id
 * of each written down the moment it is built.
 *
 * <p>On CI the e2e job builds them (with the layer cache of GitHub Actions and the base images from a
 * mirror) and hands the ids over in the file `BTL_E2E_IMAGES` names. On a machine they are built here, with
 * `docker build --iidfile`, under a tag of this run and by a file beside the state that names it for compose. Either way the frontend is built with no build arguments, which is how
 * production builds it and not how QA does (QA passes `VITE_DEV_TOOLS=1`): the suite measures the package
 * that is shipped.
 *
 * <p>The first case asks that the containers answering were made from exactly these ids, so a stack left
 * over from another build, or a tag that pointed somewhere else, is a failure and not a pass.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { E2E, imagesFile, notMeasured, thisRun } from './stack.ts'

export type Images = { backend: string; frontend: string }

const AN_IMAGE_ID = /^sha256:[0-9a-f]{64}$/

function isImages(read: unknown): read is Images {
  return (
    typeof read === 'object' &&
    read !== null &&
    'backend' in read &&
    'frontend' in read &&
    typeof read.backend === 'string' &&
    typeof read.frontend === 'string' &&
    AN_IMAGE_ID.test(read.backend) &&
    AN_IMAGE_ID.test(read.frontend)
  )
}

export function theImages(): Images {
  const given = process.env.BTL_E2E_IMAGES

  if (given !== undefined && given !== '') {
    const read: unknown = JSON.parse(readFileSync(given, 'utf-8'))

    if (!isImages(read)) {
      throw notMeasured(`${given} does not name an image id for both the backend and the frontend`)
    }

    return read
  }

  mkdirSync(join(E2E, '.state'), { recursive: true })

  const built = (service: 'backend' | 'frontend') => {
    const iid = join(E2E, '.state', `${thisRun()}-${service}.iid`)
    const ran = spawnSync(
      'docker',
      ['build', '--tag', `btl-e2e-${service}:${thisRun()}`, '--iidfile', iid, join(E2E, '..', service)],
      { stdio: 'inherit' },
    )

    if (ran.status !== 0) {
      throw notMeasured(`docker build of ${service}/Dockerfile ended with ${String(ran.status)}`)
    }

    return readFileSync(iid, 'utf-8').trim()
  }

  const images = { backend: built('backend'), frontend: built('frontend') }

  if (!isImages(images)) {
    throw notMeasured(`docker build wrote ids that are not image ids: ${JSON.stringify(images)}`)
  }

  /* The tag of a machine is the run's own, and compose.e2e.yml is given it by a file of this run, so a second run
     on the machine builds under another tag and cannot move the image this one is about to start. */
  writeFileSync(
    imagesFile(),
    `services:\n  backend:\n    image: btl-e2e-backend:${thisRun()}\n  frontend:\n    image: btl-e2e-frontend:${thisRun()}\n`,
  )

  return images
}
