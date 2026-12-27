/*
  Abläufe für unterwegs:
  - „Weiterfahren“: aktuelle Übernachtung mit heute abschließen (Nächte stimmen) und eine offene Fahrt beginnen.
  - Am Ziel schließt die nächste Übernachtung die offene Fahrt ab (siehe EintragFormular).
  - Nächte automatisch: Kommt eine neue Übernachtung dazu, wird die vorige auf die richtige Nächtezahl gesetzt.
  - Ziele in der Nähe: vom GPS-Standort aus, sonst von der aktuellen Übernachtung der laufenden Reise.
  - Fahrt-Modus: „Fahrt starten“ legt eine offene Fahrt an (Start = Standort), „Stopp hier“ trägt mit einem Tipp
    einen Stopp ein (Ort und Uhrzeit, Daten wie Fotos, Kilometerstand, Tanken später in den Details),
    „Fahrt beenden“ setzt das Ziel; die Route führt durch die Stopps.
*/
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { daten } from '#lib/db/daten.svelte.ts';
import { eintraegeVon, laufendeReise, letzteUebernachtung, stoppsVon } from '#lib/auswertung.ts';
import { ui } from '#lib/ui.svelte.ts';
import { abstand, standort } from '#lib/geo.ts';
import { ortsname } from '#lib/geo/dienste.ts';
import { routeErneuern, routeNachtragen } from '#lib/geo/routen.ts';
import { heute } from '#lib/datum.ts';
import type { Eintrag, Ort, Ziel } from '#lib/db/typen.ts';

/** Übernachtung, an der man gerade steht (letzte Übernachtung der laufenden Reise, schon begonnen) */
export function aktuelleUebernachtung(): Eintrag | undefined {
	const r = laufendeReise();
	if (!r) return undefined;
	const liste = eintraegeVon(r.id).filter((e) => e.datum <= heute());
	const i = liste.findLastIndex((e) => e.typ === 'stay');
	if (i < 0) return undefined;
	// steht danach schon eine Fahrt, ist man nicht mehr dort
	return liste.slice(i + 1).some((e) => e.typ === 'drive') ? undefined : liste[i];
}

/** Begonnene Fahrt ohne Ziel (nach „Weiterfahren“) */
export function offeneFahrt(reise: string): Eintrag | undefined {
	return eintraegeVon(reise)
		.filter((e) => e.typ === 'drive' && e.von && !e.nach)
		.at(-1);
}

/** Nächtezahl einer Übernachtung so setzen, dass sie bis zum Tag `bis` reicht. Gibt true zurück, wenn geändert. */
export async function naechteBis(s: Eintrag, bis: string): Promise<boolean> {
	const n = differenceInCalendarDays(parseISO(bis), parseISO(s.datum));
	if (n < 1 || n === (s.naechte ?? 1)) return false;
	await daten.speichern('eintraege', { ...s, naechte: n });
	return true;
}

/** „Weiterfahren“: Übernachtung mit heute abschließen und eine offene Fahrt beginnen */
export async function weiterfahren(s: Eintrag): Promise<Eintrag> {
	const h = heute();
	await naechteBis(s, h);
	const start = s.ort ?? daten.platz(s.platz)?.ort;
	return daten.speichern('eintraege', {
		reise: s.reise,
		typ: 'drive',
		titel: `${start?.name ?? s.titel} → …`,
		datum: h,
		zeit: format(new Date(), 'HH:mm:ss'),
		von: start
	});
}

const jetzt = () => format(new Date(), 'HH:mm:ss');

/** Offene Fahrt der laufenden Reise (für den Fahrt-Modus überall in der App) */
export function laufendeFahrt(): Eintrag | undefined {
	const r = laufendeReise();
	return r ? offeneFahrt(r.id) : undefined;
}

/**
 * Aktueller Standort mit Ortsnamen. Ohne GPS: undefined (dann bleibt der Ort leer und lässt sich in den Details setzen).
 * Ohne Internet fehlt nur der Name – den trägt `ortsnamenNachtragen` später nach.
 */
export async function hierJetzt(): Promise<Ort | undefined> {
	try {
		const p = await standort();
		const { latitude: lat, longitude: lng, accuracy } = p.coords;
		ui.ich = { lat, lng, genau: accuracy };
		try {
			return { lat, lng, ...(await ortsname(lat, lng)) };
		} catch {
			return { lat, lng };
		}
	} catch {
		return undefined;
	}
}

/** „Fahrt starten“ ohne Übernachtung davor: offene Fahrt ab dem Standort */
export function fahrtStarten(reise: string, von: Ort | undefined): Promise<Eintrag> {
	return daten.speichern('eintraege', {
		reise,
		typ: 'drive',
		titel: `${von?.name ?? 'Start'} → …`,
		datum: heute(),
		zeit: jetzt(),
		von
	});
}

/** „Stopp hier“: Stopp zur Fahrt mit Ort und Uhrzeit; die Straßenroute bis hierher wird gleich berechnet */
export async function stoppEintragen(fahrt: Eintrag, ort: Ort | undefined): Promise<Eintrag> {
	const s = await daten.speichern('eintraege', {
		reise: fahrt.reise,
		typ: 'stop',
		fahrt: fahrt.id,
		titel: ort?.name ?? 'Stopp',
		datum: heute(),
		zeit: jetzt(),
		ort
	});
	if (ort) routeErneuern(fahrt.id);
	return s;
}

/** Offene Fahrt hier beenden: Ziel setzen, Straßenroute (durch die Stopps) berechnen */
export async function fahrtBeenden(fahrt: Eintrag, nach: Ort): Promise<Eintrag> {
	const e = await daten.speichern('eintraege', { ...fahrt, nach, titel: fahrt.titel.replace(/→ …$/, `→ ${nach.name ?? 'Ziel'}`), routeOk: false });
	routeNachtragen(e.id);
	return e;
}

/** „Stopp hier“ mit Rückmeldung: Standort holen, Stopp eintragen, Hinweis mit „Details“ (Fotos, Kilometerstand, Tanken …) */
export async function stoppHier(fahrt: Eintrag, ort?: Ort): Promise<Eintrag> {
	if (!ort) ui.zeige('Standort wird ermittelt …', undefined, 15000);
	const hier = ort ?? (await hierJetzt());
	const s = await stoppEintragen(fahrt, hier);
	ui.zeige(
		hier ? `Stopp eingetragen${hier.name ? ` in ${hier.name}` : ''}` : 'Stopp ohne Standort eingetragen – Ort in den Details setzen',
		() => (ui.dialog = { art: 'eintrag', id: s.id }),
		8000,
		'Details'
	);
	return s;
}

/** „Fahrt hier beenden“ mit Rückmeldung; ohne Standort gleich die Details zum Eintragen des Ziels öffnen */
export async function fahrtHierBeenden(fahrt: Eintrag, ort?: Ort): Promise<void> {
	if (!ort) ui.zeige('Standort wird ermittelt …', undefined, 15000);
	const hier = ort ?? (await hierJetzt());
	if (!hier) {
		ui.zeige('Kein Standort – trag das Ziel bitte selbst ein');
		ui.dialog = { art: 'eintrag', id: fahrt.id };
		return;
	}
	await fahrtBeenden(fahrt, hier);
	ui.zeige(`Fahrt beendet${hier.name ? ` in ${hier.name}` : ''} – die Route wird berechnet`);
}

/**
 * Eintrag löschen. Eine Fahrt nimmt ihre Stopps mit (Rückgängig holt alles zurück);
 * fällt ein Stopp weg, wird die Route der Fahrt neu berechnet.
 */
export async function eintragLoeschen(e: Eintrag): Promise<() => Promise<void>> {
	const stopps = e.typ === 'drive' ? stoppsVon(e.id) : [];
	const zurueck = await daten.loeschenAlle([['eintraege', e.id], ...stopps.map((s): ['eintraege', string] => ['eintraege', s.id])]);
	if (e.typ === 'stop') routeErneuern(e.fahrt);
	return async () => {
		await zurueck();
		if (e.typ === 'stop') routeErneuern(e.fahrt);
	};
}

/**
 * Ungefähr hier: GPS (falls schon ermittelt), sonst während einer laufenden Reise
 * der Ort der aktuellen bzw. letzten Übernachtung. Außerhalb einer Reise ohne GPS: nichts.
 */
export function ungefaehrHier(): { lat: number; lng: number } | undefined {
	if (ui.ich) return ui.ich;
	const r = laufendeReise();
	if (!r) return undefined;
	return (aktuelleUebernachtung() ?? letzteUebernachtung(r.id, heute()))?.ort;
}

/** Gemerkte (offene) Ziele im Umkreis, nächste zuerst */
export function zieleInDerNaehe(radius = 50_000): { ziel: Ziel; m: number }[] {
	const hier = ungefaehrHier();
	if (!hier) return [];
	return daten.ziele
		.filter((z) => !z.erledigt)
		.map((z) => ({ ziel: z, m: abstand(hier, z.ort) }))
		.filter((x) => x.m <= radius)
		.sort((a, b) => a.m - b.m);
}

/** „800 m“ / „12 km“ */
export const entfernungText = (m: number) => (m < 1000 ? `${Math.round(m / 50) * 50} m` : `${Math.round(m / 1000).toLocaleString('de-DE')} km`);
