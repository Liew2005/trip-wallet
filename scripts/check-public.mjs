// Run before every push to the public repo:  npm run check:public
// Fails if the project contains anything that looks like a real key, a real
// Supabase project URL, a deployed app URL, or an .env file that git would publish.
import { execSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, basename } from 'node:path'

const root = process.cwd()
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.vercel'])
const SKIP_FILES = new Set(['package-lock.json', 'check-public.mjs'])
const TEXT_EXT = /\.(js|jsx|mjs|cjs|json|md|sql|html|css|svg|txt|yml|yaml|example|env)$/i

const RULES = [
  [/sb_(publishable|secret)_[A-Za-z0-9_-]{16,}/, 'Supabase key'],
  [/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, 'JWT / service key'],
  [/https:\/\/(?!your-project)[a-z0-9]{16,}\.supabase\.co/i, 'real Supabase project URL'],
  [/[a-z0-9-]+\.vercel\.app/i, 'deployed Vercel URL'],
  [/#\/t\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i, 'real trip link'],
]

const problems = []

// Prefer git's own list: tracked files plus new files that are not ignored, i.e. exactly what
// `git add .` would publish. A local .env that is ignored is fine and is not flagged.
function listFiles() {
  try {
    const out = execSync('git ls-files --cached --others --exclude-standard', { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return out.split('\n').filter(Boolean)
  } catch {
    const all = []
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        if (SKIP_DIRS.has(name)) continue
        const full = join(dir, name)
        if (statSync(full).isDirectory()) walk(full)
        else all.push(relative(root, full))
      }
    }
    walk(root)
    return all
  }
}

for (const rel of listFiles()) {
  const full = join(root, rel)
  const name = basename(rel)
  if (rel.split(/[\\/]/).some((d) => SKIP_DIRS.has(d))) continue
  if (/^\.env(\..+)?$/.test(name) && name !== '.env.example') {
    problems.push(`${rel}: environment file would be published (add it to .gitignore)`)
    continue
  }
  if (SKIP_FILES.has(name) || !TEXT_EXT.test(name)) continue
  let text
  try { text = readFileSync(full, 'utf8') } catch { continue }
  for (const [re, label] of RULES) if (re.test(text)) problems.push(`${rel}: contains a ${label}`)
}

if (problems.length) {
  console.error('Not safe to publish:\n - ' + problems.join('\n - '))
  process.exit(1)
}
console.log('OK: no keys, project URLs, trip links or .env files found.')
