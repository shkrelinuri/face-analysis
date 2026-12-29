import { BODY_SHARE } from '../face/body'
import { DEFINITIONS, SOURCES } from '../face/measure'
import { FEATURE_SHARE, PILLARS, VIEW_SHARE } from '../face/pillars'
import { accountsOn } from '../account/account'

const shareOf = Object.fromEntries(PILLARS.map(({ id, share }) => [id, share]))

export function Method({ onStart }: { onStart: () => void }) {
  return (
    <article className="page method">
      <h1>How it scores</h1>
      <p className="lead">Every number in your report comes from points on your photos and averages from published studies. Here is each step.</p>
      <div className="columns">
        <div>
          <h2>The scale</h2>
          <p>Every pillar goes from 0 to 10, and 5 is the average person. About two thirds of people land between 3.8 and 6.2 on a pillar. The overall score puts four pillars together, so it moves less: 6 is already higher than about 9 in 10 people.</p>
          <h2>Before anything is measured</h2>
          <p>The face model also reads how deep each point lies. With that, a head that leans forward or back is leveled first, and the stretch of a close selfie is taken out when the camera distance is known. Many phones write it into the photo, and you can also choose it yourself. On a 3D head seen from known positions, this cut the error of a 15° tilt by about a third and that of a photo from 40 cm by almost half. Symmetry is measured after turning the face straight.</p>
          <h2>Harmony, {shareOf.harmony}%</h2>
          <p>Each measurement is compared with the average of a study. The averages are first adjusted for photos, because a point on a photo is not quite what a caliper measures. At the average a value matches 100%, one standard deviation away 78%, two 37%, and nothing goes below 21%, so one misplaced point can't ruin a category. A jaw that is sharper than average costs only half, because it is no flaw. The skull counts half in the side photo, because hair hides it. The categories count the same inside a photo. The front photo counts {VIEW_SHARE.front}% and the side {VIEW_SHARE.side}%, because people mostly see a face from the front.</p>
          <p>Studies find that faces closer to the average <a href="https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11828934/">tend to be rated as more attractive</a>, which is why harmony counts most.</p>
          <h2>Features, {shareOf.features}%</h2>
          <p>Spots on the skin count {FEATURE_SHARE.skin}%, hair {FEATURE_SHARE.hair}% and symmetry {FEATURE_SHARE.symmetry}%. Only small round spots count, so beard hair, lines, glasses and shadows are left out. Hair is read on the Norwood scale and only for men. No study gives an average for these from a photo, so the scale was set on about 30 test photos.</p>
          <h2>Angularity, {shareOf.angularity}%</h2>
          <p>Jaw width, jaw angle, face height to jaw width, chin projection and the line under the chin. For women the two width values are left out.</p>
          <h2>Dimorphism, {shareOf.dimorphism}%</h2>
          <p>Uses the measurements where adult men and women differ clearly in the studies, such as the neck, the jaw and the size of the face next to the skull. The bigger the difference, the more it counts. A <a href="https://doi.org/10.1146/annurev.psych.57.102904.190208">review of the research</a> found that typical male and female features are attractive in general. The link is weaker and less agreed on than the one with averageness, so this pillar counts least.</p>
          <h2>The overall score</h2>
          <p>The pillars are multiplied together by their weight instead of added up, so one weak pillar pulls more than one strong pillar lifts. The weights were chosen for this app.</p>
          <h2>Men and women</h2>
          <p>Men and women are compared with their own averages. An average man's jaw angle is about 122° and an average woman's about 126°, and the nose and lip angles differ too. What counts as strong or soft in Dimorphism is turned around for women.</p>
          <h2>Height and build</h2>
          <p>Optional, and they never change the face score. The combined score counts the face {BODY_SHARE.male.face}% for men and {BODY_SHARE.female.face}% for women, because <a href="https://doi.org/10.1016/j.evolhumbehav.2009.06.005">a study with photos of whole people</a> found that the face says most. Taller men are preferred up to a point, and for women height hardly matters. A healthy weight range all gets the same best score. Below the healthy range nothing is scored.</p>
        </div>
        <div>
          <h2>Where the averages come from</h2>
          <ul className="sources">{Object.entries(SOURCES).map(([id, source]) => <li key={id}><a href={source.url}>{source.label}</a><span>used for {DEFINITIONS.filter((item) => item.source === id).length}</span></li>)}</ul>
          <h2>What a score can't tell you</h2>
          <p>No formula predicts how attractive one person is. Expression, style, voice and character are not in a photo, and many attractive faces are far from average.</p>
          <p>The adjustment for photos was set on only 22 front and 3 side photos of real people, so the scale can still be off, most of all from the side. The share of people below your score is a rough estimate from that, not a count of real users. Some studies were small, and normal proportions differ between populations, so a lower score can simply mean a different background or a different camera. No background gets extra points or loses any.</p>
          <h2 id="privacy">What happens to your photos</h2>
          <p>They are measured inside this page, by your own phone or computer. This tab remembers them, so a refresh does not lose them, and Use new photos clears them.{accountsOn && ' They are uploaded in two cases: when a report is saved to your profile with photos, where only your account can open them, and when you send in a celebrity, where the owner of the site checks them.'}</p>
          <button type="button" className="primary big" onClick={onStart}>Measure my face</button>
        </div>
      </div>
    </article>
  )
}
