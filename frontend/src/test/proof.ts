import { screen } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'

/** The name of the box behind each of the three buttons of the proof (`forms/ProofFields.tsx`). */
const BOX = { Link: /^Link ka zvaničnim/, Slika: /^Slika kao dokaz/, Komentar: /^Komentar/ } as const

/**
 * The box of one kind of proof, opened first where it is closed: a member presses „Link", „Slika" or „Komentar" and only
 * then has somewhere to put it (the draft of 30.12.2026).
 */
export async function proofBox(user: UserEvent, kind: keyof typeof BOX): Promise<HTMLElement> {
  const button = await screen.findByRole('button', { name: kind })

  if (button.getAttribute('aria-expanded') === 'false') {
    await user.click(button)
  }

  return screen.getByLabelText(BOX[kind])
}
