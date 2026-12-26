// Symbol je Eintragsart (Zeitleiste, Suche, Fotos zuordnen)
import Tent from 'phosphor-svelte/lib/Tent';
import Van from 'phosphor-svelte/lib/Van';
import Footprints from 'phosphor-svelte/lib/Footprints';
import MapPinSimple from 'phosphor-svelte/lib/MapPinSimple';
import type { Typ } from '#lib/db/typen.ts';

export const TYP_SYMBOL: Record<Typ, typeof Tent> = { stay: Tent, drive: Van, outing: Footprints, stop: MapPinSimple };
