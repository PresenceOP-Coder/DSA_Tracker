#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const FONTS_DIR = path.join(ROOT_DIR, 'web', 'src', 'assets', 'fonts')
const CSS_OUT = path.join(ROOT_DIR, 'web', 'src', 'theme', 'fonts.css')

const GOOGLE_CSS_URL =
  'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=Lilita+One&family=Nunito:wght@600;700;800&family=Silkscreen:wght@400;700&display=swap'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'

async function main() {
  const res = await fetch(GOOGLE_CSS_URL, { headers: { 'User-Agent': UA } })
  if (res.status !== 200) {
    throw new Error(`HTTP ${res.status} fetching Google Fonts CSS`)
  }
  const rawCss = await res.text()

  fs.rmSync(FONTS_DIR, { recursive: true, force: true })
  fs.mkdirSync(FONTS_DIR, { recursive: true })

  // Keep latin and latin-ext blocks for clean size & full Unicode punctuation coverage
  const blockRe = /\/\*\s*([a-z-]+)\s*\*\/\s*@font-face\s*\{([^}]+)\}/g
  const localBlocks = []
  const downloaded = new Map()
  let fileSeq = 0

  for (const match of rawCss.matchAll(blockRe)) {
    const subset = match[1]
    if (subset !== 'latin' && subset !== 'latin-ext') continue
    let body = match[2]
    const urlMatch = body.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/)
    if (!urlMatch) continue
    const fontUrl = urlMatch[1]

    let localFile = downloaded.get(fontUrl)
    if (!localFile) {
      const famMatch = body.match(/font-family:\s*'([^']+)'/)
      const wtMatch = body.match(/font-weight:\s*(\d+)/)
      const slug = (famMatch?.[1] ?? 'font').toLowerCase().replace(/[^a-z0-9]+/g, '-')
      const wt = wtMatch?.[1] ?? '400'
      localFile = `${slug}-${wt}-${subset}-${++fileSeq}.woff2`
      const fontRes = await fetch(fontUrl)
      if (fontRes.status !== 200) {
        throw new Error(`HTTP ${fontRes.status} downloading ${fontUrl}`)
      }
      const buf = Buffer.from(await fontRes.arrayBuffer())
      fs.writeFileSync(path.join(FONTS_DIR, localFile), buf)
      downloaded.set(fontUrl, localFile)
    }

    body = body.replace(fontUrl, `../assets/fonts/${localFile}`)
    localBlocks.push(`/* ${subset} */\n@font-face {${body}}`)
  }

  if (localBlocks.length === 0) {
    throw new Error('No latin font-face blocks parsed from Google Fonts CSS')
  }

  fs.writeFileSync(
    CSS_OUT,
    `/* Self-hosted fonts (zero external network requests under strict CSP) */\n\n${localBlocks.join('\n\n')}\n`
  )
  console.log(`[fetch-fonts] Downloaded ${downloaded.size} WOFF2 files into web/src/assets/fonts/`)
}

main().catch((err) => {
  console.error('[fetch-fonts] ERROR:', err.message)
  process.exit(1)
})
