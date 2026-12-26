/*
  Verbrauch aus den Tankstopps (Stopp mit Kilometerstand und Getankt), nach der Volltank-Methode:
  Wer jedes Mal volltankt, hat seit dem vorigen Tankstopp genau die getankte Menge verbraucht.
    Verbrauch = Liter dieser Tankung / (Kilometerstand jetzt − Kilometerstand der vorigen Tankung) × 100
  Gerechnet wird über alle Reisen hinweg (die erste Tankung einer Reise bezieht sich auf die letzte davor).
  Unplausibles (Tacho rückwärts, mehr als 3000 km dazwischen, unter 2 oder über 50 l/100 km) zählt nicht.
*/
import { daten } from '#lib/db/daten.svelte.ts';
import { eintragFolge } from '#lib/auswertung.ts';
import type { Eintrag } from '#lib/db/typen.ts';

export interface Tankung {
	eintrag: Eintrag;
	km: number;
	liter: number;
	/** gefahrene km seit der vorigen Tankung (nur wenn plausibel) */
	strecke?: number;
	/** l/100 km seit der vorigen Tankung (nur wenn plausibel) */
	verbrauch?: number;
}

const zahlVon = (w: unknown) => (typeof w === 'number' && w > 0 ? w : undefined);

/** Tankungen aus einer Liste von Einträgen, in zeitlicher Reihenfolge, mit Verbrauch seit der vorigen */
export function tankungenAus(liste: Eintrag[]): Tankung[] {
	const tankungen = liste
		.filter((e) => e.typ === 'stop' && zahlVon(e.merkmale?.kmstand) && zahlVon(e.merkmale?.liter))
		.sort(eintragFolge)
		.map((e): Tankung => ({ eintrag: e, km: Number(e.merkmale!.kmstand), liter: Number(e.merkmale!.liter) }));
	for (let i = 1; i < tankungen.length; i++) {
		const t = tankungen[i];
		const strecke = t.km - tankungen[i - 1].km;
		const verbrauch = (t.liter / strecke) * 100;
		if (strecke > 0 && strecke <= 3000 && verbrauch >= 2 && verbrauch <= 50) Object.assign(t, { strecke, verbrauch });
	}
	return tankungen;
}

/** Durchschnitt (nach Strecke gewichtet): alle Liter / alle km; null ohne auswertbare Tankung */
export function verbrauchSchnitt(liste: Tankung[]): number | null {
	const mit = liste.filter((t) => t.verbrauch !== undefined);
	const km = mit.reduce((s, t) => s + t.strecke!, 0);
	return km ? (mit.reduce((s, t) => s + t.liter, 0) / km) * 100 : null;
}

export const alleTankungen = () => tankungenAus(daten.eintraege);

/** Verbrauch eines Stopps seit der vorigen Tankung */
export const verbrauchBeiStopp = (id: string) => alleTankungen().find((t) => t.eintrag.id === id)?.verbrauch;

/** Tankungen mit Verbrauch, die zu bestimmten Einträgen gehören (Reise, Jahr, Land) */
export function tankungenIn(ids: Set<string>): Tankung[] {
	return alleTankungen().filter((t) => ids.has(t.eintrag.id) && t.verbrauch !== undefined);
}

/** „11,4 l/100 km“ */
export const verbrauchText = (v: number) => `${v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} l/100 km`;
