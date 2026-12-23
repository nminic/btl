import { PictureWithItsCircle } from '../../components/CropChooser'
import { formatNumericDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { GroupReviewWindow, type OfItsPicture } from './GroupReview'
import { approvedOf, saysItIsStale, type NonEmpty } from './groupReviewRules'
import { approvalOfAProfile, PROFILE_TASKS, type ProfileReviewTask, type ScopeOfProfiles } from './groupReviewProfiles'
import { KEY } from './runDecision'
import { photoPath } from './verificationWrites'

/**
 * THE GROUP REVIEW OF „TAKMIČARI” (the plan `grupni-pregled-plan-v1.html`, „Šta ulazi”): a biography shows its whole text, and a
 * photograph the picture „kao isečak sa zatamnjenim ostatkom, a ostatak se nazire” (owner, 27.09.2026). The window is the one
 * of „Događaji” (`GroupReviewWindow`); what may go into it is `groupReviewProfiles.ts`.
 *
 * <p>An item is named by the member and his number, never by the name alone: two members may be of one name, and one member may
 * have two items.
 */
export function GroupReviewOfCompetitors({
  scope,
  arrived,
  onMoved,
  onClose,
}: {
  scope: { fit: NonEmpty<ProfileReviewTask>; barred: ScopeOfProfiles['barred'] }
  arrived: number
  /** Called once after a sending that moved the work list, or learned that it had moved. */
  onMoved: () => void
  onClose: () => void
}) {
  const { t } = useI18n()

  return (
    <GroupReviewWindow
      scope={{ fit: scope.fit, barred: scope.barred.map(({ task, why }) => ({ task, why: t(why) })) }}
      arrived={arrived}
      onClose={onClose}
      screen={{
        title: t('rosterScreen.title'),
        close: t('rosterScreen.close'),
        kinds: PROFILE_TASKS,
        kindName: (kind) => t(`rosterScreen.kind.${kind}`),
        subjectOf: ({ item }) => item.memberNumber,
        whose: ({ item }) => item.memberNumber,
        pictureWhy: { failed: t('groupReview.barredWhy.photoFailed'), late: t('groupReview.barredWhy.photoLate'), unsent: t('groupReview.photoUnavailable') },
        noteOf: (kind) => (kind === 'photo' ? t('groupReview.circleNote') : null),
        sentBy: ({ item }) => t('rosterScreen.sentBy', { who: item.who, number: item.memberNumber, day: formatNumericDate(item.date) }),
        facts: (task, picture) => (
          <div className="group-review__facts">
            {task.kind === 'bio' ? <p className="pending__body">{task.item.body}</p> : <PhotoFacts task={task} {...picture} />}
          </div>
        ),
        approval: approvalOfAProfile,
        forget: (sent) => {
          if (approvedOf(sent).length > 0 || saysItIsStale(sent)) {
            onMoved()
          }
        },
      }}
    />
  )
}

/**
 * THE PHOTOGRAPH WHOLE, with the circle lit and the rest dimmed, as the window of one item draws it and by the same component
 * (`PictureWithItsCircle`), without the hand that moves the circle. Small, beside the name of its member, so that a group holds
 * several (owner, 22.12.2026, chosen between the outcomes offered: „Više manjih, visine 120 px”); S and a press open it whole, as
 * a proof on „Događaji”. The place it stands in is of one height before the picture arrives and after, whatever its shape, so the
 * groups are not laid out again under the hand. What is true of every circle is said once, over the group (`noteOf`).
 */
function PhotoFacts({ task, broken, onPicture }: { task: Extract<ProfileReviewTask, { kind: 'photo' }> } & OfItsPicture) {
  const { t } = useI18n()
  const { item, photoId } = task
  const address = photoPath(item.id, photoId)

  return (
    <div className="group-review__photo">
      <div className="group-review__photo-place">
        {broken ? (
          <span className="group-review__no-picture">{t('groupReview.photoUnavailable')}</span>
        ) : (
          <a className="group-review__photo-whole" href={address} target="_blank" rel="noopener" data-key={KEY.picture.toLowerCase()}>
            <PictureWithItsCircle
              picture={address}
              crop={item.crop}
              alt={t('groupReview.photoAlt', { who: item.who })}
              tallest="var(--group-photo-tallest)"
              onLoaded={() => onPicture(item.id, photoId, 'loaded')}
              onFailed={() => onPicture(item.id, photoId, 'failed')}
            />
          </a>
        )}
      </div>
    </div>
  )
}
