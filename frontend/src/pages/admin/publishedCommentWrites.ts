import type { EventComment } from '../../data/types'
import { theCommentsHaveChanged } from '../../data/useResource'
import { askTheServer, type Answer } from '../account/askTheServer'
import { saysNothing } from '../event/commentWrites'

/**
 * THE ADMINISTRATION TAKES A PUBLISHED COMMENT DOWN (`CommentsByTheLeagueApi`, `DELETE /api/events/{id}/comments/{c}`;
 * PDL „Događaji faza 3 (komentari)”, (a): „briše ceo zapis, i ocene i tekst”).
 *
 * <p>The event in the address is the comment's OWN, which for a comment carried over from an earlier edition is that
 * edition and not the event whose window it was read in: under any other event the server answers that the comment is
 * not there and deletes nothing.
 *
 * <p><b>A 404 is read as the member's own deletion reads it</b> (`event/commentWrites.ts`, `saysNothing`): the comment
 * was taken back or replaced while the window stood, so nothing is said and the comments are read again, which draws
 * what the server has. Every other answer is said in the window. The queue is not dropped: what waits is not touched.
 */
export async function thePublishedCommentDeleted(comment: EventComment): Promise<Answer> {
  const answer = await askTheServer(
    `/api/events/${String(comment.eventId)}/comments/${String(comment.id)}`,
    {},
    'DELETE',
  )

  if (saysNothing(answer)) {
    theCommentsHaveChanged()
  }

  return answer
}
