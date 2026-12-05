import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'vite'

test('the mock family link rejects a wrong PIN and accepts Theo’s own PIN', async () => {
  const vite = await createServer({
    configFile: false,
    define: { 'import.meta.env.VITE_USE_MOCK': '"true"' },
    server: { middlewareMode: true, hmr: false, watch: null },
  })
  try {
    const { checkPin } = await vite.ssrLoadModule('/src/lib/api.ts')
    await assert.rejects(checkPin('theo', '9999'))
    assert.equal((await checkPin('theo', '3333')).id, 'theo')
  } finally {
    await vite.close()
  }
})
