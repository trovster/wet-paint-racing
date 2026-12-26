import test from 'node:test'
import assert from 'node:assert'
import { existsSync, readFileSync } from 'node:fs'
test('manifest parses', () => assert.equal(JSON.parse(readFileSync('public/site.webmanifest', 'utf8')).name, "Wet Paint Racing"))
test('every picture the page and manifest point to exists', () => {
  const html = readFileSync('index.html', 'utf8'), { icons } = JSON.parse(readFileSync('public/site.webmanifest', 'utf8'))
  const files = [...[...html.matchAll(/(?:%BASE_URL%|__SITE_URL__)(assets\/[^"]+)/g)].map((m) => m[1]), ...icons.map((i) => i.src)]
  assert.ok(files.length >= 7)
  for (const f of files) assert.ok(existsSync(`public/${f}`), f)
})
