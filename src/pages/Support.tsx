import type { ReactNode } from 'react'
import { accountsOn } from '../account/account'

const ADDRESS = 'nurishkreli5@gmail.com'
const mail = (subject: string) => `mailto:${ADDRESS}?subject=${encodeURIComponent(`FaceScore: ${subject}`)}`

const QUESTIONS: [string, ReactNode][] = [
  ['No face is found in my photo', 'Use a photo where the whole face is visible and nothing covers it, such as sunglasses or a hand. If the face is small, crop the photo first. A photo with more than one person does not work.'],
  ['My score looks wrong', 'Most of the time a point is in the wrong place. Open your report, choose Edit the points, and check the hairline, the neck, the jaw corners and the skull. The report tells you when one point changes a lot. Then look at the photo: a selfie from close up, a lowered chin or a smile changes the measurements.'],
  ['I get a different score with another photo', 'That is normal for a few tenths of a point. For photos you can compare, stand 2 meters away, keep the camera at eye level, use the same light and keep your lips closed.'],
  ['What is a good score?', '5 is the average person. Overall, 6 is about the top 35% of people, 7 the top 15% and 8 the top 4%. The score measures proportions. It is not a vote on how attractive you are.'],
  ['How does the overall score come from the four pillars?', 'It is their average, by how much each one counts, so it always lies between your lowest and your highest pillar. Top 10% next to it says how many people get that far overall. That is rarer than the same number in a single pillar.'],
  ['Why did my old score change?', 'The overall score is now the average of the four pillars, and harmony the average of front and side. Features, Angularity and Dimorphism now rate each part or area on its own, and the side photo has seven more points. Saved reports are scored again with the new averages, so they still compare. The new side points, the neck, the temples and the ears are only measured when you add the photos again.'],
  ['What does the background option do?', 'It is optional. A few averages, such as the width of the nose, differ between backgrounds, and those move halfway toward the one you pick. Everything else stays the same, and no background gets extra points.'],
  ['Can other people see my photos?', accountsOn ? 'No. They are measured on your own device. Without an account they are not uploaded, unless you suggest a celebrity yourself. When you are signed in, the report is saved to your profile with both photos, and only you can open it. You can change that under Settings in your profile, or untick the box before you start.' : 'No. They are measured on your own device and never uploaded.'],
  ['Why does the comparison leave out height?', 'Height and build count for both people or for neither, so the comparison is fair. Add your height at the end of the report. If the celebrity has no height, only the faces are compared.'],
  ...(accountsOn ? [['How do I add a celebrity?', 'Measure them with a front and a side photo and press Suggest a celeb at the end of the report. You don\'t need an account. The report waits until it is checked, and then shows up under Celebs.'] as [string, ReactNode]] : []),
  ['I refreshed the page. Is my work gone?', 'No. Your photos and points stay in this browser tab, so a refresh brings you back to the same step. Choose Use new photos under the report to clear them. After you close the tab they can\'t be opened again.'],
  ...(accountsOn ? [['How do I delete my reports or my account?', 'Open your profile. Every report has a Delete button, and Settings has the button to delete the whole account. Both also delete the photos.'] as [string, ReactNode]] : []),
  ['The page is slow or stuck on Finding the points', 'The first photo takes longest, because the face model has to download, about 7 MB. If it does not finish, refresh the page or try a current version of Chrome, Edge or Safari.'],
]

export function Support({ onMethod }: { onMethod: () => void }) {
  return (
    <section className="page support">
      <h1>Support</h1>
      <p className="lead">Answers to common problems. If yours is not here, write to me.</p>
      <div className="support-body">
        <div className="answers">{QUESTIONS.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
        <aside>
          <h2>Write to me</h2>
          <p>Tell me what happened, and which phone or computer you use. You don't need to send your photo.</p>
          <a className="primary" href={mail('question')}>Send an email</a>
          <p className="address">{ADDRESS}</p>
          <ul>
            <li><a href={mail('something does not work')}>Report a problem</a></li>
            <li><a href={mail('idea')}>Suggest an idea</a></li>
            <li><a href={mail('remove me from Celebs')}>Ask to be removed from Celebs</a></li>
            <li><button type="button" className="text" onClick={onMethod}>See how the score is made</button></li>
          </ul>
        </aside>
      </div>
    </section>
  )
}
