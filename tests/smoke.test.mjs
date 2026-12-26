import test from 'node:test'
import assert from 'node:assert'
import { readFileSync } from 'node:fs'
test('manifest parses', () => assert.equal(JSON.parse(readFileSync('public/site.webmanifest', 'utf8')).name, "Wet Paint Racing"))
