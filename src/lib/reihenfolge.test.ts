import { describe, it, expect } from 'vitest';
import { zeitenFuer } from './reihenfolge.ts';

describe('zeitenFuer', () => {
	it('behält vorhandene Zeiten an ihrem Platz – die Einträge tauschen', () => {
		// gewünschte Reihenfolge: der Eintrag von 14 Uhr soll nach vorn
		expect(zeitenFuer([{ zeit: '14:00:00' }, { zeit: '09:30:00' }])).toEqual(['09:30:00', '14:00:00']);
	});
	it('vergibt eine neue Folge, wenn Zeiten fehlen', () => {
		expect(zeitenFuer([{ zeit: '14:00:00' }, {}, {}])).toEqual(['08:00:00', '08:01:00', '08:02:00']);
	});
	it('vergibt eine neue Folge bei gleichen Zeiten', () => {
		expect(zeitenFuer([{ zeit: '10:00:00' }, { zeit: '10:00:00' }])).toEqual(['08:00:00', '08:01:00']);
	});
});
