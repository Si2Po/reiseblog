// Test (iPhone mini, WebKit): Nach „Auf der Karte“ bei einem Foto fliegt die Karte beim erneuten Öffnen einer Reise
// wieder auf die ganze Reise. Früher merkte sich MapLibre den Rand vom Foto (padding) und fitBounds scheiterte mit
// „Invalid LngLat (NaN, -90)“. Aufruf: node tools/karte-test.mjs   (Dev-Server auf :5173)
import { webkit } from 'playwright';
const BASIS = process.env.URL ?? 'http://localhost:5173/';
const b = await webkit.launch();
const ctx = await b.newContext({ viewport: { width: 375, height: 812 }, locale: 'de-DE', hasTouch: true, isMobile: true });
const p = await ctx.newPage();
const fehler = [];
p.on('pageerror', (e) => fehler.push(e.message));
p.on('console', (m) => m.type() === 'error' && /LngLat|cannot fit/i.test(m.text()) && fehler.push(m.text()));
const ok = (bed, text) => (console.log((bed ? '✓ ' : '✗ ') + text), bed || fehler.push('Prüfung: ' + text));
const w = (ms) => p.waitForTimeout(ms);

await p.goto(BASIS);
await w(2500);
await p.getByText('Beispielreisen laden').click();
await w(2000);
await p.locator('a.reise').nth(1).click(); // Norwegen
await w(2500);
await p.locator('.ein img, .streifen img, button.foto img').first().click();
await w(800);
await p.getByRole('button', { name: 'Auf der Karte' }).click();
await w(2000);
await p.screenshot({ path: 'tools/bilder/karte-foto.png' });
await p.getByRole('link', { name: 'Zurück' }).or(p.getByRole('button', { name: 'Zurück' })).first().click();
await w(2500);
await p.locator('a.reise').nth(1).click();
await w(2500);
await p.screenshot({ path: 'tools/bilder/karte-reise-wieder.png' });
ok(!(await p.getByText('Internal Error').count()), 'keine Fehlerseite nach dem erneuten Öffnen der Reise');
ok(/#\/reise\//.test(p.url()), 'Reise ist offen');

await b.close();
console.log(fehler.length ? '\nFEHLER:\n' + fehler.join('\n') : '\nAlles in Ordnung.');
process.exit(fehler.length ? 1 : 0);
