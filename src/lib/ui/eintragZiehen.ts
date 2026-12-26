/*
  Zeitleiste am PC per Ziehen umsortieren (HTML5 Drag & Drop, nur mit Maus – am iPhone: „…“ → „Verschieben“).
    {@attach eintragZiehbar(e)}                                    Eintrag lässt sich greifen (nicht Übernachtungen)
    {@attach eintragAblage(() => ({ datum, ziel, ende }), onab)}   Zeile bzw. Tageskopf nimmt Einträge an
  Auf einem verschiebbaren Eintrag entscheidet die Mausposition: obere Hälfte = davor, untere = dahinter
  (Linie als Vorschau über die Klassen „ablage-davor“ / „ablage-danach“).
  Fotos haben einen eigenen Datentyp (fotos/ziehen.ts) – beide Ablagen vertragen sich am selben Element.
*/
import type { Attachment } from 'svelte/attachments';
import { daten } from '#lib/db/daten.svelte.ts';
import { verschiebbar, eintragAblegen } from '#lib/reihenfolge.ts';
import type { Eintrag } from '#lib/db/typen.ts';

const TYP = 'application/x-reiseblog-eintrag';
const mitMaus = () => matchMedia('(pointer: fine)').matches;

export function eintragZiehbar(e: Eintrag): Attachment<HTMLElement> {
	return (el) => {
		if (!mitMaus() || !verschiebbar(e)) return;
		el.draggable = true;
		const start = (ev: DragEvent) => {
			// Ziehen beginnt auf einem Foto im Eintrag → das ist ein Foto, kein Eintrag
			if ((ev.target as HTMLElement).closest('[draggable="true"]') !== el) return;
			ev.dataTransfer?.setData(TYP, e.id);
			if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
			el.classList.add('gezogen');
		};
		const ende = () => el.classList.remove('gezogen');
		el.addEventListener('dragstart', start);
		el.addEventListener('dragend', ende);
		return () => {
			el.removeEventListener('dragstart', start);
			el.removeEventListener('dragend', ende);
		};
	};
}

export function eintragAblage(
	ort: () => { datum: string; ziel?: Eintrag; ende?: boolean },
	onab?: (e: Eintrag, datum: string) => void
): Attachment<HTMLElement> {
	return (el) => {
		if (!mitMaus()) return;
		const passt = (ev: DragEvent) => !!ev.dataTransfer?.types.includes(TYP);
		/** davor (obere Hälfte) – nur auf verschiebbaren Einträgen von Bedeutung */
		const davor = (ev: DragEvent) => {
			const r = el.getBoundingClientRect();
			return ev.clientY < r.top + r.height / 2;
		};
		const weg = () => el.classList.remove('ablage-davor', 'ablage-danach');
		const ueber = (ev: DragEvent) => {
			if (!passt(ev)) return;
			ev.preventDefault();
			const { ziel, ende } = ort();
			// auf einer Übernachtung (ende) landet der Eintrag direkt davor → Linie oben; am Tageskopf → Linie unten
			const vorn = ziel && verschiebbar(ziel) ? davor(ev) : !!ende;
			el.classList.toggle('ablage-davor', vorn);
			el.classList.toggle('ablage-danach', !vorn);
		};
		const ab = async (ev: DragEvent) => {
			weg();
			const e = daten.eintrag(ev.dataTransfer?.getData(TYP));
			if (!e) return;
			ev.preventDefault();
			const { datum, ziel, ende } = ort();
			const mitZiel = ziel && verschiebbar(ziel);
			if (await eintragAblegen(e, datum, { ziel: mitZiel ? ziel : undefined, davor: mitZiel ? davor(ev) : undefined, ende: !mitZiel && ende }))
				onab?.(e, datum);
		};
		el.addEventListener('dragover', ueber);
		el.addEventListener('dragenter', ueber);
		el.addEventListener('dragleave', weg);
		el.addEventListener('drop', ab);
		return () => {
			el.removeEventListener('dragover', ueber);
			el.removeEventListener('dragenter', ueber);
			el.removeEventListener('dragleave', weg);
			el.removeEventListener('drop', ab);
		};
	};
}
