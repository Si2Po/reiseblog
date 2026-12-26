/*
  Einträge in der Zeitleiste verschieben („Früher“ / „Später“).
  Die Reihenfolge am Tag kommt aus der Uhrzeit `zeit` (siehe eintragFolge). Verschieben tauscht deshalb Uhrzeiten:
  Die vorhandenen Zeiten des Tages bleiben an ihrem Platz, die Einträge wandern. Fehlen Zeiten, bekommt der Tag
  eine neue, gleichmäßige Folge.
  Übernachtungen schließen den Tag immer ab und lassen sich nicht verschieben (Datum dafür in den Details ändern).
  Am Anfang bzw. Ende eines Tages rutscht der Eintrag auf den Tag davor bzw. danach – nur innerhalb der Reise.
*/
import { daten } from '#lib/db/daten.svelte.ts';
import { eintraegeVon, reiseBis } from '#lib/auswertung.ts';
import { plusTage } from '#lib/datum.ts';
import type { Eintrag } from '#lib/db/typen.ts';

/** Lässt sich der Eintrag überhaupt verschieben? */
export const verschiebbar = (e: Eintrag) => e.typ !== 'stay';

/** Einträge eines Tages, die sich verschieben lassen, in der aktuellen Reihenfolge */
const beweglich = (reise: string, datum: string) => eintraegeVon(reise).filter((e) => e.datum === datum && verschiebbar(e));

/**
 * Uhrzeiten für eine Liste in gewünschter Reihenfolge.
 * Haben alle Einträge verschiedene Zeiten, werden genau diese der Reihe nach vergeben (Stopps behalten echte Zeiten),
 * sonst eine neue Folge ab 8 Uhr im Minutentakt.
 */
export function zeitenFuer(liste: Pick<Eintrag, 'zeit'>[]): string[] {
	const zeiten = liste.map((e) => e.zeit).filter((z): z is string => !!z);
	if (zeiten.length === liste.length && new Set(zeiten).size === zeiten.length) return zeiten.sort();
	const zz = (n: number) => String(n).padStart(2, '0');
	return liste.map((_, i) => `${zz(8 + Math.floor(i / 60))}:${zz(i % 60)}:00`);
}

async function ordnen(liste: Eintrag[], datum: string) {
	const zeiten = zeitenFuer(liste);
	for (const [i, e] of liste.entries()) {
		const aktuell = daten.eintrag(e.id);
		if (aktuell && (aktuell.zeit !== zeiten[i] || aktuell.datum !== datum)) await daten.speichern('eintraege', { ...aktuell, datum, zeit: zeiten[i] });
	}
}

/** Nachbartag innerhalb der Reise (sonst undefined) */
function nachbarTag(e: Eintrag, richtung: -1 | 1): string | undefined {
	const r = daten.reise(e.reise);
	const d = plusTage(e.datum, richtung);
	return r && d >= r.start && d <= reiseBis(r) ? d : undefined;
}

/** Geht es in diese Richtung weiter (am Tag oder auf den Nachbartag)? */
export function kannSchieben(e: Eintrag, richtung: -1 | 1): boolean {
	if (!verschiebbar(e)) return false;
	const tag = beweglich(e.reise, e.datum);
	const j = tag.findIndex((x) => x.id === e.id) + richtung;
	return (j >= 0 && j < tag.length) || !!nachbarTag(e, richtung);
}

/**
 * Eintrag einen Platz früher (-1) oder später (+1).
 * Gibt das neue Datum zurück, wenn er dabei auf einen anderen Tag gerutscht ist.
 */
export async function eintragSchieben(e: Eintrag, richtung: -1 | 1): Promise<string | undefined> {
	if (!verschiebbar(e)) return;
	const tag = beweglich(e.reise, e.datum);
	const i = tag.findIndex((x) => x.id === e.id);
	const j = i + richtung;
	if (i >= 0 && j >= 0 && j < tag.length) {
		const neu = [...tag];
		[neu[i], neu[j]] = [neu[j], neu[i]];
		await ordnen(neu, e.datum);
		return;
	}
	const ziel = nachbarTag(e, richtung);
	if (!ziel) return;
	const dort = beweglich(e.reise, ziel);
	// auf den Tag davor ans Ende (vor dessen Übernachtung), auf den Tag danach an den Anfang
	await ordnen(richtung < 0 ? [...dort, e] : [e, ...dort], ziel);
	return ziel;
}

/**
 * Am PC per Ziehen abgelegt: Eintrag `e` an den Tag `datum` legen –
 * vor bzw. hinter `ziel` (ein verschiebbarer Eintrag dieses Tages), sonst an den Anfang (Tageskopf)
 * oder ans Ende (auf eine Übernachtung/Folgenacht gezogen = vor die Übernachtung).
 * Gibt false zurück, wenn sich nichts ändert.
 */
export async function eintragAblegen(e: Eintrag, datum: string, ort: { ziel?: Eintrag; davor?: boolean; ende?: boolean }): Promise<boolean> {
	if (!verschiebbar(e) || ort.ziel?.id === e.id) return false;
	const liste = beweglich(e.reise, datum).filter((x) => x.id !== e.id);
	let i = ort.ende ? liste.length : 0;
	const j = ort.ziel ? liste.findIndex((x) => x.id === ort.ziel!.id) : -1;
	if (j >= 0) i = ort.davor ? j : j + 1;
	liste.splice(i, 0, e);
	const vorher = beweglich(e.reise, e.datum).map((x) => x.id);
	if (datum === e.datum && vorher.join() === liste.map((x) => x.id).join()) return false;
	await ordnen(liste, datum);
	return true;
}
