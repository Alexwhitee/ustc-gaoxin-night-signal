import assert from 'node:assert/strict'
import { access, copyFile, cp, mkdir, rm, writeFile } from 'node:fs/promises'
import { lifeContent, content, commands, repository } from './content.mjs'

const routes = {
  'zh-CN': { home: '/', guide: '/guide/' },
  en: { home: '/en/', guide: '/en/guide/' },
}
const languages = Object.keys(routes)
const out = new URL('dist/', import.meta.url)
const game = new URL('../dist/', import.meta.url)
const lifeOrigin = process.env.GAOXIN_LIFE_URL ? new URL(process.env.GAOXIN_LIFE_URL) : null
if (lifeOrigin) {
  assert.equal(lifeOrigin.href, lifeOrigin.origin + '/', 'GAOXIN_LIFE_URL must be an origin ending in /')
  assert(lifeOrigin.protocol === 'https:' || (lifeOrigin.protocol === 'http:' && ['localhost','127.0.0.1'].includes(lifeOrigin.hostname)),
    'GAOXIN_LIFE_URL must use HTTPS or local HTTP')
}
const canonical = process.env.PROJECT_SITE_URL && new URL(process.env.PROJECT_SITE_URL)
if (canonical) {
  assert.equal(canonical.href, canonical.origin + '/', 'PROJECT_SITE_URL must be an origin ending in /')
  assert.equal(canonical.protocol, 'https:', 'PROJECT_SITE_URL must use HTTPS')
}

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const esc = value => value.replace(/[&<>"']/g, char => entities[char])
const join = (items, render) => items.map(render).join('\n')
const locale = lang => lang === 'en' ? 'en' : 'zh'
const oldDemo = lang => `/play/solo.html?lang=${locale(lang)}`
const demo = lang => lifeOrigin ? new URL('life.html?lang=' + locale(lang), lifeOrigin).href : oldDemo(lang)
const playButton = (lang, copy) => `<a class="button" href="${esc(demo(lang))}">${esc(copy.play)} <span aria-hidden="true">↗</span></a>`

function home(lang, copy) {
  return `
<section class="wrap hero">
  <div class="hero-copy">
    <p class="eyebrow">${esc(copy.campus)}</p>
    <h1>${esc(copy.heading)}</h1>
    <p class="lead">${esc(copy.summary)}</p>
    <div class="actions">${playButton(lang, copy)}<a class="quiet" href="${routes[lang].guide}">${esc(copy.guide)} →</a></div>
  </div>
  <figure class="art">
    <img src="/${lifeOrigin ? 'life-lake.webp' : 'campus-night.png'}" alt="${esc(copy.heroAlt)}" width="${lifeOrigin ? 1600 : 560}" height="${lifeOrigin ? 900 : 448}">
    <figcaption>${esc(copy.heroCaption)}</figcaption>
  </figure>
</section>
<section class="field" id="experience" data-translated>
  <div class="wrap field-grid">
    <figure class="screen">
      <img src="/${lifeOrigin ? 'life-gameplay.webp' : 'campus-gameplay.png'}" alt="${esc(copy.gameplayAlt)}" width="${lifeOrigin ? 1600 : 1280}" height="${lifeOrigin ? 900 : 720}" loading="lazy">
      <figcaption>${esc(copy.gameplayCaption)}</figcaption>
    </figure>
    <div class="field-copy">
      <h2>${esc(copy.experience)}</h2>
      ${join(copy.features, ([title, detail]) => `<div class="feature"><h3>${esc(title)}</h3><p>${esc(detail)}</p></div>`)}
      <a href="${routes[lang].guide}#quickstart">${esc(copy.next)} →</a>
    </div>
  </div>
</section>`
}

function guide(lang, copy) {
  return `
<div class="wrap guide">
  <header class="guide-heading"><p class="eyebrow">${esc(copy.campus)}</p><h1>${esc(copy.guideTitle)}</h1><p class="lead">${esc(copy.guideIntro)}</p></header>
  <aside><nav aria-label="${esc(copy.contents)}"><strong>${esc(copy.contents)}</strong>
    ${join(copy.sections, ([id, title]) => `<a href="#${id}">${esc(title)}</a>`)}
  </nav></aside>
  <article>
    ${join(copy.sections, ([id, title, detail, command]) => `
    <section id="${id}" data-translated>
      <h2>${esc(title)}</h2>
      <p>${esc(detail)}</p>
      ${command ? `<pre tabindex="0"><code>${esc(commands[command])}</code></pre>` : ''}
      ${id === 'play' ? playButton(lang, copy) : ''}
      ${id === 'source' ? `<a href="${repository}">${esc(copy.source)}</a>` : ''}
    </section>`)}
  </article>
</div>`
}

function page(lang, kind) {
  const copy = lifeOrigin ? { ...content[lang], ...lifeContent[lang] } : content[lang]
  const path = routes[lang][kind]
  const description = kind === 'home' ? copy.summary : copy.guideIntro
  const title = kind === 'home' ? `${copy.heading} · ${copy.campus}` : `${copy.guideTitle} · ${copy.brand}`
  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  ${canonical ? `<link rel="canonical" href="${new URL(path, canonical)}">
  ${join(languages, l => `<link rel="alternate" hreflang="${l}" href="${new URL(routes[l][kind], canonical)}">`)}
  <link rel="alternate" hreflang="x-default" href="${new URL(routes['zh-CN'][kind], canonical)}">` : ''}
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="/site.css">
  <script src="/site.js" defer></script>
</head>
<body${lifeOrigin ? ' class="life-site"' : ''}>
  <a class="skip" href="#main">${esc(copy.skip)}</a>
  <header class="site-header">
    <div class="wrap topbar">
      <a class="brand" href="${routes[lang].home}"><span class="mark" aria-hidden="true">◉</span>${esc(copy.brand)}</a>
      <nav class="main-nav" aria-label="${esc(copy.navigation)}">
        <a href="${routes[lang].guide}"${kind === 'guide' ? ' aria-current="page"' : ''}>${esc(copy.guide)}</a>
        ${lifeOrigin ? `<a href="${oldDemo(lang)}">${esc(copy.original)}</a>` : ''}
        <a href="${repository}">GitHub</a>
      </nav>
      <nav class="language" aria-label="${esc(copy.language)}">
        ${join(languages, l => `<a href="${routes[l][kind]}" lang="${l}" hreflang="${l}"${l === lang ? ' aria-current="page"' : ' data-language-switch'}>${esc(content[l].locale)}</a>`)}
      </nav>
    </div>
  </header>
  <main id="main" tabindex="-1">${kind === 'home' ? home(lang, copy) : guide(lang, copy)}</main>
  <footer class="wrap footer"><span>${esc(copy.footer)}</span><a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a><a href="${repository}">${esc(copy.source)}</a></footer>
</body>
</html>
`
}

await access(new URL('solo.html', game))
await rm(out, { recursive: true, force: true })
await mkdir(new URL('play/', out), { recursive: true })
for (const asset of ['site.css', 'site.js', 'campus-gameplay.png', '_headers']) {
  await copyFile(new URL(asset, import.meta.url), new URL(asset, out))
}
await copyFile(new URL('../web/campus-night.png', import.meta.url), new URL('campus-night.png', out))
for (const asset of ['solo.html', 'assets', 'game']) {
  await cp(new URL(asset, game), new URL('play/' + asset, out), { recursive: true })
}

if (lifeOrigin) for (const asset of ['life-lake.webp','life-gameplay.webp']) {
  await copyFile(new URL(asset, import.meta.url), new URL(asset, out))
}

const pages = new Map(languages.flatMap(lang => Object.entries(routes[lang]).map(([kind, path]) => [path, page(lang, kind)])))
const values = (html, attribute) => [...html.matchAll(new RegExp(`\\s${attribute}="([^"]*)"`, 'g'))].map(match => match[1])

for (const [path, html] of pages) {
  const ids = values(html, 'id')
  assert.equal(new Set(ids).size, ids.length, `Duplicate ID at ${path}`)
  const alternate = /href="([^"]+)"[^>]*data-language-switch/.exec(html)?.[1]
  assert.ok(alternate && alternate !== path && pages.has(alternate), `Missing translation for ${path}`)
  const translated = [...html.matchAll(/id="([^"]+)" data-translated/g)]
  for (const [, id] of translated) assert.ok(values(pages.get(alternate), 'id').includes(id), `Missing translated anchor ${id}`)
  for (const href of [...values(html, 'href'), ...values(html, 'src')]) {
    if (/^[a-z]+:/i.test(href)) continue
    const { pathname, hash } = new URL(href, 'https://example.invalid' + path)
    if (!pages.has(pathname)) await access(new URL('.' + pathname, out))
    else if (hash) assert.ok(values(pages.get(pathname), 'id').includes(hash.slice(1)), `Broken anchor ${href}`)
  }
  const target = new URL('.' + path, out)
  await mkdir(target, { recursive: true })
  await writeFile(new URL('index.html', target), html)
}
console.log(`Built ${pages.size} checked pages in ${out.pathname}`)
