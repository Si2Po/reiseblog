/* Kurztext zu einem Stopp (Uhrzeit, Ort, Kilometerstand, Getankt, Verbrauch, Ausgaben) – Zeitleiste und Fahrt-Details */
import { merkmal, wertText } from '#lib/merkmale.ts';
import { preisText } from '#lib/datum.ts';
import { kostenName } from '#lib/kosten.svelte.ts';
import { verbrauchBeiStopp, verbrauchText } from '#lib/verbrauch.ts';
import type { Eintrag } from '#lib/db/typen.ts';

export const ausgabenText = (e: Eintrag) => (e.kosten ?? []).map((k) => `${kostenName(k)} ${preisText(k.betrag, k.waehrung)}`).join(' · ');

/** mitZeit: Uhrzeit vorn (in den Fahrt-Details steht sie extra) */
export function stoppText(e: Eintrag, { mitZeit = true } = {}): string {
	const werte = ['kmstand', 'liter'].map((k) => (e.merkmale?.[k] !== undefined ? wertText(merkmal(k)!, e.merkmale[k]) : ''));
	const ortName = e.ort?.name && e.ort.name !== e.titel ? e.ort.name : '';
	const v = verbrauchBeiStopp(e.id);
	return [mitZeit ? e.zeit?.slice(0, 5) : '', ortName, ...werte, v ? verbrauchText(v) : '', ausgabenText(e)].filter(Boolean).join(' · ');
}
