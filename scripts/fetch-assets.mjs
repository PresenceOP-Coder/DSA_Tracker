#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const OUT_DIR = path.join(ROOT_DIR, 'web', 'src', 'assets', 'pokemon')
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json')
const BASE_URL = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/'

const CORE_DEXES = [63, 64, 65, 92, 93, 94, 479]
const PARTY_DEXES = [25, 63, 64, 65, 92, 93, 94, 133, 137, 196, 197, 479]
const POKEDEX_DEXES = Array.from({ length: 150 }, (_, i) => i + 1)
const TYPE_IDS = Array.from({ length: 18 }, (_, i) => i + 1)
const ITEMS = ['poke-ball', 'master-ball', 'rare-candy']

const MAX_TOTAL_BYTES = 2 * 1024 * 1024 // 2 MB hard cap

const args = new Set(process.argv.slice(2))
const ifMissing = args.has('--if-missing') && !args.has('--force')

if (ifMissing && fs.existsSync(MANIFEST_PATH)) {
  console.log('[fetch-assets] manifest.json present, skipping fetch (--if-missing).')
  process.exit(0)
}

function findPython() {
  for (const cmd of ['python', 'python3', 'py']) {
    const res = spawnSync(cmd, ['-c', 'import PIL; print("OK")'], { encoding: 'utf8' })
    if (res.status === 0 && res.stdout.includes('OK')) return cmd
  }
  return null
}

async function downloadChecked(relUrl, destPath) {
  const url = `${BASE_URL}${relUrl}`
  const res = await fetch(url)
  if (res.status !== 200) {
    throw new Error(`HTTP ${res.status} downloading ${url}`)
  }
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.byteLength === 0) {
    throw new Error(`Empty response downloading ${url}`)
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true })
  fs.writeFileSync(destPath, buf)
  return buf.byteLength
}

async function runPool(tasks, concurrency = 12) {
  let idx = 0
  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
    while (idx < tasks.length) {
      const current = idx++
      await tasks[current]()
    }
  })
  await Promise.all(workers)
}

function getDirSize(dir) {
  let total = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) total += getDirSize(full)
    else total += fs.statSync(full).size
  }
  return total
}

async function main() {
  const python = findPython()
  if (!python) {
    throw new Error('Python with Pillow (PIL) is required to convert downloaded PNGs to WebP.')
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsa-pokemon-'))
  try {
    fs.rmSync(OUT_DIR, { recursive: true, force: true })
    fs.mkdirSync(OUT_DIR, { recursive: true })

    const tasks = []
    const pngJobs = []

    // 1. Core mascot high-res artwork + shiny artwork (224x224 WebP)
    for (const dex of CORE_DEXES) {
      const rawNorm = path.join(tmpDir, 'core', `${dex}.png`)
      const outNorm = path.join(OUT_DIR, 'core', `${dex}.webp`)
      tasks.push(() => downloadChecked(`pokemon/other/official-artwork/${dex}.png`, rawNorm))
      pngJobs.push({ src: rawNorm, dst: outNorm, size: 224, quality: 76 })

      const rawShiny = path.join(tmpDir, 'core', 'shiny', `${dex}.png`)
      const outShiny = path.join(OUT_DIR, 'core', 'shiny', `${dex}.webp`)
      tasks.push(() => downloadChecked(`pokemon/other/official-artwork/shiny/${dex}.png`, rawShiny))
      pngJobs.push({ src: rawShiny, dst: outShiny, size: 224, quality: 76 })
    }

    // 2. Animated Gen-V sprites (kept as crisp pixelated GIFs)
    for (const dex of PARTY_DEXES) {
      const outGif = path.join(OUT_DIR, 'animated', `${dex}.gif`)
      tasks.push(() =>
        downloadChecked(`pokemon/versions/generation-v/black-white/animated/${dex}.gif`, outGif)
      )
    }

    // 3. Curated 150 Pokedex artworks + shiny artworks (96x96 WebP)
    for (const dex of POKEDEX_DEXES) {
      const rawNorm = path.join(tmpDir, 'pokedex', `${dex}.png`)
      const outNorm = path.join(OUT_DIR, 'pokedex', `${dex}.webp`)
      tasks.push(() => downloadChecked(`pokemon/other/official-artwork/${dex}.png`, rawNorm))
      pngJobs.push({ src: rawNorm, dst: outNorm, size: 96, quality: 64 })

      const rawShiny = path.join(tmpDir, 'pokedex', 'shiny', `${dex}.png`)
      const outShiny = path.join(OUT_DIR, 'pokedex', 'shiny', `${dex}.webp`)
      tasks.push(() => downloadChecked(`pokemon/other/official-artwork/shiny/${dex}.png`, rawShiny))
      pngJobs.push({ src: rawShiny, dst: outShiny, size: 96, quality: 64 })
    }

    // 4. Items (WebP)
    for (const item of ITEMS) {
      const rawItem = path.join(tmpDir, 'items', `${item}.png`)
      const outItem = path.join(OUT_DIR, 'items', `${item}.webp`)
      tasks.push(() => downloadChecked(`items/${item}.png`, rawItem))
      pngJobs.push({ src: rawItem, dst: outItem, size: 0, quality: 92 })
    }

    // 5. Type icons 1..18 (WebP)
    for (const id of TYPE_IDS) {
      const rawType = path.join(tmpDir, 'types', `${id}.png`)
      const outType = path.join(OUT_DIR, 'types', `${id}.webp`)
      tasks.push(() => downloadChecked(`types/generation-viii/sword-shield/${id}.png`, rawType))
      pngJobs.push({ src: rawType, dst: outType, size: 0, quality: 88 })
    }

    console.log(`[fetch-assets] Downloading ${tasks.length} verified assets from PokeAPI/sprites...`)
    await runPool(tasks, 14)

    const jobsPath = path.join(tmpDir, 'jobs.json')
    fs.writeFileSync(jobsPath, JSON.stringify(pngJobs))

    console.log(`[fetch-assets] Converting ${pngJobs.length} PNGs to optimized WebP...`)
    const pyScript = `
import json, os, sys
from PIL import Image

with open(sys.argv[1], 'r', encoding='utf-8') as f:
    jobs = json.load(f)

for job in jobs:
    os.makedirs(os.path.dirname(job['dst']), exist_ok=True)
    with Image.open(job['src']) as im:
        im = im.convert('RGBA')
        sz = job['size']
        if sz > 0 and (im.width > sz or im.height > sz):
            im.thumbnail((sz, sz), Image.Resampling.LANCZOS)
        im.save(job['dst'], 'WEBP', quality=job['quality'], method=4)
`
    const pyRes = spawnSync(python, ['-c', pyScript, jobsPath], { encoding: 'utf8' })
    if (pyRes.status !== 0) {
      throw new Error(`WebP conversion failed:\n${pyRes.stderr || pyRes.stdout}`)
    }

    fs.writeFileSync(
      MANIFEST_PATH,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          coreDexes: CORE_DEXES,
          partyDexes: PARTY_DEXES,
          pokedexCount: POKEDEX_DEXES.length,
          items: ITEMS,
          typeCount: TYPE_IDS.length,
        },
        null,
        2
      )
    )

    const totalBytes = getDirSize(OUT_DIR)
    const mb = (totalBytes / (1024 * 1024)).toFixed(2)
    console.log(`[fetch-assets] Success! Total asset size: ${totalBytes} bytes (${mb} MB).`)
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw new Error(`Total asset weight (${mb} MB) exceeded 2.00 MB limit!`)
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error('[fetch-assets] ERROR:', err.message)
  process.exit(1)
})
