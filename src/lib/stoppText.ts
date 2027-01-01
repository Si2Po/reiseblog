/* Kurztext zu einem Stopp (Uhrzeit, Ort, Kilometerstand, Getankt, Verbrauch, Ausgaben) – Zeitleiste und Fahrt-Details */
import { merkmal, wertText } from '#lib/merkmale.ts';
import { preisText, zahl, dauer } from '#lib/datum.ts';
import { daten } from '#lib/db/daten.svelte.ts';
import { kostenName } from '#lib/kosten.svelte.ts';
import { verbrauchBeiStopp, verbrauchText } from '#lib/verbrauch.ts';
import type { Eintrag } from '#lib/db/typen.ts';

export const ausgabenText = (e: Eintrag) => (e.kosten ?? []).map((k) => `${kostenName(k)} ${preisText(k.betrag, k.waehrung)}`).join(' · ');

/** Strecke seit dem vorigen Stopp bzw. dem Start, z. B. „+85 km · 1 h 10 min“ (aus der Route der Fahrt) */
export function etappeText(e: Eintrag): string {
	const et = daten.eintrag(e.fahrt)?.etappen?.[e.id];
	if (!et || !et.km) return '';
	return `+${zahl(et.km)} km${et.minuten ? ` · ${dauer(et.minuten)}` : ''}`;
}

/** mitZeit: Uhrzeit vorn (in den Fahrt-Details steht sie extra) */
export function stoppText(e: Eintrag, { mitZeit = true } = {}): string {
	const werte = ['kmstand', 'liter'].map((k) => (e.merkmale?.[k] !== undefined ? wertText(merkmal(k)!, e.merkmale[k]) : ''));
	const ortName = e.ort?.name && e.ort.name !== e.titel ? e.ort.name : '';
	const v = verbrauchBeiStopp(e.id);
	return [mitZeit ? e.zeit?.slice(0, 5) : '', etappeText(e), ortName, ...werte, v ? verbrauchText(v) : '', ausgabenText(e)].filter(Boolean).join(' · ');
}
