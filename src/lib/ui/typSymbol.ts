// Symbol je Eintragsart (Zeitleiste, Suche, Fotos zuordnen); Stopps mit Anlass bekommen dessen Symbol
import Tent from 'phosphor-svelte/lib/Tent';
import Van from 'phosphor-svelte/lib/Van';
import Footprints from 'phosphor-svelte/lib/Footprints';
import MapPinSimple from 'phosphor-svelte/lib/MapPinSimple';
import GasPump from 'phosphor-svelte/lib/GasPump';
import Coffee from 'phosphor-svelte/lib/Coffee';
import UserSwitch from 'phosphor-svelte/lib/UserSwitch';
import ForkKnife from 'phosphor-svelte/lib/ForkKnife';
import Users from 'phosphor-svelte/lib/Users';
import ShoppingCart from 'phosphor-svelte/lib/ShoppingCart';
import Binoculars from 'phosphor-svelte/lib/Binoculars';
import type { Eintrag, Typ } from '#lib/db/typen.ts';

type Symbol = typeof Tent;

export const TYP_SYMBOL: Record<Typ, Symbol> = { stay: Tent, drive: Van, outing: Footprints, stop: MapPinSimple };

/** Symbol je Anlass eines Stopps (Schlüssel wie im Merkmal „anlass“) */
export const ANLASS_SYMBOL: Record<string, Symbol> = {
	tanken: GasPump,
	pause: Coffee,
	fahrerwechsel: UserSwitch,
	essen: ForkKnife,
	besuch: Users,
	einkauf: ShoppingCart,
	ansehen: Binoculars
};

/** Symbol eines Eintrags: Art, bei Stopps mit Anlass dessen Symbol */
export const symbolVon = (e: Pick<Eintrag, 'typ' | 'merkmale'>): Symbol =>
	(e.typ === 'stop' && ANLASS_SYMBOL[String(e.merkmale?.anlass)]) || TYP_SYMBOL[e.typ];
