import { describe, it, expect } from 'vitest';
import { viaEinfuegen, fahrtPunkte } from './routen.ts';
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
