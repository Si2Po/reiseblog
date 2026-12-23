/*
  Reise als GPX-Datei (für Navi, Komoot, Google Earth, andere Karten-Apps):
  - jede Fahrt als Strecke (Track) – die berechnete Straßenroute, sonst Start → Zwischenziele → Ziel
  - Übernachtungen und Ausflüge als Wegpunkte mit Datum
  - noch offene, geplante Ziele als Wegpunkte (in der geplanten Reihenfolge)
  Nur was ohnehin auf dem Gerät liegt, nichts wird verschickt.
*/
import { eintraegeVon } from '#lib/auswertung.ts';
import { geplanteZiele } from '#lib/planung.ts';
import type { LngLat, Reise } from '#lib/db/typen.ts';

const xml = (s: string) => s.replace(/[<>&"']/g, (z) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[z]!);
const zahl = (n: number) => n.toFixed(6);

function wegpunkt(lat: number, lng: number, name: string, typ: string, datum?: string, text?: string): string {
	return [
		`<wpt lat="${zahl(lat)}" lon="${zahl(lng)}">`,
		datum ? `<time>${datum}T12:00:00Z</time>` : '',
		`<name>${xml(name)}</name>`,
		text ? `<desc>${xml(text)}</desc>` : '',
		`<type>${typ}</type>`,
		'</wpt>'
	].join('');
}

function strecke(name: string, punkte: LngLat[]): string {
	const pts = punkte.map(([lng, lat]) => `<trkpt lat="${zahl(lat)}" lon="${zahl(lng)}"/>`).join('');
	return `<trk><name>${xml(name)}</name><trkseg>${pts}</trkseg></trk>`;
}

export function reiseGpx(r: Reise): File {
	const teile: string[] = [];
	for (const e of eintraegeVon(r.id)) {
		if (e.typ === 'drive') {
			const punkte: LngLat[] = e.route?.length
				? e.route
				: [e.von, ...(e.via ?? []), e.nach].filter((o): o is NonNullable<typeof o> => !!o).map((o): LngLat => [o.lng, o.lat]);
			if (punkte.length > 1) teile.push(strecke(`${e.datum} ${e.titel}`, punkte));
		} else if (e.ort) {
			teile.push(wegpunkt(e.ort.lat, e.ort.lng, e.titel, e.typ === 'stay' ? 'Übernachtung' : 'Ausflug', e.datum, e.text));
		}
	}
	for (const [i, z] of geplanteZiele(r.id).entries()) teile.push(wegpunkt(z.ort.lat, z.ort.lng, `${i + 1}. ${z.name}`, 'Geplant', undefined, z.notiz));
	// Wegpunkte gehören laut GPX-Schema vor die Strecken
	const sortiert = [...teile.filter((t) => t.startsWith('<wpt')), ...teile.filter((t) => t.startsWith('<trk'))];
	const inhalt = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Reiseblog" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${xml(r.titel)}</name></metadata>
${sortiert.join('\n')}
</gpx>
`;
	const name = r.titel.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Reise';
	return new File([inhalt], `${name}.gpx`, { type: 'application/gpx+xml' });
}
