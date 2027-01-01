/*
  Geplante Reise als Route: die gemerkten Ziele einer Reise in eine Reihenfolge bringen.
  - Reihenfolge steht im Ziel (`ord`), ohne `ord` gilt die Reihenfolge des Anlegens.
  - „Reihenfolge vorschlagen“: kürzester Weg (nächster Nachbar von jedem möglichen Start, dann 2-opt) –
    für ein paar Dutzend Ziele mehr als genug.
  - Ungefähre Länge: Luftlinie. Auf Wunsch die echte Straßenroute (OSRM), gespeichert an der Reise
    (`planRoute`) mit einem Schlüssel aus den Punkten – ändert sich die Reihenfolge, gilt sie nicht mehr.
*/
import { daten } from '#lib/db/daten.svelte.ts';
import { abstand } from '#lib/geo.ts';
import { routeBerechnen } from '#lib/geo/dienste.ts';
import type { Reise, Ziel } from '#lib/db/typen.ts';

/** offene Ziele der Reise in geplanter Reihenfolge */
export function geplanteZiele(reise: string): Ziel[] {
	return daten.ziele
		.filter((z) => z.reise === reise && !z.erledigt)
		.map((z, i) => ({ z, i }))
		.sort((a, b) => (a.z.ord ?? 1e9 + a.i) - (b.z.ord ?? 1e9 + b.i))
		.map((x) => x.z);
}

/** Länge des Weges in Metern (Luftlinie) */
export function wegLaenge(ziele: Pick<Ziel, 'ort'>[]): number {
	let m = 0;
	for (let i = 1; i < ziele.length; i++) m += abstand(ziele[i - 1].ort, ziele[i].ort);
	return m;
}

/** Kürzeste Reihenfolge (offener Weg, Start frei) */
export function reihenfolgeVorschlagen<T extends Pick<Ziel, 'ort'>>(ziele: T[]): T[] {
	if (ziele.length < 3) return [...ziele];
	const d = ziele.map((a) => ziele.map((b) => abstand(a.ort, b.ort)));
	const laenge = (weg: number[]) => weg.slice(1).reduce((s, x, i) => s + d[weg[i]][x], 0);

	let bester: number[] = [];
	let besteLaenge = Infinity;
	for (let start = 0; start < ziele.length; start++) {
		const weg = [start];
		const frei = new Set(ziele.map((_, i) => i).filter((i) => i !== start));
		while (frei.size) {
			const letzter = weg[weg.length - 1];
			let naechster = -1;
			for (const k of frei) if (naechster < 0 || d[letzter][k] < d[letzter][naechster]) naechster = k;
			weg.push(naechster);
			frei.delete(naechster);
		}
		const l = laenge(weg);
		if (l < besteLaenge) [bester, besteLaenge] = [weg, l];
	}
	// 2-opt: Kreuzungen auflösen, solange es kürzer wird
	let besser = true;
	while (besser) {
		besser = false;
		for (let i = 0; i < bester.length - 1; i++) {
			for (let j = i + 1; j < bester.length; j++) {
				const neu = [...bester.slice(0, i), ...bester.slice(i, j + 1).reverse(), ...bester.slice(j + 1)];
				const l = laenge(neu);
				if (l < besteLaenge - 1) {
					[bester, besteLaenge] = [neu, l];
					besser = true;
				}
			}
		}
	}
	return bester.map((i) => ziele[i]);
}

/** Neue Reihenfolge speichern (nur geänderte Ziele) */
export async function reihenfolgeSpeichern(ziele: Ziel[]) {
	for (const [i, z] of ziele.entries()) if (z.ord !== i) await daten.speichern('ziele', { ...z, ord: i });
}

/**
 * Ein Ziel einen Platz nach oben (-1) oder unten (+1) schieben – mit seinem Nachbarn in der angezeigten Liste
 * (`sichtbar`; während einer Reise stehen Ziele in der Nähe in einem eigenen Abschnitt). Gespeichert wird die ganze Reihenfolge.
 */
export async function verschieben(reise: string, id: string, richtung: -1 | 1, sichtbar?: string[]) {
	const liste = geplanteZiele(reise);
	const reihe = sichtbar ?? liste.map((z) => z.id);
	const nachbar = reihe[reihe.indexOf(id) + richtung];
	const a = liste.findIndex((z) => z.id === id);
	const b = liste.findIndex((z) => z.id === nachbar);
	if (!nachbar || a < 0 || b < 0) return;
	[liste[a], liste[b]] = [liste[b], liste[a]];
	await reihenfolgeSpeichern(liste);
}

const schluessel = (ziele: Ziel[]) => ziele.map((z) => `${z.ort.lat.toFixed(4)},${z.ort.lng.toFixed(4)}`).join(';');

/** gespeicherte Straßenroute, wenn sie noch zur Reihenfolge passt */
export function aktuellePlanRoute(r: Reise, ziele: Ziel[]) {
	return r.planRoute && r.planRoute.schluessel === schluessel(ziele) ? r.planRoute : undefined;
}

/** Straßenroute durch alle Ziele berechnen und an der Reise speichern */
export async function planRouteBerechnen(r: Reise) {
	const ziele = geplanteZiele(r.id);
	if (ziele.length < 2) return;
	const { abschnitte: _, ...route } = await routeBerechnen(ziele.map((z) => z.ort));
	await daten.speichern('reisen', { ...r, planRoute: { ...route, schluessel: schluessel(ziele) } });
}
