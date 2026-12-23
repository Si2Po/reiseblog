// Test: ruhige Zeitleiste – Tippen klappt nur auf (Foto + „…“), Wischen links (Löschen/Details, Durchziehen),
// Wischen rechts (Hinzufügen), Aktionen-Menü, „Ausgabe hinzufügen“, Rechtsklick am PC, Sprung aus der Suche, Fotoalbum/Großansicht.
// Echte Touch-Gesten über Chromium (CDP). Aufruf: node tools/zeitleiste-test.mjs   (Dev-Server auf :5173)
import { chromium } from 'playwright';
const BASIS = process.env.URL ?? 'http://localhost:5173/';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, locale: 'de-DE', hasTouch: true, isMobile: true });
const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);
const fehler = [];
p.on('pageerror', (e) => fehler.push(e.message));
const ok = (bed, text) => (console.log((bed ? '✓ ' : '✗ ') + text), bed || fehler.push('Prüfung: ' + text));
const warte = (ms) => p.waitForTimeout(ms);
/** wartet, bis die Bedingung stimmt (höchstens ms) – statt fester Wartezeiten bei Karte und Animationen */
async function bis(fn, ms = 6000) {
	const t0 = Date.now();
	while (Date.now() - t0 < ms) {
		if (await fn()) return true;
		await new Promise((x) => setTimeout(x, 200));
	}
	return false;
}
const foto = (n) => p.screenshot({ path: `tools/bilder/zeitleiste-${n}.png` });

/** Wischen mit dem Finger über ein Element (dx in px) */
async function wischen(loc, dx, bild) {
	const box = await loc.boundingBox();
	const x = box.x + box.width / 2,
		y = box.y + Math.min(30, box.height / 2);
	const t = (type, px) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y }] });
	await t('touchStart', x);
	for (let i = 1; i <= 10; i++) {
		await t('touchMove', x + (dx * i) / 10);
		await warte(16);
	}
	if (bild) await foto(bild); // Zwischenstand mit dem Finger noch auf dem Glas
	await t('touchEnd', x + dx);
	await warte(400);
}

await p.goto(BASIS);
await warte(2500);
await p.getByText('Beispielreisen laden').click();
await warte(1500);
await p.locator('a.reise').nth(1).click(); // Norwegen
await warte(1500);
await p.locator('.griff').click();
await warte(500);

const troll = p.locator('.ein', { hasText: 'Trolltunga' });
await troll.scrollIntoViewIfNeeded();
await troll.locator('.ein-knopf').click();
await warte(400);
await foto('1-offen');
ok((await troll.getByLabel('Fotos hinzufügen').count()) === 1 && (await troll.getByLabel('Mehr').count()) === 1, 'Aufgeklappt: Foto- und „…“-Knopf');
ok((await troll.getByText('Details').count()) === 0, 'Keine Knopfreihe mit „Details“ mehr');

await troll.getByLabel('Mehr').click();
await warte(400);
await foto('2-menue');
const menue = p.locator('[role=menu]');
ok((await menue.getByText('Ausgabe hinzufügen').count()) === 1 && (await menue.getByText('Löschen').count()) === 1, '„…“ öffnet das Menü mit allen Aktionen');
await p.getByRole('button', { name: 'Abbrechen' }).click();
await warte(400);

// Wischen nach links: Löschen / Details
await wischen(troll, -180);
await foto('3-links');
const loeschKnopf = troll.locator('.rechts-seite button', { hasText: 'Löschen' });
ok(await loeschKnopf.isVisible() && (await troll.locator('.rechts-seite button', { hasText: 'Details' }).isVisible()), 'Ein Stück nach links wischen zeigt „Löschen“ und „Details“');
await loeschKnopf.click();
await warte(600);
ok((await p.locator('.ein', { hasText: 'Trolltunga' }).count()) === 0, 'Ein Tipp auf „Löschen“ löscht');
await p.getByRole('button', { name: 'Rückgängig' }).click();
await warte(800);
ok((await p.locator('.ein', { hasText: 'Trolltunga' }).count()) === 1, 'Rückgängig holt den Eintrag zurück');

// Ganz nach links durchziehen öffnet die Details
await wischen(troll, -330, '3b-durchziehen');
ok((await p.locator('.dialog', { hasText: 'Wo?' }).count()) === 1, 'Durchziehen nach links öffnet die Details');
await p.getByRole('button', { name: 'Abbrechen' }).click();
await warte(500);

// Wischen nach rechts: Hinzufügen
const cider = p.locator('.ein', { hasText: 'Cider-Probe' });
await cider.scrollIntoViewIfNeeded();
await wischen(cider, 160);
await foto('4-rechts');
ok((await p.locator('[role=menu]').getByText('Fotos hinzufügen').count()) === 1, 'Nach rechts wischen öffnet „Hinzufügen“');
await p.locator('[role=menu]').getByText('Ausgabe hinzufügen').click();
await warte(900);
await foto('5-ausgabe');
ok((await p.locator('.kosten-zeile').count()) === 1, '„Ausgabe hinzufügen“ öffnet den Eintrag mit leerer Ausgabe-Zeile');
// „Sonstiges“ mit eigener Notiz
await p.locator('.kosten-zeile select').first().selectOption('sonstig');
await p.locator('.kosten-zeile input').fill('5');
await p.getByLabel('Wofür').fill('Waschmaschine');
await p.getByRole('button', { name: 'Speichern' }).click();
await warte(700);
ok((await cider.locator('.ein-meta').innerText()).includes('Waschmaschine 5'), 'Sonstige Ausgabe zeigt ihre Notiz („Waschmaschine 5 €“)');
await warte(500);

// Senkrecht scrollen darf nicht wischen
const vorher = await p.locator('.ein .vorne[style*=translate]').count();
ok(vorher === 0, 'Keine Zeile bleibt verschoben');

// „+“ oben, sobald „Eintrag hinzufügen“ unten nicht zu sehen ist; Reise vorbelegt; „Fotos“ als Wahl
await p.goto(BASIS + '#/reise/bsp-no25');
await warte(1500);
await p.locator('.seite').evaluate((e) => e.closest('.inhalt')?.scrollTo(0, 0));
await warte(400);
const plus = p.locator('.kopf').getByRole('button', { name: 'Eintrag hinzufügen' });
ok((await plus.count()) === 1, '„+“ oben erscheint, wenn der untere Knopf nicht zu sehen ist');
await plus.click();
await warte(600);
const wahl = await p.locator('.dialog select').first().evaluate((e) => e.options[e.selectedIndex]?.text ?? '');
ok(wahl.includes('Norwegen'), 'Neuer Eintrag: offene Reise ist vorbelegt (' + wahl + ')');
ok((await p.locator('.dialog .wahl-typ button', { hasText: 'Fotos' }).count()) === 1, 'Neuer Eintrag bietet „Fotos“ an');
await p.locator('.dialog').getByRole('button', { name: 'Abbrechen' }).click();
await warte(500);
await p.locator('button.hier').click();
await warte(1500);
const wahl2 = await p.locator('.dialog select').first().evaluate((e) => e.options[e.selectedIndex]?.text ?? '');
ok(wahl2.includes('Norwegen'), '„Hier eintragen“: offene Reise ist vorbelegt (' + wahl2 + ')');
await p.keyboard.press('Escape');
await warte(500);

// Fahrzeit selbst angeben (Stau), leeren, berechnete zurückholen
{
	await p.goto(BASIS + '#/reise/bsp-no25');
	await warte(1500);
	const fahrt = p.locator('.ein', { hasText: 'Jørpeland → Odda' });
	const details = async () => {
		if ((await fahrt.locator('.ein-knopf').getAttribute('aria-expanded')) !== 'true') await fahrt.locator('.ein-knopf').click();
		await warte(300);
		await fahrt.locator('.aktionen').getByLabel('Mehr').click();
		await warte(300);
		await p.getByRole('menuitem', { name: 'Details', exact: true }).click();
		await warte(600);
	};
	await details();
	await p.getByLabel('Stunden').fill('6');
	await p.getByLabel('Minuten').fill('15');
	await p.screenshot({ path: 'tools/bilder/zeitleiste-fahrzeit.png' });
	await p.getByRole('button', { name: 'Speichern' }).click();
	await warte(700);
	ok((await fahrt.locator('.ein-meta').innerText()).includes('6 h 15 min'), 'Eigene Fahrzeit (Stau) wird angezeigt');
	await details();
	await p.getByLabel('Fahrzeit leeren').click();
	await p.getByRole('button', { name: 'Speichern' }).click();
	await warte(700);
	ok(!/\d+ h/.test(await fahrt.locator('.ein-meta').innerText()), 'Fahrzeit geleert: keine Zeit mehr angezeigt');
	await details();
	await p.getByRole('button', { name: /Berechnete Zeit nehmen/ }).click();
	await p.getByRole('button', { name: 'Speichern' }).click();
	await warte(700);
	ok((await fahrt.locator('.ein-meta').innerText()).includes('3 h 38 min'), 'Berechnete Zeit wieder da');
}

// Aus der Suche direkt zum gefundenen Eintrag (aufgeklappt und sichtbar)
await p.goto(BASIS + '#/suche');
await warte(1000);
await p.locator('input[type=search]').fill('Beine am Ende');
await warte(600);
await p.locator('a', { hasText: 'Trolltunga' }).first().click();
await warte(1500);
await foto('7-suche');
const ziel = p.locator('.ein.markiert', { hasText: 'Trolltunga' });
const box = await ziel.boundingBox();
ok(!!box && box.y > 0 && box.y + 40 < 812, 'Aus der Suche: Eintrag ist markiert und im Blick');

// Fotoalbum: Foto-Ebene nur dort automatisch an, danach wieder wie vorher
await p.goto(BASIS + '#/');
await warte(1200);
const pinsVorher = await p.locator('.fpin').count();
await p.goto(BASIS + '#/fotos');
await warte(1500);
ok(await bis(async () => (await p.locator('.fpin').count()) > 0), 'Im Fotoalbum stehen die Fotos auf der Karte');
await p.getByRole('link', { name: 'Reisen' }).click();
await warte(1200);
ok(await bis(async () => (await p.locator('.fpin').count()) === pinsVorher), 'Zurück bei den Reisen gilt wieder die vorige Einstellung');

// Großansicht: seitlich wischen (leicht schräg) blättert, ohne zu schließen
await p.goto(BASIS + '#/fotos');
await warte(1200);
await p.locator('.raster button').first().click();
await warte(600);
const gross = p.locator('.gross');
const box2 = await gross.boundingBox();
const t2 = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
await t2('touchStart', 300, 400);
for (let i = 1; i <= 10; i++) {
	await t2('touchMove', 300 - i * 20, 400 + i * 6);
	await warte(16);
}
await t2('touchEnd', 100, 460);
await warte(500);
ok((await gross.count()) === 1 && (await gross.innerText()).includes('2 von'), 'Schräg seitwärts wischen blättert weiter und schließt nicht');
// nach unten wischen schließt
await t2('touchStart', 200, 300);
for (let i = 1; i <= 10; i++) {
	await t2('touchMove', 200 + i * 2, 300 + i * 20);
	await warte(16);
}
await t2('touchEnd', 220, 500);
await warte(500);
ok((await p.locator('.gross').count()) === 0, 'Nach unten wischen schließt');
// Zoomen: zwei Finger auseinander → größer; vergrößert wischen blättert nicht; Doppeltippen → wieder ganz
await p.locator('.raster button').first().click();
await warte(600);
const skala = async () => p.locator('.gross img').evaluate((i) => new DOMMatrix(getComputedStyle(i).transform).a);
const zwei = (type, a, b2) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: a, y: 400, id: 1 }, { x: b2, y: 400, id: 2 }] });
await zwei('touchStart', 170, 205);
for (let i = 1; i <= 10; i++) {
	await zwei('touchMove', 170 - i * 8, 205 + i * 8);
	await warte(16);
}
await zwei('touchEnd');
await warte(400);
ok((await skala()) > 2, `Zwei Finger auseinander: Foto vergrößert (×${(await skala()).toFixed(1)})`);
const zaehler = await p.locator('.gross').innerText();
await t2('touchStart', 300, 400);
for (let i = 1; i <= 10; i++) {
	await t2('touchMove', 300 - i * 20, 400);
	await warte(16);
}
await t2('touchEnd', 100, 400);
await warte(400);
ok((await p.locator('.gross').innerText()) === zaehler, 'Vergrößert: Wischen verschiebt das Bild statt zu blättern');
for (const _ of [1, 2]) {
	await t2('touchStart', 200, 300);
	await t2('touchEnd', 200, 300);
	await warte(80);
}
await warte(400);
ok(Math.abs((await skala()) - 1) < 0.01, 'Doppeltippen: wieder ganz');
await p.keyboard.press('Escape');
await warte(400);
// „Auf der Karte“ macht das Blatt klein
await p.locator('.raster button').first().click();
await warte(600);
await p.getByRole('button', { name: 'Auf der Karte' }).click();
await warte(900);
await foto('8-auf-der-karte');
const blatt = await p.locator('.raster').first().boundingBox();
ok(!blatt || blatt.y > 600, '„Auf der Karte“: Blatt ist klein, die Karte hat den Platz');

// Blatt halb offen: Liste scrollt, Reiter-Leiste zieht das Blatt, ganz oben nach unten verkleinert
{
	const q = await (await b.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, locale: 'de-DE', hasTouch: true, isMobile: true })).newPage();
	const c = await q.context().newCDPSession(q);
	const zug = async (x, y0, y1) => {
		const t = (type, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
		await t('touchStart', y0);
		for (let i = 1; i <= 12; i++) {
			await t('touchMove', y0 + ((y1 - y0) * i) / 12);
			await q.waitForTimeout(16);
		}
		await t('touchEnd', y1);
		await q.waitForTimeout(700);
	};
	const griffY = async () => Math.round((await q.locator('.griff').boundingBox()).y);
	await q.goto(BASIS);
	await q.waitForTimeout(2500);
	await q.getByText('Beispielreisen laden').click();
	await q.waitForTimeout(1800);
	const halb = await griffY();
	await zug(187, 700, 450);
	const scroll = await q.locator('.inhalt').evaluate((e) => e.scrollTop);
	ok(scroll > 100 && Math.abs((await griffY()) - halb) < 5, `Halb offen: Liste scrollt (${scroll} px), Blatt bleibt halb`);
	await q.locator('.inhalt').evaluate((e) => e.scrollTo(0, 0));
	await q.waitForTimeout(300);
	const reiter = await q.locator('.reiter').boundingBox();
	await zug(60, reiter.y + 20, reiter.y - 300);
	ok((await griffY()) < halb - 200, 'An der Reiter-Leiste nach oben ziehen: Blatt wird groß');
	await zug(187, 500, 800);
	ok((await griffY()) > 300, 'Ganz oben nach unten wischen: Blatt wird kleiner');
	await q.context().close();
}

await b.close();

// PC: Rechtsklick öffnet das Menü an der Maus
const b2 = await chromium.launch();
const q = await (await b2.newContext({ viewport: { width: 1280, height: 800 }, locale: 'de-DE' })).newPage();
await q.goto(BASIS);
await q.waitForTimeout(2500);
await q.getByText('Beispielreisen laden').click();
await q.waitForTimeout(1500);
await q.locator('a.reise').nth(1).click();
await q.waitForTimeout(1500);
await q.locator('.ein', { hasText: 'Trolltunga' }).click({ button: 'right' });
await q.waitForTimeout(300);
await q.screenshot({ path: 'tools/bilder/zeitleiste-6-pc.png' });
ok((await q.locator('.schwebend[role=menu]').count()) === 1, 'PC: Rechtsklick öffnet das Menü an der Maus');
await q.keyboard.press('Escape');
ok(await bis(async () => (await q.locator('.schwebend').count()) === 0), 'PC: Esc schließt das Menü');

// Tastatur: Pfeile innerhalb der Zeitleiste, Kontextmenü-Taste, Menü mit Pfeilen bedienen
const erster = q.locator('.zeitleiste .ein-knopf').first();
await erster.focus();
const gruppe = '.zeitleiste .ein-knopf, .zeitleiste .fotoreihe button, .zeitleiste .aktionen button';
await q.keyboard.press('ArrowDown');
const pos = await q.evaluate((g) => [...document.querySelectorAll(g)].indexOf(document.activeElement), gruppe);
ok(pos === 1, 'Tastatur: Pfeil runter geht zum nächsten Element der Zeitleiste');
ok((await q.locator('.zeitleiste').locator('[tabindex="0"]').count()) === 1, 'Tastatur: in der Zeitleiste ist nur ein Element per Tab erreichbar');
await q.keyboard.press('ArrowUp');
await q.keyboard.press('Shift+F10');
await q.waitForTimeout(300);
ok((await q.locator('.schwebend').count()) === 1 && (await q.evaluate(() => document.activeElement?.getAttribute('role'))) === 'menuitem', 'Tastatur: Umschalt+F10 öffnet das Menü, Fokus auf dem ersten Punkt');
await q.keyboard.press('ArrowDown');
await q.keyboard.press('Escape');
await q.waitForTimeout(300);
ok((await q.evaluate(() => !!document.activeElement?.closest('.zeitleiste'))), 'Tastatur: nach Esc ist der Fokus wieder in der Zeitleiste');
await q.screenshot({ path: 'tools/bilder/zeitleiste-9-tastatur.png' });

// Fotoalbum: Pfeile im Raster
await q.goto(BASIS + '#/fotos');
await q.waitForTimeout(1500);
await q.locator('.raster button').first().focus();
await q.keyboard.press('ArrowRight');
const idx = await q.evaluate(() => [...document.querySelectorAll('.raster button')].indexOf(document.activeElement));
ok(idx === 1, 'Tastatur: Pfeil rechts im Fotoalbum geht zum nächsten Foto');
await q.keyboard.press('ArrowDown');
const idx2 = await q.evaluate(() => [...document.querySelectorAll('.raster button')].indexOf(document.activeElement));
ok(idx2 > 1, 'Tastatur: Pfeil runter geht eine Reihe tiefer (' + idx2 + ')');

// PC: Foto per Ziehen einem Eintrag zuordnen
await q.goto(BASIS + '#/reise/bsp-no25');
await q.waitForTimeout(1800);
const ciderPc = q.locator('.ein', { hasText: 'Cider-Probe' });
const vorherBilder = await ciderPc.locator('.beim-eintrag img').count();
// loses Foto vom selben Tag (liegt direkt darüber) auf den Ausflug ziehen
const tagCider = q.locator('li.tag', { has: ciderPc });
await tagCider.scrollIntoViewIfNeeded();
await tagCider.locator('.lose button img').first().dragTo(ciderPc.locator('.ein-titel'));
await q.waitForTimeout(800);
ok((await ciderPc.locator('.beim-eintrag img').count()) === vorherBilder + 1, 'PC: Foto auf einen Eintrag gezogen steht jetzt dort');

// auch aus dem Fotostreifen oben: auf den ersten Eintrag direkt darunter ziehen
const rolig = q.locator('.ein.typ-stay', { hasText: 'Roligheden Camping' });
await q.locator('.leiste-inhalt').evaluate((e) => e.scrollTo(0, 0));
await q.waitForTimeout(300);
const vorherRolig = await rolig.locator('.beim-eintrag img').count();
await q.locator('.streifen button img').first().dragTo(rolig.locator('.ein-titel'));
await q.waitForTimeout(800);
ok((await rolig.locator('.beim-eintrag img').count()) === vorherRolig + 1, 'PC: Foto aus dem Fotostreifen auf einen Eintrag gezogen');

await b2.close();

console.log(fehler.length ? '\nFEHLER:\n' + fehler.join('\n') : '\nAlles gut.');
process.exit(fehler.length ? 1 : 0);
