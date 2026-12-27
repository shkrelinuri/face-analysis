import { deleteAccount } from '../_shared/pay.ts'
import { settings } from '../_shared/settings.ts'

Deno.serve((request) => deleteAccount(request, settings()))
