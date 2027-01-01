<!--
  Grundgerüst der App: Karte als Hintergrund, darüber
  - am iPhone ein wischbares Sheet,
  - am PC (ab 900 px Breite) eine feste Seitenleiste links.
  Die Seiten (Reisen, Plätze, …) erscheinen im Sheet bzw. in der Leiste.
-->
<script lang="ts">
	import '@fontsource-variable/instrument-sans/index.css';
	import '#lib/styles/design.css';
	import '#lib/styles/grund.css';
	import type { LayoutProps } from './$types';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { fade } from 'svelte/transition';
	import Plus from 'phosphor-svelte/lib/Plus';
	import Crosshair from 'phosphor-svelte/lib/Crosshair';
	import Karte from '#lib/map/Karte.svelte';
	import Kartenmenue from '#lib/map/Kartenmenue.svelte';
	import KartenSuche from '#lib/map/KartenSuche.svelte';
	import PinLeiste from '#lib/map/PinLeiste.svelte';
	import { zusatzFuer } from '#lib/map/zusatz.ts';
	import { geplanteZiele, aktuellePlanRoute } from '#lib/planung.ts';
	import ZielFormular from '#lib/formulare/ZielFormular.svelte';
	import PdfDialog from '#lib/formulare/PdfDialog.svelte';
	import FotoZuordnen from '#lib/formulare/FotoZuordnen.svelte';
	import StoppArt from '#lib/formulare/StoppArt.svelte';
	import Sheet from '#lib/ui/Sheet.svelte';
	import Hinweis from '#lib/ui/Hinweis.svelte';
	import Grossansicht from '#lib/ui/Grossansicht.svelte';
	import Aktionen from '#lib/ui/Aktionen.svelte';
	import NeueVersion from '#lib/ui/NeueVersion.svelte';
	import ReiseFormular from '#lib/formulare/ReiseFormular.svelte';
	import EintragFormular from '#lib/formulare/EintragFormular.svelte';
	import HierEintragen from '#lib/formulare/HierEintragen.svelte';
	import PlatzFormular from '#lib/formulare/PlatzFormular.svelte';
	import NotizFormular from '#lib/formulare/NotizFormular.svelte';
	import { abgleich } from '#lib/db/abgleich.svelte.ts';
	import { ui } from '#lib/ui.svelte.ts';
	import { daten } from '#lib/db/daten.svelte.ts';
	import { thema } from '#lib/thema.svelte.ts';
	import { KARTE_DUNKEL, KARTE_HELL, halo, reiseFarbe } from '#lib/farben.ts';
	import { offeneRoutenNachtragen, ortsnamenNachtragen, fahrtPunkte, grobeRoutenErneuern } from '#lib/geo/routen.ts';
	import { laufendeFahrt, stoppHier } from '#lib/unterwegs.ts';
	import MapPinSimple from 'phosphor-svelte/lib/MapPinSimple';
	import { fotosHinzufuegen, fotoOrteNachtragen } from '#lib/fotos/import.ts';

	let { children }: LayoutProps = $props();
	let karte: ReturnType<typeof Karte> | undefined = $state();

	$effect(() => {
		ui.karte = karte ?? null;
	});
	$effect(() => thema.anwenden());

	onMount(() => {
		// offline Eingetragenes vervollständigen: erst Ortsnamen (für die Titel), dann Straßenrouten
		const nachtragen = () => ortsnamenNachtragen().then(grobeRoutenErneuern).then(offeneRoutenNachtragen);
		daten.laden().then(() => {
			fotoOrteNachtragen();
			nachtragen();
			abgleich.starten();
		});
		addEventListener('online', nachtragen);
		const breit = matchMedia('(min-width: 900px)');
		ui.breit = breit.matches;
		breit.addEventListener('change', (e) => (ui.breit = e.matches));
	});

	// Fotos per Drag & Drop (PC): Zuordnung zu Reise und Tag nach Aufnahmedatum
	let ziehtDatei = $state(false);
	function dragover(e: DragEvent) {
		if (!e.dataTransfer?.types.includes('Files')) return;
		e.preventDefault();
		ziehtDatei = true;
	}
	function drop(e: DragEvent) {
		e.preventDefault();
		ziehtDatei = false;
		const dateien = [...(e.dataTransfer?.files ?? [])];
		const reise = page.route.id === '/reise/[id]' ? page.params.id : undefined;
		if (dateien.length) fotosHinzufuegen(dateien, { reise });
	}

	// --- Kartendaten aus den Einträgen ---
	const farbeVon = (reise: string) => reiseFarbe(daten.reise(reise)?.farbe ?? 0, thema.dunkel);
	// Geplante Route der gerade offenen Reise (gestrichelt, bzw. Straßenroute, wenn berechnet)
	const planLinie = $derived.by((): GeoJSON.Feature[] => {
		if (page.route.id !== '/reise/[id]') return [];
		const r = daten.reise(page.params.id);
		const ziele = r ? geplanteZiele(r.id) : [];
		if (!r || ziele.length < 2) return [];
		const strasse = aktuellePlanRoute(r, ziele);
		return [
			{
				type: 'Feature',
				properties: { id: 'plan-' + r.id, reise: r.id, farbe: farbeVon(r.id), gerade: !strasse },
				geometry: { type: 'LineString', coordinates: strasse ? strasse.route : ziele.map((z) => [z.ort.lng, z.ort.lat]) }
			}
		];
	});
	const linien = $derived<GeoJSON.FeatureCollection>({
		type: 'FeatureCollection',
		features: [...planLinie, ...daten.eintraege
			.filter((e) => e.typ === 'drive')
			// ohne Straßenroute gerade Linien durch Start, Stopps und Ziel (offene Fahrt: bis zum letzten Stopp)
			.map((e) => ({ e, punkte: e.route?.length ? e.route : fahrtPunkte(e).map((o): [number, number] => [o.lng, o.lat]) }))
			.filter((x) => x.punkte.length > 1)
			.map(({ e, punkte }) => ({
				type: 'Feature',
				properties: { id: e.id, reise: e.reise, farbe: farbeVon(e.reise), gerade: !e.route?.length },
				geometry: { type: 'LineString', coordinates: punkte }
			}) as GeoJSON.Feature)
		]
	});
	const punkte = $derived<GeoJSON.FeatureCollection>({
		type: 'FeatureCollection',
		features: daten.eintraege
			.filter((e) => e.typ !== 'drive' && e.ort)
			.map((e) => ({
				type: 'Feature',
				properties: { id: e.id, reise: e.reise, typ: e.typ, farbe: farbeVon(e.reise) },
				geometry: { type: 'Point', coordinates: [e.ort!.lng, e.ort!.lat] }
			}))
	});
	/** laufende Fahrt (Fahrt-Modus) */
	const fahrt = $derived(daten.geladen ? laufendeFahrt() : undefined);
	const kartenFotos = $derived(daten.fotos.filter((f) => f.ort).map((f) => ({ id: f.id, lat: f.ort!.lat, lng: f.ort!.lng, url: f.vorschau })));

	// Je nach Seite: Plätze (nach Bewertung), Ziele der Merkliste oder geplante Ziele einer Reise
	const route = $derived(page.route.id);
	const extra = $derived(zusatzFuer(route, page.params.id, thema.dunkel, ui.sichtbarePlaetze ? new Set(ui.sichtbarePlaetze) : undefined));
	const routenBlass = $derived(!!ui.ortWahl || ['/plaetze', '/platz/[id]', '/ziele', '/statistik'].includes(route ?? ''));
	function extraGetippt(id: string) {
		if (daten.platz(id)) goto(`#/platz/${id}`);
		else if (daten.ziel(id)) ui.dialog = { art: 'ziel', id };
	}

	function punktGetippt(id: string) {
		const e = daten.eintrag(id);
		if (!e) return;
		const aufReise = page.route.id === '/reise/[id]' && page.params.id === e.reise;
		if (e.typ === 'stay' && e.platz && aufReise) goto(`#/platz/${e.platz}`);
		else {
			ui.markiert = e.id;
			goto(`#/reise/${e.reise}`);
			setTimeout(() => document.getElementById('e-' + e.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 400);
		}
		ui.oeffnen();
	}

	function fotoGetippt(ids: string[], i: number) {
		// Einzelnes Foto: in der Großansicht durch die Fotos seiner Reise (bzw. alle ohne Reise) blättern
		if (ids.length === 1) {
			const f = daten.foto(ids[0]);
			const liste = daten.fotos
				.filter((x) => x.ort && x.reise === f?.reise)
				.sort((a, b) => a.aufgenommen.localeCompare(b.aufgenommen))
				.map((x) => x.id);
			ui.gross = { ids: liste.length ? liste : ids, i: Math.max(0, liste.indexOf(ids[0])) };
		} else {
			const zeit = (id: string) => daten.foto(id)?.aufgenommen ?? '';
			ui.gross = { ids: [...ids].sort((a, b) => zeit(a).localeCompare(zeit(b))), i };
		}
	}

	// Fadenkreuz für „Ort auf der Karte wählen“: Mitte zwischen Suchfeld oben und Leiste unten
	let kreuz = $state({ x: 0, y: 0 });
	$effect(() => {
		if (ui.ortWahl) kreuz = ui.kreuz();
	});
	function ortUebernehmen() {
		const o = ui.karte?.ortBei(kreuz.x, kreuz.y) ?? null;
		ui.ortWahl?.fertig(o);
	}
	function langGedrueckt(o: { lat: number; lng: number }) {
		if (ui.ortWahl || ui.dialog) return;
		ui.pin = o;
	}

	const dialogOffen = $derived(!!ui.dialog);
</script>

<svelte:window ondragover={dragover} ondragleave={(e) => !e.relatedTarget && (ziehtDatei = false)} ondrop={drop} />

{#if ziehtDatei}
	<div class="ablage" transition:fade={{ duration: 120 }}>
		<p>Fotos loslassen – sie werden nach Aufnahmedatum der passenden Reise zugeordnet.</p>
	</div>
{/if}

<div class="app" class:breit={ui.breit}>
	<Karte
		bind:this={karte}
		farben={thema.dunkel ? KARTE_DUNKEL : KARTE_HELL}
		halo={halo(thema.dunkel)}
		{linien}
		{punkte}
		fotos={kartenFotos}
		fotosAn={ui.fotosAn}
		auswahl={ui.auswahl}
		ich={ui.ich}
		onpunkt={punktGetippt}
		onreise={(id) => goto(`#/reise/${id}`)}
		onfoto={fotoGetippt}
		onbereit={() => {
			if (ui.auswahl) ui.zeigeReise(ui.auswahl);
			else ui.zeigeAlles();
		}}
		onlang={langGedrueckt}
		onleer={() => (ui.pin = null)}
		pin={ui.pin}
		gedimmt={routenBlass}
		{extra}
		onextra={extraGetippt}
		laender={ui.laender ? { ...ui.laender, farbe: thema.dunkel ? '#ffd23f' : '#1d5c3a' } : null}
		onkartenfehler={() => ui.zeige('Die Karte wird blockiert. Bei Brave: Löwen-Symbol in der Adresszeile → Shields für diese Seite aus.', undefined, 12000)}
	/>

	{#if !ui.ortWahl && (ui.breit || ui.hoehe !== 'voll')}
		<div transition:fade={{ duration: 150 }}><Kartenmenue /></div>
	{/if}

	<!-- Beim „Ort wählen“ verschwindet alles außer Karte, Suche und Fadenkreuz -->
	{#if ui.breit}
		<aside class="leiste" class:weg={!!ui.ortWahl}>
			<div class="leiste-inhalt">{@render children()}</div>
		</aside>
	{:else}
		<Sheet bind:hoehe={ui.hoehe} bind:sichtbar={ui.sichtbar} klein={118} versteckt={!!ui.ortWahl}>
			{@render children()}
		</Sheet>
	{/if}

	{#if ui.ortWahl}
		<div class="wahlsuche" transition:fade={{ duration: 150 }}>
			<KartenSuche onwahl={(v) => ui.zeigeOrt(v, 16)} />
		</div>
		<div class="kreuz" style:left="{kreuz.x}px" style:top="{kreuz.y}px" transition:fade={{ duration: 150 }}>
			<Crosshair size={44} weight="bold" />
		</div>
		<div class="wahlleiste" class:breit={ui.breit} transition:fade={{ duration: 150 }}>
			<p>Karte verschieben, bis das Kreuz auf dem Ort liegt.</p>
			<div class="wahlknoepfe">
				<button class="knopf zweit" onclick={() => ui.ortWahl?.fertig(null)}>Abbrechen</button>
				<button class="knopf" onclick={ortUebernehmen}>Übernehmen</button>
			</div>
		</div>
	{:else if !dialogOffen && !ui.pin && (ui.breit || ui.hoehe !== 'voll')}
		<div class="hier-reihe" class:breit={ui.breit} style:bottom={ui.breit ? undefined : `${ui.sichtbar + 14}px`} transition:fade={{ duration: 150 }}>
			<!-- Fahrt-Modus: solange eine Fahrt läuft, ein Tipp = Stopp an der aktuellen Stelle -->
			{#if fahrt}
				<button class="hier stopp" onclick={() => stoppHier(fahrt)}><MapPinSimple size={20} weight="fill" /> Stopp hier</button>
			{/if}
			<button class="hier" onclick={() => (ui.dialog = { art: 'hier' })}>
				<Plus size={20} weight="bold" />
				{ui.breit || fahrt ? 'Eintragen' : 'Hier eintragen'}
			</button>
		</div>
	{/if}

	{#if ui.dialog?.art === 'reise'}
		<ReiseFormular id={ui.dialog.id} />
	{:else if ui.dialog?.art === 'eintrag'}
		<!-- key: aus einer Fahrt heraus einen Stopp öffnen = neues Formular statt des alten -->
		{#key ui.dialog}
			<EintragFormular id={ui.dialog.id} vorlage={ui.dialog.vorlage} kostenNeu={ui.dialog.kostenNeu} />
		{/key}
	{:else if ui.dialog?.art === 'hier'}
		<HierEintragen />
	{:else if ui.dialog?.art === 'platz'}
		<PlatzFormular id={ui.dialog.id} />
	{:else if ui.dialog?.art === 'notiz'}
		<NotizFormular eintrag={ui.dialog.eintrag} datum={ui.dialog.datum} />
	{:else if ui.dialog?.art === 'ziel'}
		<ZielFormular id={ui.dialog.id} vorlage={ui.dialog.vorlage} />
	{:else if ui.dialog?.art === 'stopp'}
		<StoppArt id={ui.dialog.id} />
	{:else if ui.dialog?.art === 'zuordnen'}
		<FotoZuordnen fotos={ui.dialog.fotos} />
	{:else if ui.dialog?.art === 'pdf'}
		<PdfDialog reise={ui.dialog.reise} />
	{/if}

	<PinLeiste />
	<Hinweis />
	<Grossansicht />
	<Aktionen />
	<NeueVersion />
</div>

<style>
	.app {
		position: fixed;
		inset: 0;
		overflow: hidden;
	}
	.ablage {
		position: fixed;
		inset: 12px;
		z-index: 80;
		display: grid;
		place-items: center;
		border: 3px dashed var(--signal);
		border-radius: var(--radius-gross);
		background: color-mix(in srgb, var(--grund) 85%, transparent);
		pointer-events: none;
	}
	.ablage p {
		max-width: 360px;
		font-size: 20px;
		font-weight: 650;
		text-align: center;
	}
	.leiste {
		position: absolute;
		z-index: 20;
		top: 0;
		left: 0;
		bottom: 0;
		width: var(--leiste-breite);
		background: var(--flaeche);
		box-shadow: var(--schatten-leiste);
	}
	.leiste.weg {
		transform: translateX(-100%);
		visibility: hidden;
	}
	.leiste {
		transition:
			transform 0.3s var(--sanft),
			visibility 0.3s;
	}
	.wahlsuche {
		position: absolute;
		z-index: 30;
		top: calc(env(safe-area-inset-top) + 18px);
		left: 12px;
		right: 12px;
		max-width: 560px;
		margin: 0 auto;
	}
	.leiste-inhalt {
		height: 100%;
		overflow-y: auto;
		/* Platz für den Scrollbalken immer freihalten – sonst springt der Inhalt, sobald er erscheint */
		scrollbar-gutter: stable;
		padding: 14px 0 40px;
	}
	.hier-reihe {
		position: absolute;
		z-index: 19;
		right: 14px;
		display: flex;
		gap: 8px;
		transition: bottom 0.42s var(--sanft);
	}
	.hier-reihe.breit {
		right: 24px;
		bottom: 28px;
	}
	.hier.stopp {
		background: var(--signal);
		color: var(--signal-text);
	}
	.hier {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 50px;
		padding: 0 20px 0 16px;
		border: 0;
		border-radius: var(--radius);
		background: var(--akzent);
		color: var(--akzent-text);
		font-weight: 620;
		font-size: 16px;
		box-shadow: var(--knopf-schatten);
	}
	.hier:active {
		transform: scale(0.97);
	}
	.kreuz {
		position: absolute;
		z-index: 25;
		transform: translate(-50%, -50%);
		color: var(--text);
		filter: drop-shadow(0 0 2px var(--flaeche)) drop-shadow(0 0 4px var(--flaeche));
		pointer-events: none;
	}
	.wahlleiste {
		position: absolute;
		z-index: 30;
		left: 10px;
		right: 10px;
		bottom: calc(10px + env(safe-area-inset-bottom));
		padding: 14px;
		border-radius: var(--radius-gross);
		background: var(--flaeche);
		box-shadow: var(--schatten-dialog);
	}
	.wahlleiste.breit {
		left: calc(var(--leiste-breite) + 24px);
		right: auto;
		width: 420px;
		bottom: 24px;
	}
	.wahlleiste p {
		margin-bottom: 12px;
		color: var(--text-2);
		font-size: 15px;
	}
	.wahlknoepfe {
		display: flex;
		gap: 10px;
	}
	.wahlknoepfe .knopf {
		flex: 1;
	}
</style>
