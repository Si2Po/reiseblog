/*
  Statistik über alle Reisen: Länder (mit Weltkarte), Nächte, km, Jahre, Rekorde.
  Länder werden aus den Koordinaten bestimmt (Punkt-in-Fläche mit den Natural-Earth-Grenzen in
  static/laender.json) – so zählen auch ältere Einträge ohne Ländercode.
*/
import { tankungenIn, verbrauchSchnitt } from '#lib/verbrauch.ts';
import { asset } from '$app/paths';
import { daten } from '#lib/db/daten.svelte.ts';
import { eintraegeVon, km, naechte, platzBewertung, besuche } from '#lib/auswertung.ts';
import { reiseKosten, summe, wechselkurse, nachtKosten } from '#lib/kosten.svelte.ts';
import type { Eintrag, Ort } from '#lib/db/typen.ts';

type Ring = [number, number][];
interface Land {
	c: string;
	n: string;
	polys: Ring[][];
	box: [number, number, number, number];
}

let geladen: Promise<{ fc: GeoJSON.FeatureCollection; laender: Land[] }> | null = null;

/** Ländergrenzen einmal laden (ca. 130 KB gezippt, nur für die Statistik) */
export function grenzenLaden() {
	geladen ??= fetch(asset('laender.json'))
		.then((r) => r.json() as Promise<GeoJSON.FeatureCollection>)
		.then((fc) => ({
			fc,
			laender: fc.features.map((f) => {
				const polys = (f.geometry as GeoJSON.MultiPolygon).coordinates as Ring[][];
				const xs = polys.flatMap((p) => p[0].map((q) => q[0]));
				const ys = polys.flatMap((p) => p[0].map((q) => q[1]));
				return { c: f.properties!.c, n: f.properties!.n, polys, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
			})
		}));
	return geladen;
}

function imRing(x: number, y: number, ring: Ring): boolean {
	let drin = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [xi, yi] = ring[i],
			[xj, yj] = ring[j];
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) drin = !drin;
	}
	return drin;
}

/** Ländercode zu einer Koordinate (oder undefined auf dem Meer) */
export function landVon(laender: Land[], o: { lat: number; lng: number }): string | undefined {
	for (const l of laender) {
		const [a, b, c, d] = l.box;
		if (o.lng < a || o.lng > c || o.lat < b || o.lat > d) continue;
		for (const poly of l.polys) if (imRing(o.lng, o.lat, poly[0]) && !poly.slice(1).some((loch) => imRing(o.lng, o.lat, loch))) return l.c;
	}
	return undefined;
}

export interface Statistik {
	reisen: number;
	naechte: number;
	km: number;
	plaetze: number;
	fotos: number;
	laender: { code: string; name: string; naechte: number }[];
	/** über alle Reisen (zum Auswählen eines Jahres); euro = ungefähre Kosten, null wenn ohne Kurs */
	jahre: { jahr: string; naechte: number; km: number; reisen: number; euro: number | null }[];
	rekorde: { titel: string; wert: string; link?: string }[];
	schnitt: Schnitt;
	/** nur mit Land-Filter: Reisen und Plätze dort */
	reiseListe: { id: string; titel: string; jahr: string }[];
	platzListe: { id: string; name: string; sterne: number }[];
}

/** Durchschnittswerte für „Im Schnitt“ (nur was sich ausrechnen lässt) */
export interface Schnitt {
	/** Euro pro Nacht (Platzpreis inkl. Strom/Kurtaxe, nur bezahlte Nächte), null ohne Kurs */
	preisProNacht: number | null;
	/** Anteil gratis Nächte (0–1) */
	gratis: number | null;
	/** Anteil Nächte auf Plätzen mit Strom (0–1), nur Plätze mit eingetragener Ausstattung */
	strom: number | null;
	/** durchschnittliche Bewertung der Besuche */
	sterne: number | null;
	/** km pro Fahrtag */
	kmProFahrtag: number | null;
	/** Verbrauch l/100 km aus den Tankstopps (Volltank-Methode) */
	verbrauch: number | null;
	/** Nächte pro Platz (wie lange man bleibt) */
	naechteProPlatz: number | null;
}

export interface Filter {
	/** nur Reisen, die in diesem Jahr beginnen */
	jahr?: string;
	/** Ländercode: nur Einträge, die in diesem Land liegen */
	land?: string;
}

/** Ort, nach dem ein Eintrag einem Land zugeordnet wird (Fahrt: das Ziel, sonst der Start) */
const hauptort = (e: Eintrag): Ort | undefined => e.ort ?? e.nach ?? e.von;

export function berechnen(grenzen: Land[], filter: Filter = {}): Statistik {
	const name = new Map(grenzen.map((l) => [l.c, l.n]));
	const landCache = new Map<string, string | undefined>();
	const land = (o: Ort) => {
		if (o.landCode) return o.landCode;
		const k = `${o.lat.toFixed(3)},${o.lng.toFixed(3)}`;
		if (!landCache.has(k)) landCache.set(k, landVon(grenzen, o));
		return landCache.get(k);
	};

	const imJahr = filter.jahr ? daten.reisen.filter((r) => r.start.startsWith(filter.jahr!)) : daten.reisen;
	const jahrIds = new Set(imJahr.map((r) => r.id));
	let eintraege = daten.eintraege.filter((e) => jahrIds.has(e.reise));
	if (filter.land) {
		eintraege = eintraege.filter((e) => {
			const o = hauptort(e);
			if (o && land(o) === filter.land) return true;
			// Fahrt, die im Land beginnt (Grenze überquert) zählt auch
			return e.typ === 'drive' && !!e.von && land(e.von) === filter.land;
		});
	}
	const reiseIds = new Set(eintraege.map((e) => e.reise));
	const reisen = filter.land ? imJahr.filter((r) => reiseIds.has(r.id)) : imJahr;
	const ids = new Set(reisen.map((r) => r.id));
	const naechteListe = eintraege.filter((e) => e.typ === 'stay');
	const platzIds = new Set(naechteListe.map((e) => e.platz).filter(Boolean));
	const plaetze = daten.plaetze.filter((p) => platzIds.has(p.id));

	const nachtProLand = new Map<string, number>();
	const besucht = new Set<string>();
	// Länderliste immer über das ganze Jahr (bzw. alles) – damit man ein anderes Land antippen kann
	for (const e of daten.eintraege.filter((x) => jahrIds.has(x.reise))) {
		const orte = [e.ort, e.von, e.nach, ...(e.via ?? [])].filter(Boolean) as Ort[];
		for (const o of orte) {
			const c = land(o);
			if (c) besucht.add(c);
		}
		if (e.typ === 'stay' && e.ort) {
			const c = land(e.ort);
			if (c) nachtProLand.set(c, (nachtProLand.get(c) ?? 0) + (e.naechte ?? 1));
		}
	}

	const jahre = new Map<string, { naechte: number; km: number; reisen: number; euro: number | null }>();
	for (const r of daten.reisen) {
		const j = r.start.slice(0, 4);
		const x = jahre.get(j) ?? { naechte: 0, km: 0, reisen: 0, euro: 0 };
		x.naechte += naechte(r.id);
		x.km += km(r.id);
		x.reisen++;
		const euro = wechselkurse.inEuro(summe(reiseKosten(r.id)));
		x.euro = x.euro === null || euro === null ? null : x.euro + euro;
		jahre.set(j, x);
	}

	// Rekorde
	const rekorde: Statistik['rekorde'] = [];
	const fahrten = eintraege.filter((e) => e.typ === 'drive' && e.km);
	const weiteste = [...fahrten].sort((a, b) => (b.km ?? 0) - (a.km ?? 0))[0];
	if (weiteste) rekorde.push({ titel: 'Längste Fahrt', wert: `${weiteste.titel} · ${weiteste.km?.toLocaleString('de-DE')} km`, link: `#/reise/${weiteste.reise}` });
	const laengste = [...reisen].sort((a, b) => naechte(b.id) - naechte(a.id))[0];
	if (laengste && naechte(laengste.id)) rekorde.push({ titel: 'Längste Reise', wert: `${laengste.titel} · ${naechte(laengste.id)} Nächte`, link: `#/reise/${laengste.id}` });
	const lieblings = [...plaetze].filter((p) => platzBewertung(p.id)).sort((a, b) => platzBewertung(b.id) - platzBewertung(a.id) || besuche(b.id).length - besuche(a.id).length)[0];
	if (lieblings) rekorde.push({ titel: 'Lieblingsplatz', wert: `${lieblings.name} · ${platzBewertung(lieblings.id).toLocaleString('de-DE', { maximumFractionDigits: 1 })}★`, link: `#/platz/${lieblings.id}` });
	const oft = [...plaetze].sort((a, b) => besuche(b.id).length - besuche(a.id).length)[0];
	if (oft && besuche(oft.id).length > 1) rekorde.push({ titel: 'Am häufigsten besucht', wert: `${oft.name} · ${besuche(oft.id).length}×`, link: `#/platz/${oft.id}` });
	const laengsterAufenthalt = [...naechteListe].sort((a, b) => (b.naechte ?? 1) - (a.naechte ?? 1))[0] as Eintrag | undefined;
	if (laengsterAufenthalt && (laengsterAufenthalt.naechte ?? 1) > 1)
		rekorde.push({ titel: 'Am längsten an einem Ort', wert: `${laengsterAufenthalt.titel} · ${laengsterAufenthalt.naechte} Nächte`, link: `#/reise/${laengsterAufenthalt.reise}` });

	const nGesamt = naechteListe.reduce((s, e) => s + (e.naechte ?? 1), 0);
	return {
		reisen: reisen.length,
		naechte: nGesamt,
		km: eintraege.reduce((s, e) => s + (e.km ?? 0), 0),
		plaetze: new Set(naechteListe.map((e) => e.platz ?? e.id)).size,
		fotos: daten.fotos.filter((f) => {
			if (!f.reise || !ids.has(f.reise)) return false;
			if (!filter.land) return true;
			return !!f.ort && land(f.ort) === filter.land;
		}).length,
		laender: [...besucht]
			.map((c) => ({ code: c, name: name.get(c) ?? c, naechte: nachtProLand.get(c) ?? 0 }))
			.sort((a, b) => b.naechte - a.naechte || a.name.localeCompare(b.name)),
		jahre: [...jahre.entries()].map(([jahr, x]) => ({ jahr, ...x })).sort((a, b) => b.jahr.localeCompare(a.jahr)),
		rekorde,
		schnitt: schnittRechnen(naechteListe, eintraege),
		reiseListe: filter.land ? reisen.map((r) => ({ id: r.id, titel: r.titel, jahr: r.start.slice(0, 4) })) : [],
		platzListe: filter.land
			? plaetze.map((p) => ({ id: p.id, name: p.name, sterne: platzBewertung(p.id) })).sort((a, b) => b.sterne - a.sterne || a.name.localeCompare(b.name))
			: []
	};
}

function schnittRechnen(stays: Eintrag[], alle: Eintrag[]): Schnitt {
	const teile = (a: number, b: number) => (b ? a / b : null);
	let naechteMitPreis = 0,
		gratis = 0,
		mitAusstattung = 0,
		mitStrom = 0,
		sterneSumme = 0,
		sterneAnzahl = 0;
	const betraege: Record<string, number> = {};
	for (const e of stays) {
		const n = e.naechte ?? 1;
		if (e.preis !== undefined) {
			naechteMitPreis += n;
			if (!e.preis) gratis += n;
			else {
				const w = e.waehrung ?? 'EUR';
				betraege[w] = (betraege[w] ?? 0) + nachtKosten(e);
			}
		}
		// Ausstattung zählt nur bei Plätzen, an denen überhaupt etwas eingetragen ist (fehlt „Strom“ dort, gab es keinen)
		const p = daten.platz(e.platz);
		if (p && Object.keys(p.merkmale).length) {
			mitAusstattung += n;
			if (p.merkmale.strom) mitStrom += n;
		}
		if (e.bewertung) {
			sterneSumme += e.bewertung;
			sterneAnzahl++;
		}
	}
	const bezahlt = naechteMitPreis - gratis;
	const euro = wechselkurse.inEuro(betraege);
	const fahrtage = new Set(alle.filter((e) => e.typ === 'drive' && e.km).map((e) => `${e.reise}:${e.datum}`)).size;
	const km = alle.reduce((s, e) => s + (e.typ === 'drive' ? (e.km ?? 0) : 0), 0);
	const plaetze = new Set(stays.map((e) => e.platz ?? e.id)).size;
	return {
		preisProNacht: euro === null || !bezahlt ? null : euro / bezahlt,
		gratis: teile(gratis, naechteMitPreis),
		strom: teile(mitStrom, mitAusstattung),
		sterne: teile(sterneSumme, sterneAnzahl),
		kmProFahrtag: teile(km, fahrtage),
		verbrauch: verbrauchSchnitt(tankungenIn(new Set(alle.map((e) => e.id)))),
		naechteProPlatz: teile(
			stays.reduce((s, e) => s + (e.naechte ?? 1), 0),
			plaetze
		)
	};
}

/** für die Karte: alle Orte (zum Einpassen) */
export const alleOrte = () => daten.reisen.flatMap((r) => eintraegeVon(r.id)).flatMap((e) => [e.ort, e.von, e.nach].filter(Boolean) as Ort[]);
