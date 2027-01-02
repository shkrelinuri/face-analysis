import { BODY_SHARE } from '../face/body'
import { DIFFERENT } from '../face/averages'
import { DEFINITIONS, SOURCES, STUDIES } from '../face/measure'
import { AREAS, EDGES, FEATURE_SHARE, SHARES, VIEW_SHARE, type Pillar } from '../face/pillars'
import { accountsOn } from '../account/account'

const SCORED = DEFINITIONS.filter(({ norm }) => norm).length
const weight = (id: Pillar) => (SHARES.male[id] === SHARES.female[id] ? `${SHARES.male[id]}%` : `${SHARES.male[id]}% for men, ${SHARES.female[id]}% for women`)

export function Method({ onStart }: { onStart: () => void }) {
  return (
    <article className="page method">
      <h1>How it scores</h1>
      <p className="lead">Every number in your report comes from points on your photos and the averages of real faces. Here is each step.</p>
      <div className="columns">
        <div>
          <h2>The scale</h2>
          <p>Every pillar goes from 0 to 10, and 5 is the average person. Past 8.5 and below 1.5 the steps get smaller, so each point is harder to reach than the one before, and the scale ends at 9.6 and 0.4, because no face is flawless. Above 7 are between 15 and 45 of 100 people, depending on the pillar. Clear skin is common, and very typical features are rarer.</p>
          <p>The overall score is the average of the four pillars. Few people are strong in all of them, so it stays closer to 5: 95 of 100 people are between 3 and 7.5. 6 is about the top 35%, 7 the top 9%, 8 about 1 in 300 and 8.5 about 1 in 2,500. Close to 9 is about 1 in 20,000, so in practice the scale runs from 1 to 9. The rare end is an estimate from mixing the faces behind the averages, not a count of people.</p>
          <p>A face where every measurement is exactly average is not a 5. Almost nobody has that, and it is seen as attractive, so it lands between 6 and 7.</p>
          <h2>Before anything is measured</h2>
          <p>The face model also reads how deep each point lies. With that, a head that leans forward or back is leveled first, and the stretch of a close selfie is taken out when the camera distance is known. Many phones write it into the photo, and you can also choose it yourself. On a 3D head seen from known positions, this cut the error of a 15° tilt by about a third and that of a photo from 40 cm by almost half. Symmetry is measured after turning the face straight.</p>
          <h2>Harmony, {weight('harmony')}</h2>
          <p>Each measurement is compared with the average of real faces. FaceScore read those faces with the same points and corrections as your photos, so what the point finder does a little wrong is in the average too and cancels out. At the average a value matches 100%, one standard deviation away 78%, two 37%, and nothing goes below 30%. A sharper jaw, or something clearly typical for a man or a woman, costs only half, because it is no flaw. The skull counts half, because hair hides it. Front and side each get their own score from their parts, such as the eyes, the nose or the profile. Harmony is the average of the two: the front counts {VIEW_SHARE.front}% and the side {VIEW_SHARE.side}%.</p>
          <h2>When a point is wrong</h2>
          <p>One point can be part of six measurements, so one mistake used to look like six flaws. Now each photo is also scored without each point, and a single point or a single measurement can only cost a little. When one point changes the result a lot, you are asked to check it before you see the score. When the nose looks too short from the side, the head was probably not fully sideways, and then the side counts less.</p>
          <p>Studies find that faces closer to the average <a href="https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11828934/">tend to be rated as more attractive</a>, which is why harmony counts most.</p>
          <h2>Features, {weight('features')}</h2>
          <p>The condition of the face, not its shape. Each part gets its own score, and together they make the pillar: even skin {FEATURE_SHARE.skin}, hair {FEATURE_SHARE.hair} and symmetry {FEATURE_SHARE.symmetry}. Skin is judged by how even it is at the size of pimples, compared with the soft shading of the same face. The grain of the photo is taken off, and a very blurry or grainy photo moves the score to the middle. Hair loss costs a lot, and no hair at all the most. A shaved head is rated the same as a bald one. Hair is read on the Norwood scale and only for men. All but the hair are compared with the faces behind the averages. The steps for hair were set by eye on test photos.</p>
          <p>Three more were tried and are not scored. The color of the eye whites changes more with the light in the room than with anything else. Lines on the forehead came out three times deeper on dark skin, because it shines more. Dark skin under the eyes is simply more common in some parts of Asia, so a score would cost those faces a whole point.</p>
          <h2>Angularity, {weight('angularity')}</h2>
          <p>How clearly the bones show, in three parts with their own scores: {EDGES.map(({ label, share }) => `${label.toLowerCase()} ${share}`).join(', ')}. How wide a jaw is says something else, so it counts in Dimorphism. It is the same for men and women. Cheekbones and lean cheeks would belong here too, but points on a photo can't show them. Comparing cheeks with the jaw mostly says how wide the jaw is. Without a side photo there is no score here.</p>
          <p>Being ahead in several parts at once is rarer than in one. So Features and Angularity are also compared with how far people usually differ in them, and they can end up a little above or below the average of their parts.</p>
          <h2>Dimorphism, {weight('dimorphism')}</h2>
          <p>Eight areas are rated on their own, jaw sharpness only for men, and the score is their average. The bones count most: {AREAS.map(({ label, share }) => `${label.toLowerCase()} ${share}`).join(', ')}. In each area 5 is the average man or woman, higher is more typical, and what differs more between men and women counts more. The average woman gets about 1.5 on the scale for men, and the other way round.</p>
          <p>The areas were checked with 100 faces that people had rated for how masculine or feminine they look. The front values go along with those ratings at 0.67 for men and 0.56 for women, clearly better than the version before. Brow thickness, hair and a beard would belong here too, but the points can't show them.</p>
          <p>A <a href="https://doi.org/10.1146/annurev.psych.57.102904.190208">review of the research</a> found that typical features are attractive in general, more clearly in women than in men. The 100 rated faces used as a check say the same, so this pillar counts more for women.</p>
          <h2>The overall score</h2>
          <p>The average of the four pillars, by their weight. It always lies between the lowest and the highest one. The weights were chosen for this app.</p>
          <h2>Men and women</h2>
          <p>Everyone goes through the same steps, and nobody's score is set or changed by hand. Checked on 239 real faces, the average man and the average woman score the same, and so do people from the four backgrounds within about half a point. From the side alone the gap is still larger.</p>
          <p>Men and women are compared with their own averages. What counts as strong or soft in Dimorphism is turned around for women.</p>
          <h2>Background</h2>
          <p>Everyone is on the same scale. The general averages are made from four backgrounds in equal parts, and values that differ between them have a wider range, so faces from each of the four score about the same. You can pick a background if you want. Then {Object.keys(DIFFERENT).length} of the {SCORED} averages, mostly nose, lips and eye spacing, move halfway toward it. The rest stays as it is, and no background gets extra points or loses any. Celebs and comparisons always use the general averages.</p>
          <h2>Height and build</h2>
          <p>Optional, and they never change the face score. The combined score counts the face {BODY_SHARE.male.face}% for men and {BODY_SHARE.female.face}% for women, because <a href="https://doi.org/10.1016/j.evolhumbehav.2009.06.005">a study with photos of whole people</a> found that the face says most. Taller men are preferred up to a point, and for women height hardly matters. A healthy weight range all gets the same best score. Below the healthy range nothing is scored.</p>
        </div>
        <div>
          <h2>Where the averages come from</h2>
          <p>{SCORED} of {DEFINITIONS.length} values are scored. The rest say the same as another one or are hard to read from a photo.</p>
          <ul className="sources">{Object.entries(SOURCES).map(([id, source]) => <li key={id}><a href={source.url}>{source.label}</a><span>used for {DEFINITIONS.filter((item) => item.source === id).length}</span></li>)}</ul>
          <h2>Studies used next to them</h2>
          <ul className="sources studies">{STUDIES.map((study) => <li key={study.url}><a href={study.url}>{study.label}</a><span>For {study.use}</span></li>)}</ul>
          <h2>What a score can't tell you</h2>
          <p>No formula predicts how attractive one person is. Expression, style, voice and character are not in a photo, and many attractive faces are far from average.</p>
          <p>In a check with 100 faces that many people had rated, the front score went along with the ratings: clearly for women (a correlation of 0.6) and weakly for men (0.3). So it says something, but far from everything.</p>
          <p>The averages come from 237 real faces from the front and 102 real people from the side. Most of the real faces are European and young, so the scale can still be off, most of all from the side. The share of people below your score is an estimate from that, not a count of real users.</p>
          <h2 id="privacy">What happens to your photos</h2>
          <p>They are measured inside this page, by your own phone or computer. This tab remembers them, so a refresh does not lose them, and Use new photos clears them.{accountsOn && ' They are uploaded in two cases: when a report is saved to your profile with photos, where only your account can open them, and when you send in a celebrity, where the owner of the site checks them.'}</p>
          <button type="button" className="primary big" onClick={onStart}>Measure my face</button>
        </div>
      </div>
    </article>
  )
}
