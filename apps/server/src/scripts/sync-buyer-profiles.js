// One-off: past buyers' checkout details to the CRM (services/erp.js syncBuyerProfiles).
// Run on the site's server: npm run sync:buyers, or in its container: node src/scripts/sync-buyer-profiles.js
import { prisma } from '../config.js'
import { syncBuyerProfiles } from '../services/erp.js'

const result = await syncBuyerProfiles()
console.log(`buyers ${result.buyers}: sent ${result.sent}, no SSO account ${result.noSso}, failed ${result.failed}`)
await prisma.$disconnect()
process.exit(result.failed ? 1 : 0)
