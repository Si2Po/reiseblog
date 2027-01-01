<!--
  Nach „Stopp hier“: Der Stopp ist schon gespeichert. Hier mit einem Tipp sagen, wofür angehalten wurde
  (setzt Merkmal „anlass“ und den Titel; der Ort bleibt in der Zeile darunter sichtbar).
  „Tanken“ öffnet gleich die Details mit Kilometerstand, Liter und einer Tank-Ausgabe.
  Andere Anlässe schließen mit einem Hinweis, über den sich noch ein Foto hinzufügen lässt.
-->
<script lang="ts">
	import Camera from 'phosphor-svelte/lib/Camera';
	import PencilSimple from 'phosphor-svelte/lib/PencilSimple';
	import Dialog from '#lib/ui/Dialog.svelte';
	import { daten } from '#lib/db/daten.svelte.ts';
	import { ui } from '#lib/ui.svelte.ts';
	import { merkmal } from '#lib/merkmale.ts';
	import { fotosWaehlen } from '#lib/fotos/import.ts';
	import { ANLASS_SYMBOL } from '#lib/ui/typSymbol.ts';

	let { id }: { id: string } = $props();

	const s = $derived(daten.eintrag(id));
	const optionen = merkmal('anlass')!.optionen!;
	const ortName = $derived(s?.ort?.name);

	const zu = () => (ui.dialog = null);

	async function waehlen(key: string, name: string) {
		if (!s) return;
		// eigenen Titel behalten; Ortsname, „Stopp“ oder ein anderer Anlass wird ersetzt
		const ersetzbar = [s.ort?.name, 'Stopp', ...optionen.map((o) => o.name)].includes(s.titel);
		const neu = await daten.speichern('eintraege', { ...s, titel: ersetzbar ? name : s.titel, merkmale: { ...s.merkmale, anlass: key } });
		if (key === 'tanken') {
			ui.dialog = { art: 'eintrag', id: neu.id, kostenNeu: true };
			return;
		}
		// Text vor dem Schließen bilden (danach ist der Dialog abgebaut)
		const text = `${name}${ortName ? ` in ${ortName}` : ''} eingetragen`;
		zu();
		ui.zeige(text, () => fotosWaehlen({ reise: neu.reise, eintrag: neu.id }), 8000, 'Foto');
	}
</script>

<Dialog titel="Stopp eingetragen" onschliessen={zu}>
	{#if s}
		<p class="wo">
			{#if s.ort}{ortName ?? 'Hier'} · {s.zeit?.slice(0, 5)}{:else}Ohne Standort – den Ort kannst du in den Details setzen.{/if}
		</p>
		<p class="frage">Wofür habt ihr angehalten?</p>
		<div class="anlaesse">
			{#each optionen as o (o.key)}
				{@const Sym = ANLASS_SYMBOL[o.key]}
				<button type="button" class:an={s.merkmale?.anlass === o.key} onclick={() => waehlen(o.key, o.name)}>
					<Sym size={22} />
					{o.name}
				</button>
			{/each}
		</div>
		<div class="weiter">
			<button type="button" class="knopf zweit" onclick={() => fotosWaehlen({ reise: s.reise, eintrag: s.id })}><Camera size={18} /> Foto</button>
			<button type="button" class="knopf zweit" onclick={() => (ui.dialog = { art: 'eintrag', id: s.id })}><PencilSimple size={18} /> Details</button>
		</div>
	{/if}

	{#snippet fuss()}
		<button class="knopf" onclick={zu}>Fertig</button>
	{/snippet}
</Dialog>

<style>
	.wo {
		margin: 0 0 14px;
		color: var(--text-2);
	}
	.frage {
		margin: 0 0 8px;
		font-weight: 620;
	}
	.anlaesse {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
		gap: 8px;
		margin-bottom: 16px;
	}
	.anlaesse button {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 52px;
		padding: 0 14px;
		border: 1px solid var(--linie);
		border-radius: var(--radius);
		background: var(--flaeche-2);
		color: var(--text);
		font: inherit;
		font-weight: 600;
		text-align: left;
	}
	.anlaesse button.an {
		background: var(--text);
		border-color: var(--text);
		color: var(--flaeche);
	}
	.weiter {
		display: flex;
		gap: 8px;
	}
	.weiter .knopf {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
	}
</style>
