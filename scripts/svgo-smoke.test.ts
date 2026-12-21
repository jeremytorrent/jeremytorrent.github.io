import assert from 'node:assert/strict'
import { test } from 'node:test'
import { optimize } from 'svgo'

test('SVGO resolves a CSS child selector and inlines its fill', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><style>g > rect.tile { fill: #123456 }</style><g><rect class="tile" width="6" height="5"/></g></svg>'
  const {data} = optimize(svg, {plugins: ['inlineStyles', 'convertStyleToAttrs']})
  assert.match(data, /<rect [^>]*fill="#123456"/)
  assert.doesNotMatch(data, /<style/)
})
