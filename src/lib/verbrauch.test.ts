import { describe, it, expect } from 'vitest';
import { tankungenAus, verbrauchSchnitt } from './verbrauch.ts';
import type { Eintrag } from '#lib/db/typen.ts';

const stopp = (id: string, datum: string, kmstand?: number, liter?: number): Eintrag => ({
	id,
	geaendert: 0,
	reise: 'r',
	typ: 'stop',
	titel: id,
	datum,
	zeit: '12:00:00',
	merkmale: { ...(kmstand ? { kmstand } : {}), ...(liter ? { liter } : {}) }
});

describe('Verbrauch', () => {
	it('rechnet von Volltanken zu Volltanken', () => {
		const t = tankungenAus([stopp('b', '2026-07-02', 10600, 66), stopp('a', '2026-07-01', 10000, 50)]);
		expect(t.map((x) => x.eintrag.id)).toEqual(['a', 'b']);
		expect(t[0].verbrauch).toBeUndefined(); // erste Tankung: kein Bezug
		expect(t[1].strecke).toBe(600);
		expect(t[1].verbrauch).toBeCloseTo(11);
	});
	it('Stopps ohne Liter oder Kilometerstand zählen nicht', () => {
		const t = tankungenAus([stopp('a', '2026-07-01', 10000, 50), stopp('x', '2026-07-02', 10300), stopp('b', '2026-07-03', 10600, 66)]);
		expect(t.map((x) => x.eintrag.id)).toEqual(['a', 'b']);
		expect(t[1].verbrauch).toBeCloseTo(11);
	});
	it('Tippfehler (Tacho rückwärts, riesige Sprünge) werden übergangen', () => {
		const t = tankungenAus([stopp('a', '2026-07-01', 10000, 50), stopp('b', '2026-07-02', 9000, 60), stopp('c', '2026-07-03', 9500, 55)]);
		expect(t[1].verbrauch).toBeUndefined();
		expect(t[2].verbrauch).toBeCloseTo(11);
	});
	it('Schnitt nach Strecke gewichtet', () => {
		const t = tankungenAus([stopp('a', '2026-07-01', 10000, 50), stopp('b', '2026-07-02', 10100, 12), stopp('c', '2026-07-03', 10900, 80)]);
		// (12 + 80) l auf 900 km
		expect(verbrauchSchnitt(t)).toBeCloseTo((92 / 900) * 100);
		expect(verbrauchSchnitt([])).toBeNull();
	});
});
