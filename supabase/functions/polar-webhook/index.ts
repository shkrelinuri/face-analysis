import { webhook } from '../_shared/pay.ts'
import { settings } from '../_shared/settings.ts'

Deno.serve((request) => webhook(request, settings()))
