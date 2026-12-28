<script lang="ts">
	import { onMount } from 'svelte';

	interface BeforeInstallPromptEvent extends Event {
		prompt: () => Promise<void>;
		userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
	}

	let deferredPrompt = $state<BeforeInstallPromptEvent | null>(null);
	let showIosHint = $state(false);
	let dismissed = $state(false);

	const DISMISS_KEY = 'gl_app_install_banner_dismissed';

	onMount(() => {
		if (sessionStorage.getItem(DISMISS_KEY) === '1') {
			dismissed = true;
			return;
		}

		const isStandalone =
			window.matchMedia('(display-mode: standalone)').matches ||
			Boolean((navigator as any).standalone);
		if (isStandalone) return;

		const ua = navigator.userAgent.toLowerCase();
		const isIos = /iphone|ipad|ipod/.test(ua);
		const isSafari = /safari/.test(ua) && !/crios|fxios|edgios/.test(ua);
		if (isIos && isSafari) {
			showIosHint = true;
		}

		const handlePrompt = (e: Event) => {
			e.preventDefault();
			deferredPrompt = e as BeforeInstallPromptEvent;
		};

		window.addEventListener('beforeinstallprompt', handlePrompt);
		return () => {
			window.removeEventListener('beforeinstallprompt', handlePrompt);
		};
	});

	async function installApp() {
		if (!deferredPrompt) return;
		await deferredPrompt.prompt();
		const choice = await deferredPrompt.userChoice;
		if (choice.outcome === 'accepted') {
			deferredPrompt = null;
		}
	}

	function dismiss() {
		dismissed = true;
		sessionStorage.setItem(DISMISS_KEY, '1');
	}
</script>

{#if !dismissed && (deferredPrompt || showIosHint)}
	<div class="mb-3 flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/90 px-3.5 py-2.5 text-xs text-zinc-200">
		{#if deferredPrompt}
			<div class="min-w-0">
				<p class="font-semibold text-white">Instalar Guerra Láser Equipos</p>
				<p class="text-zinc-400">Accede rápido desde tu pantalla de inicio y consulta sin conexión.</p>
			</div>
			<div class="flex flex-shrink-0 items-center gap-2">
				<button
					type="button"
					onclick={installApp}
					class="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-500"
				>
					Instalar
				</button>
				<button
					type="button"
					onclick={dismiss}
					class="p-1 text-zinc-400 hover:text-zinc-200"
					aria-label="Cerrar aviso"
				>
					✕
				</button>
			</div>
		{:else if showIosHint}
			<div class="min-w-0">
				<p class="font-semibold text-white">Instalar en iPhone / iPad</p>
				<p class="text-zinc-400">
					Toca <span class="font-semibold text-zinc-200">Compartir</span> y luego
					<span class="font-semibold text-zinc-200">"Añadir a pantalla de inicio"</span>.
				</p>
			</div>
			<button
				type="button"
				onclick={dismiss}
				class="flex-shrink-0 p-1 text-zinc-400 hover:text-zinc-200"
				aria-label="Cerrar aviso"
			>
				✕
			</button>
		{/if}
	</div>
{/if}
