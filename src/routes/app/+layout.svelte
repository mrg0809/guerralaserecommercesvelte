<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { get } from 'svelte/store';
	import { supabase } from '$lib/supabaseClient';
	import { userStore } from '$lib/stores/user';
	import { clearInternalCatalogOfflineCache } from '$lib/internal-catalog/offlineStore';
	import InstallPwaBanner from '$lib/components/internal-catalog/InstallPwaBanner.svelte';
	import WhatsAppQuoteDrawer from '$lib/components/internal-catalog/WhatsAppQuoteDrawer.svelte';
	import { quoteCart, quoteDrawerOpen } from '$lib/internal-catalog/quoteCartStore';

	let { children } = $props();

	let authState = $state<'loading' | 'authorized' | 'denied' | 'login'>('loading');
	let userEmail = $state<string>('');
	let canManage = $state(false);
	let isOnline = $state(true);
	let quoteCount = $state(0);

	const isLoginRoute = $derived($page.url.pathname.startsWith('/app/login'));

	async function evaluateAuth() {
		if (isLoginRoute) {
			authState = 'login';
			return;
		}

		const {
			data: { session }
		} = await supabase.auth.getSession();

		if (!session?.user) {
			authState = 'login';
			const target = encodeURIComponent($page.url.pathname + $page.url.search);
			goto(`/app/login?redirect=${target}`, { replaceState: true });
			return;
		}

		userEmail = session.user.email || '';

		await userStore.init();
		const state = get(userStore);

		const roles = state.roles || [];
		const permissions = state.permissions || [];
		const hasAccess =
			permissions.includes('use_internal_catalog') ||
			roles.includes('admin') ||
			roles.includes('superadmin') ||
			roles.includes('tecnico') ||
			roles.includes('ventas');

		canManage = roles.includes('admin') || roles.includes('superadmin');

		if (!hasAccess) {
			authState = 'denied';
			return;
		}

		authState = 'authorized';
	}

	onMount(() => {
		quoteCart.init();
		const unsubQuote = quoteCart.subscribe((items) => {
			quoteCount = items.length;
		});

		isOnline = navigator.onLine;
		const onOnline = () => (isOnline = true);
		const onOffline = () => (isOnline = false);
		window.addEventListener('online', onOnline);
		window.addEventListener('offline', onOffline);

		// Registrar Service Worker exclusivamente para la PWA interna
		if ('serviceWorker' in navigator) {
			navigator.serviceWorker
				.register('/service-worker.js', { type: 'module' })
				.catch((err) => {
					// Fallback para navegadores que no acepten module en SW compilado
					navigator.serviceWorker
						.register('/service-worker.js')
						.catch((fallbackErr) => console.warn('SW no registrado:', err, fallbackErr));
				});
		}

		void evaluateAuth();

		const {
			data: { subscription }
		} = supabase.auth.onAuthStateChange((event) => {
			if (event === 'SIGNED_OUT') {
				clearInternalCatalogOfflineCache();
				userStore.logout();
				if (!$page.url.pathname.startsWith('/app/login')) {
					goto('/app/login', { replaceState: true });
				}
			} else if (event === 'SIGNED_IN') {
				void evaluateAuth();
			}
		});

		return () => {
			unsubQuote();
			window.removeEventListener('online', onOnline);
			window.removeEventListener('offline', onOffline);
			subscription.unsubscribe();
		};
	});

	$effect(() => {
		const _path = $page.url.pathname;
		if (typeof window !== 'undefined') {
			void evaluateAuth();
		}
	});

	async function handleLogout() {
		clearInternalCatalogOfflineCache();
		await supabase.auth.signOut();
		userStore.logout();
		goto('/app/login', { replaceState: true });
	}
</script>

<svelte:head>
	<title>Guerra Láser · Catálogo Interno</title>
	<meta name="theme-color" content="#09090b" />
	<meta name="apple-mobile-web-app-capable" content="yes" />
	<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
	<meta name="apple-mobile-web-app-title" content="GL Equipos" />
	<link rel="apple-touch-icon" href="/icons/app-192.png" />
</svelte:head>

<div class="min-h-screen bg-zinc-950 text-zinc-100 antialiased selection:bg-red-600/40 selection:text-white">
	{#if isLoginRoute}
		{@render children()}
	{:else if authState === 'loading'}
		<div class="flex min-h-screen flex-col items-center justify-center gap-3 px-6">
			<img src="/logolaserblanco.png" alt="Guerra Láser" class="h-10 w-auto opacity-90" />
			<div class="h-5 w-5 animate-spin rounded-full border-2 border-zinc-700 border-t-red-500"></div>
			<p class="text-xs text-zinc-400">Verificando acceso del equipo...</p>
		</div>
	{:else if authState === 'denied'}
		<div class="flex min-h-screen items-center justify-center px-4">
			<div class="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center space-y-4">
				<img src="/logolaserblanco.png" alt="Guerra Láser" class="mx-auto h-9 w-auto" />
				<h1 class="text-lg font-bold text-white">Acceso restringido</h1>
				<p class="text-xs leading-relaxed text-zinc-400">
					La cuenta <span class="font-medium text-zinc-200">{userEmail}</span> no tiene permisos para usar el catálogo interno de ventas y soporte.
				</p>
				<div class="flex flex-col gap-2 pt-2">
					<button
						type="button"
						onclick={handleLogout}
						class="w-full rounded-xl bg-red-600 py-2.5 text-xs font-bold text-white hover:bg-red-500"
					>
						Cambiar de cuenta
					</button>
					<a
						href="/"
						class="w-full rounded-xl border border-zinc-700 py-2.5 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
					>
						Ir a la tienda pública
					</a>
				</div>
			</div>
		</div>
	{:else if authState === 'authorized'}
		<header class="sticky top-0 z-40 border-b border-zinc-800/90 bg-zinc-950/90 backdrop-blur-md">
			<div class="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3.5 py-2.5">
				<a href="/app" class="flex min-w-0 items-center gap-2.5">
					<img
						src="/logolaserblanco.png"
						alt="Guerra Láser"
						class="h-7 w-auto flex-shrink-0 object-contain"
					/>
					<div class="min-w-0">
						<div class="flex items-center gap-1.5">
							<span class="truncate text-sm font-bold tracking-tight text-white">
								Catálogo Interno
							</span>
							<span
								class="h-2 w-2 flex-shrink-0 rounded-full {isOnline
									? 'bg-emerald-500'
									: 'bg-amber-400 animate-pulse'}"
								title={isOnline ? 'En línea' : 'Modo sin conexión (caché)'}
							></span>
						</div>
					</div>
				</a>

				<div class="flex flex-shrink-0 items-center gap-1.5">
					<button
						type="button"
						onclick={() => quoteDrawerOpen.set(true)}
						class="relative rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition {quoteCount > 0
							? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
							: 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-white'}"
						title="Abrir cotización WhatsApp"
					>
						Cotiz.{quoteCount > 0 ? ` (${quoteCount})` : ''}
					</button>
					{#if canManage}
						<a
							href="/admin/catalogo-interno"
							class="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-300 hover:border-zinc-700 hover:text-white"
							title="Administrar plantillas y recursos"
						>
							Admin
						</a>
					{/if}
					<button
						type="button"
						onclick={handleLogout}
						class="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
					>
						Salir
					</button>
				</div>
			</div>
		</header>

		{#if !isOnline}
			<div class="border-b border-amber-500/20 bg-amber-500/10 px-4 py-1.5 text-center text-[11px] font-medium text-amber-300">
				Sin conexión · Mostrando fichas, precios y mensajes guardados en caché
			</div>
		{/if}

		<div class="mx-auto max-w-4xl px-3.5 py-3 {quoteCount > 0 ? 'pb-24' : 'pb-12'}">
			<InstallPwaBanner />
			{@render children()}
		</div>

		<WhatsAppQuoteDrawer />
	{/if}
</div>
