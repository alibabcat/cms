// Runs `next <command>` on the port named by WEB_PORT.
//
// `next dev -p` wants a literal number and npm scripts cannot expand an
// environment variable portably (cmd.exe does not read $VAR), so the flag is
// assembled here instead. The root .env arrives through
// --env-file-if-exists in package.json, the same way apps/server reads it.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const command = process.argv[2]
if (!command) {
  console.error('usage: node scripts/next.mjs <dev|start|build>')
  process.exit(1)
}

const port = process.env.WEB_PORT || process.env.PORT || '4630'
const next = createRequire(import.meta.url).resolve('next/dist/bin/next')

spawn(process.execPath, [next, command, '-p', port], { stdio: 'inherit' })
  .on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 0))
