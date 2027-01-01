// Test: Fahrt-Modus (Fahrt starten, „Stopp hier“, Stopp-Details, Fahrt beenden, Route durch die Stopps, Stopps in den Fahrt-Details),
// Verschieben in der Zeitleiste (Früher/Später, auf den Vortag) und Löschen einer Fahrt samt Stopps.
// Aufruf: node tools/fahrt-test.mjs   (Dev-Server auf :5173; BROWSER=chromium, falls WebKit fehlt)
import { webkit, chromium } from 'playwright';
import { format, addDays } from 'date-fns';

const BASIS = process.env.URL ?? 'http://localhost:5173/';
const b = await (process.env.BROWSER === 'chromium' ? chromium : webkit).launch();
const ORTE = {
	sipplingen: { latitude: 47.796, longitude: 9.097, accuracy: 10 },
	ravensburg: { latitude: 47.782, longitude: 9.611, accuracy: 10 },
	memmingen: { latitude: 47.987, longitude: 10.181, accuracy: 10 },
	erding: { latitude: 48.306, longitude: 11.907, accuracy: 10 }
};
const ctx = await b.newContext({
	viewport: { width: 375, height: 812 },
	deviceScaleFactor: 2,
	hasTouch: true,
	geolocation: ORTE.sipplingen,
	permissions: ['geolocation'],
	locale: 'de-DE'
});
const p = await ctx.newPage();
const fehler = [];
p.on('pageerror', (e) => fehler.push(e.message));
p.on('console', (m) => m.type() === 'error' && !/access control|Failed to load/.test(m.text()) && fehler.push(m.text()));
const ok = (bed, text) => (console.log((bed ? '✓ ' : '✗ ') + text), bed || fehler.push('Prüfung: ' + text));
const foto = (n) => p.screenshot({ path: `tools/bilder/fahrt-${n}.png` });
const warte = (ms) => p.waitForTimeout(ms);
async function voll() {
	await p.locator('.griff').click();
	await warte(250);
	if (!(await p.locator('.sheet[data-hoehe="voll"]').count())) await p.locator('.griff').click();
	await warte(450);
}
async function klein() {
	while ((await p.locator('.sheet[data-hoehe="voll"]').count()) > 0) {
		await p.locator('.griff').click();
		await warte(400);
	}
}
const stoppTitel = async () => (await p.locator('.typ-stop .ein-titel').allInnerTexts()).map((t) => t.trim());
/** „…“-Menü eines Eintrags öffnen und einen Punkt wählen */
async function menue(eintrag, punkt) {
	// nur aufklappen, wenn noch zu (nach dem Speichern ist der Eintrag schon offen)
	if ((await eintrag.locator('.ein-knopf').getAttribute('aria-expanded')) !== 'true') await eintrag.locator('.ein-knopf').click();
	await warte(300);
	await eintrag.getByRole('button', { name: 'Mehr' }).click();
	await warte(300);
	await p.getByRole('menuitem', { name: punkt, exact: true }).click();
	await warte(400);
}

await p.goto(BASIS);
await warte(2500);

// --- Reise seit gestern ---
await voll();
await p.getByRole('button', { name: 'Neue Reise' }).first().click();
await p.locator('input[placeholder^="z. B. Norwegen"]').fill('Fahrt-Test');
await p.locator('input[type="date"]').first().fill(format(addDays(new Date(), -1), 'yyyy-MM-dd'));
await p.getByRole('button', { name: 'Anlegen' }).click();
await warte(1200);

// --- Fahrt starten (ohne Übernachtung davor) ---
await klein();
await p.locator('button.hier', { hasText: 'Hier eintragen' }).click();
await warte(3500);
ok((await p.locator('.weiterfahren', { hasText: 'Fahrt starten' }).count()) === 1, '„Fahrt starten“ wird angeboten');
await foto('1-starten-angebot');
await p.locator('.weiterfahren', { hasText: 'Fahrt starten' }).click();
await warte(1200);
ok((await p.locator('button.hier.stopp').count()) === 1, 'Knopf „Stopp hier“ erscheint neben „Eintragen“');
await foto('2-unterwegs');

// --- zwei Stopps per Tipp ---
await ctx.setGeolocation(ORTE.ravensburg);
await p.locator('button.hier.stopp').click();
await warte(3500);
ok((await p.locator('.dialog', { hasText: 'Wofür habt ihr angehalten?' }).count()) === 1, 'Nach „Stopp hier“: Schnellauswahl „Wofür?“');
await foto('2b-wofuer');
await p.locator('.dialog .anlaesse').getByRole('button', { name: 'Pause' }).click();
await warte(800);
const pauseHinweis = (await p.locator('.hinweis').allInnerTexts()).join(' ').replace(/\s+/g, ' ');
ok((await p.locator('.dialog').count()) === 0 && /Pause in Ravensburg eingetragen.*Foto/.test(pauseHinweis), `„Pause“ schließt mit Hinweis: „${pauseHinweis}“ (dialoge: ${await p.locator('.dialog').count()})`);
await ctx.setGeolocation(ORTE.memmingen);
await warte(6000); // Standort darf bis 5 s alt sein (maximumAge) – sonst käme noch Ravensburg
await p.locator('button.hier.stopp').click();
await warte(3500);
await p.locator('.dialog .anlaesse').getByRole('button', { name: 'Tanken' }).click();
await warte(800);
ok(
	(await p.locator('.dialog .info', { hasText: 'Stopp auf der Fahrt' }).count()) === 1 && (await p.locator('.dialog .kosten-zeile').count()) === 1,
	'„Tanken“ öffnet die Details mit einer Tank-Ausgabe'
);
await p.locator('.dialog').getByRole('button', { name: 'Abbrechen' }).click();
await warte(500);
await voll();
const titelNachWahl = await stoppTitel();
ok(titelNachWahl.join(',') === 'Pause,Tanken', `Titel aus der Schnellauswahl: ${titelNachWahl.join(', ')}`);
ok((await p.locator('.typ-stop .sym svg').count()) === 2, 'Stopps mit Anlass-Symbol');
ok((await p.locator('.typ-stop').count()) === 2, `Zwei Stopps in der Zeitleiste: ${(await stoppTitel()).join(', ')}`);
const offen = await p.locator('.typ-drive .ein-meta').first().innerText();
ok(offen.includes('unterwegs') && offen.includes('2 Stopps') && /bisher [\d.]+ km/.test(offen), `Offene Fahrt mit Straßenroute bis zum letzten Stopp: „${offen.trim()}“`);
ok((await p.locator('.fahrtleiste').count()) === 1, 'Fahrt-Leiste (Stopp hier / Fahrt beenden) an der offenen Fahrt');
await foto('3-zwei-stopps');

// --- Daten zum Stopp: Kilometerstand, Liter, Tanken ---
await menue(p.locator('.typ-stop').first(), 'Details');
await warte(400);
ok((await p.locator('.dialog input[type="time"]').count()) === 1, 'Stopp-Formular hat ein Uhrzeit-Feld');
const zahlFeld = (name) => p.locator('.dialog').getByRole('spinbutton', { name: { Kilometerstand: 'km', Getankt: 'Liter' }[name], exact: true });
await zahlFeld('Kilometerstand').fill('48210');
await zahlFeld('Getankt').fill('62.5');
await p.locator('.dialog').getByRole('button', { name: /Tanken, Maut/ }).click();
await warte(200);
await p.locator('.dialog .kosten-zeile input').last().fill('98.40');
await foto('4-stopp-details');
await p.locator('.dialog').getByRole('button', { name: 'Speichern' }).click();
await warte(1200);
const stoppMeta = await p.locator('.typ-stop .ein-meta').first().innerText();
ok(/48\.210 km/.test(stoppMeta) && /62,5 Liter/.test(stoppMeta) && /Tanken/.test(stoppMeta), `Stopp zeigt „${stoppMeta.trim()}“`);
ok((await p.locator('.kosten', { hasText: 'Tanken' }).count()) === 1, 'Tanken am Stopp zählt in den Reisekosten');

// --- zweiter Tankstopp → Verbrauch (Volltank-Methode): 11 l auf 100 km ---
await menue(p.locator('.typ-stop').nth(1), 'Details');
await warte(400);
await zahlFeld('Kilometerstand').fill('48310');
await zahlFeld('Getankt').fill('11');
await p.locator('.dialog').getByRole('button', { name: 'Speichern' }).click();
await warte(1000);
const meta2 = await p.locator('.typ-stop .ein-meta').nth(1).innerText();
ok(meta2.includes('11,0 l/100 km'), `Verbrauch am Stopp: „${meta2.trim()}“`);
const verbrauch = (await p.locator('.verbrauch').innerText()).replace(/\s+/g, ' ');
ok(verbrauch.includes('11,0 l/100 km') && verbrauch.includes('100 km'), `Verbrauch der Reise: „${verbrauch}“`);
await foto('4b-verbrauch');

// --- Fahrt beenden ---
await ctx.setGeolocation(ORTE.erding);
await p.locator('.fahrtleiste .ende').click();
await warte(9000);
const fahrt = (await p.locator('.typ-drive').first().innerText()).replaceAll('\n', ' | ');
ok(!fahrt.includes('unterwegs') && /km/.test(fahrt) && fahrt.includes('2 Stopps'), `Fahrt beendet, Route berechnet: „${fahrt}“`);
ok((await p.locator('button.hier.stopp').count()) === 0, '„Stopp hier“ verschwindet nach dem Ende der Fahrt');
await foto('5-beendet');

// --- Stopps in den Details der Fahrt ---
await menue(p.locator('.typ-drive').first(), 'Details');
await warte(500);
const liste = (await p.locator('.dialog .stopp').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim());
ok(liste.length === 2 && liste[1].includes('11,0 l/100 km'), `Details der Fahrt zeigen die Stopps: ${liste.join(' | ')}`);
ok(liste.every((x) => /\+\d+ km/.test(x)), 'Strecke seit dem vorigen Halt an jedem Stopp (+… km)');
ok((await p.locator('.dialog').getByRole('button', { name: 'Stopp nachtragen' }).count()) === 1, '„Stopp nachtragen“ in den Details der Fahrt');
await foto('5b-fahrt-details');
await p.locator('.dialog .stopp').first().click();
await warte(600);
ok((await p.locator('.dialog .info', { hasText: 'Stopp auf der Fahrt' }).count()) === 1, 'Stopp antippen öffnet seine Details');
await p.locator('.dialog').getByRole('button', { name: 'Abbrechen' }).click();
await warte(500);

// --- Verschieben ---
const vorher = await stoppTitel();
await menue(p.locator('.typ-stop').nth(1), 'Verschieben');
ok((await p.locator('.schiebeleiste').count()) === 1, 'Verschieben-Leiste mit Pfeilen');
await foto('6-verschieben');
await p.locator('.schiebeleiste').getByRole('button', { name: 'Früher' }).click();
await warte(700);
const nachher = await stoppTitel();
ok(nachher[0] === vorher[1] && nachher[1] === vorher[0], `Reihenfolge getauscht: ${vorher.join(', ')} → ${nachher.join(', ')}`);
// weiter nach oben: vor die Fahrt, dann auf den Vortag
await p.locator('.schiebeleiste').getByRole('button', { name: 'Früher' }).click();
await warte(700);
const reihe = await p.locator('.tag').last().locator('.ein .ein-titel').allInnerTexts();
ok(reihe[0].trim() === vorher[1], `Stopp steht jetzt vor der Fahrt: ${reihe.map((x) => x.trim()).join(' | ')}`);
await p.locator('.schiebeleiste').getByRole('button', { name: 'Früher' }).click();
await warte(900);
ok((await p.locator('.tag').count()) === 2 && (await p.locator('.tag').first().locator('.typ-stop').count()) === 1, 'Stopp ist auf den Vortag gerutscht');
ok(await p.locator('.schiebeleiste').getByRole('button', { name: 'Früher' }).isDisabled(), '„Früher“ am ersten Reisetag gesperrt');
await p.locator('.schiebeleiste').getByRole('button', { name: 'Später' }).click();
await warte(900);
ok((await p.locator('.tag').count()) === 1, 'Mit „Später“ wieder zurück auf heute');
await p.locator('.schiebeleiste .fertig').click();
await warte(400);
ok((await p.locator('.schiebeleiste').count()) === 0, '„Fertig“ beendet das Verschieben');

// --- Fahrt löschen nimmt Stopps mit, Rückgängig holt sie zurück ---
await menue(p.locator('.typ-drive').first(), 'Löschen');
await p.locator('.hinweis', { hasText: 'gelöscht' }).waitFor({ timeout: 5000 }).catch(() => {});
ok((await p.locator('.typ-stop').count()) === 0 && (await p.locator('.hinweis', { hasText: '2 Stopps' }).count()) === 1, 'Fahrt samt Stopps gelöscht');
await p.locator('.hinweis').getByRole('button').first().click();
await warte(900);
ok((await p.locator('.typ-stop').count()) === 2 && (await p.locator('.typ-drive').count()) === 1, 'Rückgängig: Fahrt und Stopps wieder da');
await foto('7-ende');

// --- PC: Eintrag per Ziehen umsortieren ---
const pc = await b.newContext({ viewport: { width: 1280, height: 860 }, locale: 'de-DE' });
const q = await pc.newPage();
q.on('pageerror', (e) => fehler.push(e.message));
await q.goto(BASIS);
await q.waitForTimeout(2500);
await q.getByText('Beispielreisen laden').click();
await q.waitForTimeout(1500);
// Beispielreise mit Ausflügen öffnen; einen Ausflug an die obere Kante einer Fahrt (anderer Tag) ziehen
const links = await q.locator('a.reise').evaluateAll((l) => l.map((a) => a.getAttribute('href')));
for (const href of links) {
	await q.locator(`a.reise[href="${href}"]`).click();
	await q.waitForTimeout(1500);
	if ((await q.locator('.typ-outing').count()) && (await q.locator('.typ-drive').count())) break;
	await q.getByRole('button', { name: 'Zurück' }).or(q.getByRole('link', { name: 'Zurück' })).first().click();
	await q.waitForTimeout(800);
}
const ausflug = q.locator('.typ-outing').first();
const ausTitel = (await ausflug.locator('.ein-titel').innerText()).trim();
const zielTag = q.locator('.tag').filter({ has: q.locator('.typ-drive') }).filter({ hasNot: q.locator('.typ-outing') }).first();
const fahrtPc = zielTag.locator('.typ-drive').first();
const fahrtTitel = (await fahrtPc.locator('.ein-titel').innerText()).trim();
const tagText = (await zielTag.locator('.tagkopf').innerText()).replace(/\s+/g, ' ');
await ausflug.dragTo(fahrtPc, { targetPosition: { x: 60, y: 6 } }); // obere Kante = davor
await q.waitForTimeout(900);
const reihePc = (await q.locator('.tag').filter({ has: q.locator('.ein-titel', { hasText: fahrtTitel }) }).first().locator('.ein .ein-titel').allInnerTexts()).map((x) => x.trim());
ok(reihePc.indexOf(ausTitel) >= 0 && reihePc.indexOf(ausTitel) < reihePc.indexOf(fahrtTitel), `PC: „${ausTitel}“ vor „${fahrtTitel}“ gezogen (${tagText}: ${reihePc.join(' | ')})`);
ok((await q.locator('.hinweis', { hasText: 'jetzt am' }).count()) === 1, 'Hinweis auf den neuen Tag');
await q.screenshot({ path: 'tools/bilder/fahrt-8-pc-ziehen.png' });
await pc.close();

console.log(fehler.length ? '\nFEHLER:\n' + fehler.join('\n') : '\nAlles gut.');
await b.close();
process.exit(fehler.length ? 1 : 0);
