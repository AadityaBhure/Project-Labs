/*
 * The button that switches between the dark theme, which is the default, and the light one. A line
 * in each page's head puts the visitor's choice back before anything is drawn.
 */

const root = document.documentElement
const button = document.querySelector<HTMLButtonElement>('.theme')!
const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!

function show() {
  button.textContent = root.dataset.theme === 'light' ? 'Dark theme' : 'Light theme'
  bar.content = getComputedStyle(root).getPropertyValue('--bench').trim()
}

button.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light'
  show()
  // The drawings read their colours again.
  window.dispatchEvent(new Event('theme'))
  try {
    localStorage.setItem('theme', root.dataset.theme)
  } catch {
    // Storage is blocked: the choice lasts until the page closes.
  }
})
button.hidden = false
show()
