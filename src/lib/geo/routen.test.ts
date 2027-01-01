import { describe, it, expect } from 'vitest';
import { viaEinfuegen, fahrtPunkte, etappenAus } from './routen.ts';
import type { Eintrag, Ort } from '#lib/db/typen.ts';

const p = (name: string, lat: number, lng: number) => ({ name, lat, lng });
const sipplingen = p('Sipplingen', 47.796, 9.097);
const ravensburg = p('Ravensburg', 47.782, 9.611);
const memmingen = p('Memmingen', 47.987, 10.181);
const erding = p('Erding', 48.306, 11.907);

describe('viaEinfuegen', () => {
	it('setzt den ersten Zwischenhalt zwischen Start und Ziel', () => {
		expect(viaEinfuegen(sipplingen, [], erding, ravensburg).map((x) => x.name)).toEqual(['Ravensburg']);
	});
	it('fügt einen weiteren Halt an der passenden Stelle ein', () => {
		expect(viaEinfuegen(sipplingen, [memmingen], erding, ravensburg).map((x) => x.name)).toEqual(['Ravensburg', 'Memmingen']);
		expect(viaEinfuegen(sipplingen, [ravensburg], erding, memmingen).map((x) => x.name)).toEqual(['Ravensburg', 'Memmingen']);
	});
});

describe('fahrtPunkte', () => {
	const fahrt = (x: Partial<Eintrag>): Eintrag => ({ id: 'f', geaendert: 0, reise: 'r', typ: 'drive', titel: '', datum: '2026-07-01', ...x });
	const stopp = (ort: Ort, zeit: string): Eintrag => ({ id: zeit, geaendert: 0, reise: 'r', typ: 'stop', fahrt: 'f', titel: '', datum: '2026-07-01', zeit, ort });

	it('führt durch die Stopps in zeitlicher Reihenfolge', () => {
		const e = fahrt({ von: sipplingen, nach: erding });
		const punkte = fahrtPunkte(e, [stopp(ravensburg, '10:00:00'), stopp(memmingen, '12:00:00')]);
		expect(punkte.map((x) => x.name)).toEqual(['Sipplingen', 'Ravensburg', 'Memmingen', 'Erding']);
	});
	it('setzt Zwischenziele mit kleinstem Umweg zwischen die Stopps', () => {
		const e = fahrt({ von: sipplingen, nach: erding, via: [ravensburg] });
		expect(fahrtPunkte(e, [stopp(memmingen, '12:00:00')]).map((x) => x.name)).toEqual(['Sipplingen', 'Ravensburg', 'Memmingen', 'Erding']);
	});
	it('offene Fahrt: Start und die Stopps bis jetzt', () => {
		const e = fahrt({ von: sipplingen });
		expect(fahrtPunkte(e, [stopp(ravensburg, '10:00:00')]).map((x) => x.name)).toEqual(['Sipplingen', 'Ravensburg']);
	});
	it('Stopp ohne Ort zählt nicht mit', () => {
		const e = fahrt({ von: sipplingen, nach: erding });
		const ohneOrt = { ...stopp(ravensburg, '10:00:00'), ort: undefined };
		expect(fahrtPunkte(e, [ohneOrt]).map((x) => x.name)).toEqual(['Sipplingen', 'Erding']);
	});
});

describe('etappenAus', () => {
	const stopp = (id: string, ort: Ort) => ({ id, ort }) as Eintrag;
	const konstanz = p('Konstanz', 47.66, 9.17);
	it('zählt Abschnitte bis zum jeweiligen Stopp, Zwischenziele dazwischen mit; Rest bis zum Ziel', () => {
		// Sipplingen → Ravensburg (Stopp) → Konstanz (Zwischenziel) → Memmingen (Stopp) → Erding
		const punkte = [sipplingen, ravensburg, konstanz, memmingen, erding];
		const ab = [
			{ m: 50_000, s: 3000 },
			{ m: 20_000, s: 1200 },
			{ m: 30_000, s: 1800 },
			{ m: 100_000, s: 4200 }
		];
		expect(etappenAus(punkte, [stopp('a', ravensburg), stopp('b', memmingen)], ab, true)).toEqual({
			a: { km: 50, minuten: 50 },
			b: { km: 50, minuten: 50 },
			ziel: { km: 100, minuten: 70 }
		});
	});
	it('offene Fahrt: kein „ziel“; passt die Zahl der Abschnitte nicht, nichts', () => {
		const punkte = [sipplingen, ravensburg];
		expect(etappenAus(punkte, [stopp('a', ravensburg)], [{ m: 50_000, s: 3000 }], false)).toEqual({ a: { km: 50, minuten: 50 } });
		expect(etappenAus(punkte, [stopp('a', ravensburg)], [], false)).toEqual({});
	});
});
