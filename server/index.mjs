import 'dotenv/config'
import cors from 'cors'
import { createClient } from '@supabase/supabase-js'
import OpenAI from 'openai'
import express from 'express'
import rateLimit from 'express-rate-limit'
import multer from 'multer'

const app = express()
const port = Number(process.env.PORT || 8787)
const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY
  || process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  || process.env.SUPABASE_ANON_KEY
  || process.env.VITE_SUPABASE_ANON_KEY
const allowedOrigins = process.env.CORS_ORIGIN?.split(',').map((origin) => origin.trim())
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
})
const supportedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const authClient = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null
const openai = process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null

const requireSession = async (request, response, next) => {
  if (!authClient) return response.status(503).json({ error: 'Authentication is not configured on the analysis server.' })
  if (!openai) return response.status(503).json({ error: 'AI analysis is not configured yet. Add the server-side OpenAI API key.' })
  const authorization = request.get('authorization')
  const accessToken = authorization?.startsWith('Bearer ') ? authorization.slice(7) : ''
  if (!accessToken) return response.status(401).json({ error: 'Sign in before requesting feedback.' })

  try {
    const { data: { user }, error } = await authClient.auth.getUser(accessToken)
    if (error || !user) return response.status(401).json({ error: 'Your session is invalid or expired. Please sign in again.' })
    return next()
  } catch {
    return response.status(503).json({ error: 'Could not verify your session. Please try again.' })
  }
}

// Behind a host's proxy the limiter needs the visitor's address, not the proxy's.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY))
app.use(cors({ origin: allowedOrigins?.length ? allowedOrigins : false }))
app.use('/api/analyze', rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: 'draft-8', legacyHeaders: false }))

app.get('/api/health', (_request, response) => {
  response.json({ authConfigured: Boolean(authClient), analysisConfigured: Boolean(openai) })
})

app.post('/api/analyze', requireSession, upload.single('photo'), async (request, response) => {
  if (request.body?.consent !== 'true' || request.body?.adult !== 'true') {
    return response.status(400).json({ error: 'Confirm that the person is 18 or older and agrees to sending the photo.' })
  }
  const photo = request.file
  if (!photo) return response.status(400).json({ error: 'Add a photo first.' })
  if (!supportedImageTypes.has(photo.mimetype)) return response.status(415).json({ error: 'Use a JPEG, PNG or WebP photo.' })

  try {
    const lines = { type: 'array', items: { type: 'string' } }
    const result = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      temperature: 0.3,
      max_tokens: 500,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'photo_feedback',
          strict: true,
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: { summary: { type: 'string' }, strengths: lines, suggestions: lines },
            required: ['summary', 'strengths', 'suggestions'],
          },
        },
      },
      messages: [
        {
          role: 'system',
          content: 'You give short, practical feedback on portrait photos for profile pictures. Talk only about the photo: light, focus, framing, camera angle, background and expression. Never rate or describe how attractive the person is. Do not guess identity, age, ethnicity, health or personality. Give one summary sentence, two strengths and three suggestions the person can act on.',
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Give feedback on this portrait photo.' },
            { type: 'image_url', image_url: { url: `data:${photo.mimetype};base64,${photo.buffer.toString('base64')}`, detail: 'high' } },
          ],
        },
      ],
    })
    const feedback = JSON.parse(result.choices[0]?.message?.content || '{}')
    const isList = (value) => Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string' && item)
    if (typeof feedback.summary !== 'string' || !feedback.summary || !isList(feedback.strengths) || !isList(feedback.suggestions)) {
      return response.status(502).json({ error: 'The AI service returned incomplete feedback. Please try again.' })
    }
    return response.json(feedback)
  } catch (error) {
    console.error('Photo feedback failed:', error instanceof Error ? error.message : 'unknown error')
    return response.status(502).json({ error: 'The feedback could not be written. Please try again later.' })
  }
})

app.use((error, _request, response, _next) => {
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    return response.status(413).json({ error: 'The photo must be smaller than 8 MB.' })
  }
  console.error('API request failed:', error instanceof Error ? error.message : 'unknown error')
  return response.status(500).json({ error: 'Something went wrong. Please try again.' })
})

app.listen(port, () => console.log(`FaceScore API listening on port ${port}`))
