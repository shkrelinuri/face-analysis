import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../app.mjs'
import { SECTION_TITLES } from '../report.mjs'

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)])
const report = {
  usable: true,
  problem: '',
  overallScore: 7.2,
  summary: 'A calm, balanced portrait.',
  sections: SECTION_TITLES.map((title) => ({ title, score: 7, note: 'Clear and even.' })),
  photoNotes: { front: 'Even light.', side: 'Clean outline.' },
  tips: [{ title: 'Light', detail: 'Face a window.' }],
}
const auth = { getUser: async (token) => token.startsWith('user') ? { data: { user: { id: token } }, error: null } : { data: { user: null }, error: new Error('bad token') } }
const create = vi.fn()
const openai = { chat: { completions: { create } } }
const answer = (content) => ({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] })

const send = (app, { token = 'user-1', front = jpeg, side = jpeg, consent = 'true', adult = 'true' } = {}) => {
  const call = request(app).post('/api/analyze').field('consent', consent).field('adult', adult)
  if (token) call.set('Authorization', `Bearer ${token}`)
  if (front) call.attach('front', front, { filename: 'front.jpg', contentType: 'image/jpeg' })
  if (side) call.attach('side', side, { filename: 'side.jpg', contentType: 'image/jpeg' })
  return call
}

beforeEach(() => {
  create.mockReset().mockResolvedValue(answer(report))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('POST /api/analyze', () => {
  it('returns the full report', async () => {
    const response = await send(createApp({ auth, openai }))
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ overallScore: 7.2, photoNotes: report.photoNotes, tips: report.tips })
    expect(response.body).not.toHaveProperty('usable')
  })

  it.each([
    ['no token', { token: null }, 401],
    ['an invalid token', { token: 'stranger' }, 401],
    ['no consent', { consent: 'false' }, 400],
    ['no age confirmation', { adult: 'false' }, 400],
    ['a missing profile photo', { side: null }, 400],
    ['a file that only pretends to be a photo', { front: Buffer.from('<script>alert(1)</script>') }, 415],
    ['a photo over 8 MB', { front: Buffer.concat([jpeg, Buffer.alloc(8 * 1024 * 1024)]) }, 413],
  ])('refuses %s without calling the AI', async (_name, options, status) => {
    const response = await send(createApp({ auth, openai }), options)
    expect(response.status).toBe(status)
    expect(response.body.error).toBeTruthy()
    expect(create).not.toHaveBeenCalled()
  })

  it('passes on the reason when the photos cannot be used', async () => {
    create.mockResolvedValue(answer({ ...report, usable: false, problem: 'The second photo has no face.' }))
    const response = await send(createApp({ auth, openai }))
    expect(response.status).toBe(422)
    expect(response.body.error).toBe('The second photo has no face.')
  })

  it.each([
    ['broken JSON', '{"overall'],
    ['a score out of range', { ...report, overallScore: 14 }],
    ['a repeated section', { ...report, sections: Array(3).fill(report.sections[0]) }],
    ['missing tips', { ...report, tips: [] }],
  ])('rejects an AI answer with %s', async (_name, content) => {
    create.mockResolvedValue(answer(content))
    expect((await send(createApp({ auth, openai }))).status).toBe(502)
  })

  it('says when the AI service is busy', async () => {
    create.mockRejectedValue(Object.assign(new Error('rate limited'), { status: 429 }))
    expect((await send(createApp({ auth, openai }))).status).toBe(503)
  })

  it('limits reports per user, not per address', async () => {
    const app = createApp({ auth, openai, reportsPerWindow: 2 })
    await send(app)
    await send(app)
    expect((await send(app)).status).toBe(429)
    expect((await send(app, { token: 'user-2' })).status).toBe(200)
  })
})

it('reports what is configured', async () => {
  const response = await request(createApp({ auth, openai: null })).get('/api/health')
  expect(response.body).toEqual({ authConfigured: true, analysisConfigured: false })
})
