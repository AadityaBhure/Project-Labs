import { existsSync, readdirSync } from 'node:fs'
import { defineConfig } from 'vite'

/**
 * Every folder with an index.html is a page at the same address, so adding a prototype needs no
 * configuration: fluid-dynamics/first-test/index.html becomes /fluid-dynamics/first-test/.
 */
function pages(folder = '.'): string[] {
  const here = existsSync(`${folder}/index.html`) ? [`${folder}/index.html`] : []
  const inside = readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .filter((entry) => !['node_modules', 'dist', 'public', 'src'].includes(entry.name))
    .flatMap((entry) => pages(`${folder}/${entry.name}`))
  return [...here, ...inside]
}

export default defineConfig({
  appType: 'mpa',
  server: { port: 5174 },
  build: { rolldownOptions: { input: pages() } },
})
