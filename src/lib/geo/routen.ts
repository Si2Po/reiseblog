// Straßenrouten für Fahrten im Hintergrund berechnen; offline Angelegtes (Routen, Ortsnamen) später nachholen.
import { daten } from '#lib/db/daten.svelte.ts';
import { routeBerechnen, ortsname } from './dienste.ts';
import { abstand } from '#lib/geo.ts';
import { stoppsVon } from '#lib/auswertung.ts';
import { TYP_NAME, type Eintrag, type Ort } from '#lib/db/typen.ts';

const laeuft = new Set<string>();
/** während einer Berechnung erneut angestoßen (z. B. Stopp kam dazu) → danach gleich noch einmal rechnen */
const nochmal = new Set<string>();

/** Lässt sich eine Straßenroute rechnen? Start und Ziel – oder bei offener Fahrt Start und mindestens ein Stopp mit Ort */
export const routeMoeglich = (e: Eintrag) => e.typ === 'drive' && !!e.von && fahrtPunkte(e).length > 1;

export async function routeNachtragen(id: string): Promise<boolean> {
	const e = daten.eintrag(id);
	if (!e || !routeMoeglich(e)) return false;
	if (laeuft.has(id)) {
		nochmal.add(id);
		return false;
	}
	laeuft.add(id);
	try {
		const stopps = stoppsVon(id);
		const punkte = fahrtPunkte(e, stopps);
		const { abschnitte, ...r } = await routeBerechnen(punkte);
		const aktuell = daten.eintrag(id);
		if (aktuell) await daten.speichern('eintraege', { ...aktuell, ...r, etappen: etappenAus(punkte, stopps, abschnitte, !!e.nach), routeOk: true });
		return true;
	} catch {
		const aktuell = daten.eintrag(id);
		if (aktuell && aktuell.routeOk !== false) await daten.speichern('eintraege', { ...aktuell, routeOk: false });
		return false;
	} finally {
		laeuft.delete(id);
		if (nochmal.delete(id)) routeNachtragen(id);
	}
}

/**
 * Strecke bis zu jedem Stopp: Abschnitte der Route aufsummieren, bis ein Punkt ein Stopp ist
 * (Zwischenziele dazwischen zählen mit). Der Rest bis zum Ziel steht unter „ziel“.
 */
export function etappenAus(punkte: Ort[], stopps: Eintrag[], abschnitte: { m: number; s: number }[], mitZiel: boolean) {
	const etappen: Record<string, { km: number; minuten: number }> = {};
	if (abschnitte.length !== punkte.length - 1) return etappen;
	const vergeben = new Set<string>();
	let m = 0,
		s = 0;
	for (let i = 1; i < punkte.length; i++) {
		m += abschnitte[i - 1].m;
		s += abschnitte[i - 1].s;
		const stopp = stopps.find((x) => !vergeben.has(x.id) && x.ort?.lat === punkte[i].lat && x.ort?.lng === punkte[i].lng);
		if (stopp) vergeben.add(stopp.id);
		const schluessel = stopp?.id ?? (mitZiel && i === punkte.length - 1 ? 'ziel' : undefined);
		if (!schluessel) continue;
		etappen[schluessel] = { km: Math.round(m / 1000), minuten: Math.round(s / 60) };
		m = s = 0;
	}
	return etappen;
}

/**
 * Zwischenziel an der Stelle einfügen, an der es den kleinsten Umweg macht
 * (z. B. Sipplingen → Erding, neuer Punkt Ravensburg → landet zwischen beiden).
 */
export function viaEinfuegen<T extends { lat: number; lng: number }>(von: T, via: T[], nach: T, neu: T): T[] {
	const punkte = [von, ...via, nach];
	let beste = 0,
		umweg = Infinity;
	for (let i = 0; i < punkte.length - 1; i++) {
		const u = abstand(punkte[i], neu) + abstand(neu, punkte[i + 1]) - abstand(punkte[i], punkte[i + 1]);
		if (u < umweg) (umweg = u), (beste = i);
	}
	const liste = [...via];
	liste.splice(beste, 0, neu);
	return liste;
}

/**
 * Alle Punkte einer Fahrt: Start, Stopps in zeitlicher Reihenfolge, Ziel.
 * Zwischenziele („über …“) kommen an die Stelle mit dem kleinsten Umweg.
 * Offene Fahrt (noch ohne Ziel): Start und die Stopps bis jetzt.
 */
export function fahrtPunkte(e: Eintrag, stopps = stoppsVon(e.id)): Ort[] {
	const halt = stopps.map((s) => s.ort).filter((o): o is Ort => !!o);
	if (!e.von) return halt;
	if (!e.nach) return [e.von, ...halt, ...(e.via ?? [])];
	const zwischen = (e.via ?? []).reduce((l, v) => viaEinfuegen(e.von!, l, e.nach!, v), halt);
	return [e.von, ...zwischen, e.nach];
}

/** Route einer Fahrt neu berechnen lassen (z. B. weil ein Stopp dazukam oder wegfiel) */
export async function routeErneuern(fahrt: string | undefined) {
	const e = daten.eintrag(fahrt);
	if (!e || e.typ !== 'drive') return;
	if (!routeMoeglich(e)) {
		// offene Fahrt ohne Stopp mit Ort: keine (alte) Route mehr
		if (e.route) await daten.speichern('eintraege', { ...e, route: undefined, km: undefined, minuten: undefined, routeOk: undefined });
		return;
	}
	await daten.speichern('eintraege', { ...e, routeOk: false });
	return routeNachtragen(e.id);
}

/** Fahrt über einen weiteren Punkt führen und die Route neu berechnen */
export async function fahrtUeber(id: string, ort: Ort) {
	const e = daten.eintrag(id);
	if (!e || e.typ !== 'drive' || !e.von || !e.nach) return;
	const via = viaEinfuegen(e.von, e.via ?? [], e.nach, ort);
	await daten.speichern('eintraege', { ...e, via, routeOk: false });
	return routeNachtragen(id);
}

/**
 * Einmal je Gerät: Routen neu berechnen lassen, die noch mit höchstens 300 Punkten gespeichert wurden
 * (lange Fahrten waren dadurch zu grob; kurze mit wenigen Punkten waren schon genau genug)
 * oder denen bei Stopps die Strecken zwischen den Stopps (`etappen`) fehlen.
 */
export async function grobeRoutenErneuern() {
	const merk = 'routen-stand-3';
	if (!navigator.onLine || localStorage.getItem(merk)) return;
	const alt = (e: Eintrag) => (e.route?.length ?? 0) >= 150 || (!e.etappen && stoppsVon(e.id).length > 0);
	for (const e of daten.eintraege.filter((e) => e.typ === 'drive' && !e.id.startsWith('bsp-') && e.route?.length && alt(e) && e.routeOk !== false))
		await daten.speichern('eintraege', { ...e, routeOk: false });
	localStorage.setItem(merk, '1');
}

/** Alle Fahrten ohne Straßenroute nachrechnen (beim Start und wenn wieder Netz da ist) */
export async function offeneRoutenNachtragen() {
	if (!navigator.onLine) return;
	const offen = daten.eintraege.filter((e) => e.routeOk === false && routeMoeglich(e));
	for (const e of offen) {
		await routeNachtragen(e.id);
		await new Promise((r) => setTimeout(r, 1200)); // Routendienst schonen
	}
}

/**
 * Ohne Netz eingetragene Orte haben keinen Namen (die Ortssuche fehlte). Sobald wieder Netz da ist:
 * Namen nachtragen und Ersatztitel („Ausflug“, „Start → Ziel“, Platz „Platz“) durch den Ortsnamen ersetzen.
 */
export async function ortsnamenNachtragen() {
	if (!navigator.onLine) return;
	const offen = daten.eintraege.filter((e) => !e.id.startsWith('bsp-') && [e.ort, e.von, e.nach].some((o) => o && !o.name));
	const merk = new Map<string, Partial<Ort>>();
	const benennen = async (o: Ort | undefined): Promise<Ort | undefined> => {
		if (!o || o.name) return o;
		const k = o.lat.toFixed(4) + ',' + o.lng.toFixed(4);
		if (!merk.has(k)) merk.set(k, await ortsname(o.lat, o.lng));
		const info = merk.get(k)!;
		return info.name ? { ...o, ...info } : o;
	};
	for (const alt of offen) {
		const e = daten.eintrag(alt.id);
		if (!e) continue;
		const neu: Eintrag = { ...e, ort: await benennen(e.ort), von: await benennen(e.von), nach: await benennen(e.nach) };
		if (!neu.ort?.name && !neu.von?.name && !neu.nach?.name) continue; // Dienst nicht erreichbar
		if (e.typ === 'drive') {
			neu.titel = neu.titel.replace(/^Start →/, `${neu.von?.name ?? 'Start'} →`).replace(/→ Ziel$/, `→ ${neu.nach?.name ?? 'Ziel'}`);
		} else if (neu.titel === TYP_NAME[e.typ] && neu.ort?.name) neu.titel = neu.ort.name;
		const p = daten.platz(e.platz);
		if (p && neu.ort?.name && (!p.ort.name || p.name === 'Platz')) {
			await daten.speichern('plaetze', { ...p, name: p.name === 'Platz' ? neu.ort.name : p.name, ort: { ...p.ort, ...neu.ort, lat: p.ort.lat, lng: p.ort.lng } });
			if (neu.titel === 'Platz') neu.titel = neu.ort.name;
		}
		await daten.speichern('eintraege', neu);
		await new Promise((r) => setTimeout(r, 400)); // Ortsdienst schonen
	}
}
