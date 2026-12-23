/*
  Fotos am PC per Ziehen zuordnen (HTML5 Drag & Drop, nur mit Maus – am iPhone gibt es „Zuordnen“).
    {@attach fotoZiehbar(f.id)}                          Foto lässt sich greifen
    {@attach fotoAblage(() => ({ reise, eintrag }))}     Eintrag bzw. Tag nimmt Fotos an
  Ohne eintrag = „nur zur Reise“ (erscheint am Aufnahmetag). Fotos ohne Ort bekommen den Ort des Eintrags.
*/
import type { Attachment } from 'svelte/attachments';
import { daten } from '#lib/db/daten.svelte.ts';
import { ui } from '#lib/ui.svelte.ts';
import { ortOhneGps } from './import.ts';

const TYP = 'application/x-reiseblog-foto';
/** nur mit Maus (am Touchscreen würde Ziehen das Scrollen stören) */
const mitMaus = () => matchMedia('(pointer: fine)').matches;

export function fotoZiehbar(id: string): Attachment<HTMLElement> {
	return (el) => {
		if (!mitMaus()) return;
		el.draggable = true;
		const start = (e: DragEvent) => {
			e.dataTransfer?.setData(TYP, id);
			if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
		};
		el.addEventListener('dragstart', start);
		return () => el.removeEventListener('dragstart', start);
	};
}

export function fotoAblage(ziel: () => { reise: string; eintrag?: string }): Attachment<HTMLElement> {
	return (el) => {
		if (!mitMaus()) return;
		const passt = (e: DragEvent) => !!e.dataTransfer?.types.includes(TYP);
		const ueber = (e: DragEvent) => {
			if (!passt(e)) return;
			e.preventDefault();
			el.classList.add('ablage');
		};
		const weg = () => el.classList.remove('ablage');
		const ab = async (e: DragEvent) => {
			weg();
			const id = e.dataTransfer?.getData(TYP);
			const f = daten.foto(id);
			if (!f) return;
			e.preventDefault();
			const { reise, eintrag } = ziel();
			if (f.reise === reise && f.eintrag === eintrag) return;
			const e2 = daten.eintrag(eintrag);
			const ort = f.ort ?? ortOhneGps(e2, reise, f.aufgenommen.slice(0, 10));
			await daten.speichern('fotos', { ...f, reise, eintrag, ort });
			ui.zeige(`Foto zugeordnet: ${e2 ? `„${e2.titel}“` : 'nur zur Reise'}`, () => daten.speichern('fotos', { ...f }));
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
