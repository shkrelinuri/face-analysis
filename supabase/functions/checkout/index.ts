import { checkout } from '../_shared/pay.ts'
import { settings } from '../_shared/settings.ts'

Deno.serve((request) => checkout(request, settings()))
