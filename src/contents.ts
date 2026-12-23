/* Marks the part of a long page being read, in the menu beside it. */

const links = [...document.querySelectorAll<HTMLAnchorElement>('.contents a')]
const parts = links.map((link) => document.getElementById(link.hash.slice(1))!)

function mark() {
  // The last heading above the upper third of the window; at the very bottom, the last of all.
  const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
  const reached = parts.filter((part) => part.getBoundingClientRect().top < window.innerHeight / 3)
  const now = end ? parts.length - 1 : reached.length - 1
  links.forEach((link, i) => (i === now ? link.setAttribute('aria-current', 'true') : link.removeAttribute('aria-current')))
}
document.addEventListener('scroll', mark, { passive: true })
window.addEventListener('resize', mark)
mark()
