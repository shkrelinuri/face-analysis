export const SECTION_TITLES = ['Harmony', 'Definition', 'Photo presence']

const text = { type: 'string' }
const object = (properties) => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) })

export const reportSchema = object({
  usable: { type: 'boolean' },
  problem: text,
  overallScore: { type: 'number' },
  summary: text,
  sections: { type: 'array', items: object({ title: { type: 'string', enum: SECTION_TITLES }, score: { type: 'number' }, note: text }) },
  photoNotes: object({ front: text, side: text }),
  tips: { type: 'array', items: object({ title: text, detail: text }) },
})

export const systemPrompt = [
  'You provide a subjective portrait-aesthetics reflection, not an objective measure of beauty or human worth.',
  'Assess only visible, non-sensitive presentation: facial harmony, feature definition, and photo presence.',
  'Do not infer or mention identity, ethnicity, health, personality, or protected traits.',
  'Do not make degrading comments or recommend medical or invasive procedures, weight loss, or products.',
  'If the photos cannot be used (no clear face, more than one person, two different people, or anyone who may be under 18), set usable to false, explain the problem to the user in one friendly sentence, set scores to 1, and leave the other fields short.',
  `Otherwise set usable to true and problem to an empty string, and give exactly three sections titled ${SECTION_TITLES.join(', ')}, each with a score from 1 to 10 and a concise, respectful note.`,
  'photoNotes: one or two sentences on what works and what could be better in each photo as a photo.',
  'tips: exactly three practical tips for a better next photo, only about light, camera angle, distance, expression, background, or simple grooming.',
  'Write in plain English and address the user as "you". Scores are model opinions and may be biased. Return only the requested JSON.',
].join(' ')

const isText = (value) => typeof value === 'string' && value.trim().length > 0
const isScore = (value) => Number.isFinite(value) && value >= 1 && value <= 10

/** Returns { report }, { problem } for photos that can't be analysed, or null when the answer is malformed. */
export function readReport(content) {
  let data
  try {
    data = JSON.parse(content)
  } catch {
    return null
  }
  if (data?.usable === false) return { problem: isText(data.problem) ? data.problem : 'These photos could not be analysed. Please try different ones.' }

  const { overallScore, summary, sections, photoNotes, tips } = data ?? {}
  const valid = isScore(overallScore) && isText(summary)
    && Array.isArray(sections) && sections.length === 3
    && new Set(sections.map((s) => s?.title)).size === 3
    && sections.every((s) => SECTION_TITLES.includes(s.title) && isText(s.note) && isScore(s.score))
    && isText(photoNotes?.front) && isText(photoNotes?.side)
    && Array.isArray(tips) && tips.length > 0 && tips.every((t) => isText(t?.title) && isText(t?.detail))
  return valid ? { report: { overallScore, summary, sections, photoNotes, tips: tips.slice(0, 3) } } : null
}

/** Reads the real type from the first bytes, because the type sent by the browser can be wrong or faked. */
export function imageType(buffer) {
  if (buffer.length < 12) return null
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg'
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'
  return null
}
