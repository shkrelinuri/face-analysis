import { sendCelebrity } from '../_shared/send.ts'
import { settings } from '../_shared/settings.ts'

Deno.serve((request) => sendCelebrity(request, settings()))
