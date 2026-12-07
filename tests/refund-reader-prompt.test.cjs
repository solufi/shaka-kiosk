const test = require('node:test');
const assert = require('node:assert/strict');
const React = require('react');
const {renderToStaticMarkup} = require('react-dom/server');
const {loader} = require('./loader.cjs');

test('Interac prompt shows the partial amount and points at the assigned reader in both languages', async () => {
  const {RefundReaderPrompt} = loader(process.cwd(), {}, {'lucide-react':await import('lucide-react')}).load('src/components/refund-reader-prompt.tsx');
  for (const [location, side, english] of [['Machine de gauche','gauche','left'],['Machine de droite','droite','right']]) {
    const html = renderToStaticMarkup(React.createElement(RefundReaderPrompt, {amount:325, location}));
    assert.match(html, /3,25/);
    assert.match(html, new RegExp('insérez ou tapez la même carte au terminal à '+side));
    assert.match(html, new RegExp('insert or tap the same card on the reader to your '+english));
    assert.match(html, new RegExp('lucide-arrow-'+english));
    assert.doesNotMatch(html, /Refund confirmed/);
  }
});
