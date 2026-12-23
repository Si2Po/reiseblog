<!-- Konto: anmelden / Konto anlegen / Abgleich-Status / Verschlüsselung (Tresor). -->
<script lang="ts">
	import ArrowsClockwise from 'phosphor-svelte/lib/ArrowsClockwise';
	import CheckCircle from 'phosphor-svelte/lib/CheckCircle';
	import WarningCircle from 'phosphor-svelte/lib/WarningCircle';
	import Key from 'phosphor-svelte/lib/Key';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import { slide } from 'svelte/transition';
	import { abgleich, wartetText } from '#lib/db/abgleich.svelte.ts';
	import { tresor } from '#lib/db/tresor.svelte.ts';
	import Tresor from './Tresor.svelte';
	import { ui } from '#lib/ui.svelte.ts';
	import { formatDistanceToNow } from 'date-fns';
	import { de } from 'date-fns/locale';

	let email = $state('');
	let passwort = $state('');
	let laeuft = $state(false);
	let fehler = $state('');

	async function los(neu: boolean) {
		fehler = '';
		laeuft = true;
		try {
			await abgleich.anmelden(email.trim(), passwort, neu);
			passwort = '';
			ui.zeige(neu ? 'Konto angelegt' : 'Angemeldet');
		} catch (e) {
			fehler = (e as Error).message;
		} finally {
			laeuft = false;
		}
	}
	// Anmelde-Passwort ändern
	let pwOffen = $state(false);
	let neuPw = $state('');
	let neuPw2 = $state('');
	let pwFehler = $state('');
	const neuOk = $derived(neuPw.length >= 6 && neuPw === neuPw2);
	async function pwSpeichern() {
		pwFehler = '';
		laeuft = true;
		try {
			await abgleich.passwortAendern(neuPw);
			neuPw = neuPw2 = '';
			pwOffen = false;
			ui.zeige('Anmelde-Passwort geändert');
		} catch (e) {
			pwFehler = (e as Error).message;
		} finally {
			laeuft = false;
		}
	}
	const ok = $derived(/.+@.+\..+/.test(email.trim()) && passwort.length >= 6);
</script>

<section>
	<h4>Konto und Abgleich</h4>
	{#if !abgleich.moeglich}
		<p class="hilfe">
			Noch nicht eingerichtet – alle Daten bleiben vorerst nur auf diesem Gerät. Zum Einrichten siehe <b>supabase/ANLEITUNG.md</b>.
		</p>
	{:else if abgleich.email}
		<div class="status">
			{#if abgleich.fehler}
				<WarningCircle size={22} weight="fill" class="warn" />
			{:else}
				<CheckCircle size={22} weight="fill" class="gut" />
			{/if}
			<span class="txt">
				<b>{abgleich.email}</b>
				<span>
					{#if !tresor.offen}Wartet auf die Verschlüsselung
					{:else if abgleich.laeuft}Wird abgeglichen …
					{:else if abgleich.fehler}{abgleich.fehler}
					{:else if abgleich.wartet}{wartetText(abgleich.wartet)}{navigator.onLine ? '' : ' (kein Internet)'}
					{:else if abgleich.zuletzt}Abgeglichen {formatDistanceToNow(abgleich.zuletzt, { locale: de, addSuffix: true })}
					{:else}Noch nicht abgeglichen{/if}
				</span>
			</span>
		</div>
		<Tresor />
		<button class="aufklapp" onclick={() => (pwOffen = !pwOffen)} aria-expanded={pwOffen}>
			<Key size={18} /> Anmelde-Passwort ändern
			<CaretDown size={14} style="margin-left:auto; transform: rotate({pwOffen ? 180 : 0}deg); transition: transform .2s" />
		</button>
		{#if pwOffen}
			<form
				transition:slide={{ duration: 180 }}
				onsubmit={(e) => {
					e.preventDefault();
					if (neuOk) pwSpeichern();
				}}
			>
				<p class="hilfe oben">Das Passwort zum Anmelden. Das Tagebuch-Passwort (Verschlüsselung) bleibt davon unberührt.</p>
				<label class="feld"><span class="name">Neues Anmelde-Passwort</span><input type="password" autocomplete="new-password" bind:value={neuPw} minlength="6" /></label>
				<label class="feld"><span class="name">Noch einmal</span><input type="password" autocomplete="new-password" bind:value={neuPw2} /></label>
				{#if pwFehler}<p class="fehler">{pwFehler}</p>{/if}
				<button class="knopf breit" type="submit" disabled={!neuOk || laeuft}>{laeuft ? 'Einen Moment …' : 'Passwort ändern'}</button>
			</form>
		{/if}
		<div class="zeile">
			<button class="knopf zweit" onclick={() => abgleich.jetzt()} disabled={abgleich.laeuft || !tresor.offen}>
				<ArrowsClockwise size={18} /> Abgleichen
			</button>
			<button class="knopf still" onclick={() => abgleich.abmelden()}>Abmelden</button>
		</div>
		<p class="hilfe">Wer sich mit demselben Konto anmeldet und das Tagebuch-Passwort kennt (z. B. deine Partnerin), sieht und bearbeitet dieselben Reisen. Beim Abmelden wird der Schlüssel von diesem Gerät entfernt; die Reisen bleiben hier.</p>
	{:else}
		<form
			onsubmit={(e) => {
				e.preventDefault();
				los(false);
			}}
		>
			<label class="feld"><span class="name">E-Mail</span><input type="email" autocomplete="email" bind:value={email} /></label>
			<label class="feld"
				><span class="name">Passwort</span><input type="password" autocomplete="current-password" bind:value={passwort} minlength="6" /></label
			>
			{#if fehler}<p class="fehler">{fehler}</p>{/if}
			<div class="zeile">
				<button class="knopf" type="submit" disabled={!ok || laeuft}>Anmelden</button>
				<button class="knopf zweit" type="button" disabled={!ok || laeuft} onclick={() => los(true)}>Konto anlegen</button>
			</div>
		</form>
		<p class="hilfe">Mit Konto sind deine Reisen auf iPhone und PC gleich und Fotos werden online gesichert – Ende-zu-Ende verschlüsselt, nur du kannst sie lesen.</p>
	{/if}
</section>

<style>
	.status {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-bottom: 12px;
	}
	.status :global(.gut) {
		color: var(--stern);
	}
	.status :global(.warn) {
		color: var(--gefahr);
	}
	.txt {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.txt span {
		color: var(--text-2);
		font-size: 14px;
	}
	.oben {
		margin: 0 0 12px;
	}
	.breit {
		width: 100%;
		margin-bottom: 12px;
	}
	.fehler {
		margin: -4px 0 12px;
		color: var(--gefahr);
		font-size: 14px;
	}
</style>
