import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { matchRoutes } from 'react-router-dom'

test('las entradas de los portales coinciden con pantallas del router', async (t) => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'saludya-vite-routes-'))
  const vite = await createServer({
    cacheDir,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  t.after(async () => {
    await vite.close()
    await rm(cacheDir, { recursive: true, force: true })
  })
  const { routeTree } = await vite.ssrLoadModule('/src/App.jsx')
  const { portal, portalReturn, homeFor } = await vite.ssrLoadModule('/src/utils/portalNavigation.js')

  for (const [role, config] of Object.entries(portal)) {
    for (const pattern of config.paths) {
      const url = pattern.replace(':id', '41') + '?date=2026-12-01'
      const matches = matchRoutes(routeTree, url)
      assert.equal(matches.at(-1).route.path, pattern)
      assert.deepEqual(matches.at(-2).route.element.props.allowedRoles, [role])
      assert.equal(portalReturn(url, role), url)
    }
    assert.equal(homeFor(role), config.home)
  }
  for (const path of ['/login', '/register', '/unauthorized', '/profile', '/forgot-password', '/reset-password']) {
    assert.equal(matchRoutes(routeTree, path).at(-1).route.path, path)
  }
  assert.equal(matchRoutes(routeTree, '/consultorios/saludya/reservar').at(-1).route.path, '/consultorios/:slug/reservar')
  assert.equal(matchRoutes(routeTree, '/admin/no-existe').at(-1).route.path, '*')
  assert.equal(homeFor(), '/login')
  assert.equal(portalReturn('/admin/agenda/41?date=2026-12-01', 'doctor'), null)
  assert.equal(portalReturn('/doctor/citas/41', 'admin'), null)
  assert.equal(portalReturn('/admin/pacientes/no-es-id', 'admin'), null)
  assert.equal(portalReturn('//example.test/admin', 'admin'), null)
  assert.equal(portalReturn('https://example.test/admin', 'admin'), null)
})
