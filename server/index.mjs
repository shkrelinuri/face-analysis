import 'dotenv/config'
import { createClient } from '@supabase/supabase-js'
import OpenAI from 'openai'
import { createApp } from './app.mjs'

const { env } = process
const port = Number(env.PORT || 8787)
const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL
const supabaseKey = env.SUPABASE_PUBLISHABLE_KEY
  || env.VITE_SUPABASE_PUBLISHABLE_KEY
  || env.SUPABASE_ANON_KEY
  || env.VITE_SUPABASE_ANON_KEY

const app = createApp({
  auth: supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } }).auth
    : null,
  openai: env.OPENAI_API_KEY ? new OpenAI({ apiKey: env.OPENAI_API_KEY }) : null,
  model: env.OPENAI_MODEL || undefined,
  allowedOrigins: env.CORS_ORIGIN?.split(',').map((origin) => origin.trim()).filter(Boolean),
  trustProxy: Number(env.TRUST_PROXY || 0),
})

app.listen(port, () => console.log(`FaceScore API listening on port ${port}`))
