import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import cors from 'cors'
import express from 'express'
import rateLimit from 'express-rate-limit'
import multer from 'multer'
import { imageType, readReport, reportSchema, systemPrompt } from './report.mjs'

const distFolder = fileURLToPath(new URL('../dist', import.meta.url))

/** The clients are passed in so the tests can run without real accounts. */
export function createApp({ auth, openai, model = 'gpt-4o-mini', allowedOrigins, trustProxy = 0, reportsPerWindow = 8 }) {
  const app = express()
  app.disable('x-powered-by')
  // Behind a host's proxy every visitor shares one address, unless Express is told how many proxies to trust
  app.set('trust proxy', trustProxy)

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 2 } })
  const windowMs = 15 * 60 * 1000
  const limits = { windowMs, standardHeaders: 'draft-8', legacyHeaders: false }
  const limitByAddress = rateLimit({ ...limits, limit: 60, message: { error: 'Too many requests. Please wait a few minutes.' } })
  const limitByUser = rateLimit({
    ...limits,
    limit: reportsPerWindow,
    keyGenerator: (_request, response) => response.locals.userId,
    message: { error: 'You have reached the limit of reports for now. Please try again in 15 minutes.' },
  })

  const requireSession = async (request, response, next) => {
    if (!auth) return response.status(503).json({ error: 'Accounts are not available right now.' })
    if (!openai) return response.status(503).json({ error: 'AI reports are not available right now.' })
    const authorization = request.get('authorization')
    const accessToken = authorization?.startsWith('Bearer ') ? authorization.slice(7) : ''
    if (!accessToken) return response.status(401).json({ error: 'Sign in before requesting an analysis.' })

    try {
      const { data: { user }, error } = await auth.getUser(accessToken)
      if (error || !user) return response.status(401).json({ error: 'Your session is invalid or expired. Please sign in again.' })
      response.locals.userId = user.id
      return next()
    } catch {
      return response.status(503).json({ error: 'Could not verify your session. Please try again.' })
    }
  }

  app.use(cors({ origin: allowedOrigins?.length ? allowedOrigins : true }))

  app.get('/api/health', (_request, response) => {
    response.json({ authConfigured: Boolean(auth), analysisConfigured: Boolean(openai) })
  })

  app.post('/api/analyze', limitByAddress, requireSession, limitByUser, upload.fields([{ name: 'front', maxCount: 1 }, { name: 'side', maxCount: 1 }]), async (request, response) => {
    if (request.body?.consent !== 'true' || request.body?.adult !== 'true') {
      return response.status(400).json({ error: 'Confirm that you are 18 or older and consent to AI photo processing.' })
    }
    const front = request.files?.front?.[0]
    const side = request.files?.side?.[0]
    if (!front || !side) return response.status(400).json({ error: 'Upload both a front-facing photo and a profile photo.' })
    const types = [front, side].map((file) => imageType(file.buffer))
    if (types.includes(null)) return response.status(415).json({ error: 'Use JPEG, PNG, or WebP photos.' })

    const image = (file, type) => ({ type: 'image_url', image_url: { url: `data:${type};base64,${file.buffer.toString('base64')}`, detail: 'high' } })
    try {
      const result = await openai.chat.completions.create({
        model,
        temperature: 0.3,
        max_tokens: 1200,
        response_format: { type: 'json_schema', json_schema: { name: 'portrait_analysis', strict: true, schema: reportSchema } },
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Two photos of the same adult: the first facing the camera, the second in profile. Give a brief, respectful portrait analysis. Keep the summary supportive and non-absolute.' },
              image(front, types[0]),
              image(side, types[1]),
            ],
          },
        ],
      }, { timeout: 60_000, maxRetries: 1 })

      const message = result.choices[0]?.message
      if (message?.refusal) return response.status(422).json({ error: 'The AI service could not analyse these photos. Please try different ones.' })
      const answer = readReport(message?.content ?? '')
      if (!answer) return response.status(502).json({ error: 'The AI service returned an incomplete report. Please try again.' })
      if (answer.problem) return response.status(422).json({ error: answer.problem })
      return response.json(answer.report)
    } catch (error) {
      console.error('Portrait analysis failed:', error instanceof Error ? error.message : 'unknown error')
      if (error?.status === 429) return response.status(503).json({ error: 'The AI service is busy. Please try again in a few minutes.' })
      return response.status(502).json({ error: 'Analysis could not be completed. Please try again later.' })
    }
  })

  app.use('/api', (_request, response) => response.status(404).json({ error: 'Not found.' }))

  // After "npm run build" this server can also serve the website itself
  if (existsSync(distFolder)) app.use(express.static(distFolder))

  app.use((error, _request, response, _next) => {
    if (error instanceof multer.MulterError) {
      return error.code === 'LIMIT_FILE_SIZE'
        ? response.status(413).json({ error: 'Each photo must be smaller than 8 MB.' })
        : response.status(400).json({ error: 'Upload one front photo and one profile photo.' })
    }
    console.error('API request failed:', error instanceof Error ? error.message : 'unknown error')
    return response.status(500).json({ error: 'Something went wrong. Please try again.' })
  })

  return app
}
