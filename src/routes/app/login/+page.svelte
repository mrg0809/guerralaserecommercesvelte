<script lang="ts">
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { supabase } from '$lib/supabaseClient';
	import { userStore } from '$lib/stores/user';

	let email = $state('');
	let password = $state('');
	let loading = $state(false);
	let errorMsg = $state('');

	async function handleSubmit(e: Event) {
		e.preventDefault();
		errorMsg = '';
		loading = true;

		try {
			const { data, error } = await supabase.auth.signInWithPassword({
				email: email.trim(),
				password
			});

			if (error) {
				errorMsg = 'Correo o contraseña incorrectos.';
				return;
			}

			if (data.user) {
				await userStore.forceRefresh();
				const redirectParam = $page.url.searchParams.get('redirect');
				const safeRedirect =
					redirectParam && redirectParam.startsWith('/app') ? redirectParam : '/app';
				goto(safeRedirect, { replaceState: true });
			}
		} catch {
			errorMsg = 'No se pudo iniciar sesión. Revisa tu conexión.';
		} finally {
			loading = false;
		}
	}
</script>

<div class="flex min-h-screen items-center justify-center bg-zinc-950 px-4 py-10">
	<div class="w-full max-w-sm space-y-6">
		<div class="text-center space-y-2">
			<img
				src="/logolaserblanco.png"
				alt="Guerra Láser"
				class="mx-auto h-11 w-auto object-contain"
			/>
			<h1 class="text-xl font-bold tracking-tight text-white">Catálogo Interno</h1>
			<p class="text-xs text-zinc-400">
				Acceso exclusivo para equipo de ventas y soporte de Guerra Láser
			</p>
		</div>

		<form
			onsubmit={handleSubmit}
			class="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/90 p-5 shadow-2xl"
		>
			{#if errorMsg}
				<div class="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
					{errorMsg}
				</div>
			{/if}

			<div class="space-y-1.5">
				<label for="app-email" class="block text-xs font-semibold text-zinc-300">
					Correo corporativo
				</label>
				<input
					id="app-email"
					type="email"
					bind:value={email}
					required
					autocomplete="email"
					placeholder="ventas@guerralaser.com"
					class="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500"
				/>
			</div>

			<div class="space-y-1.5">
				<label for="app-password" class="block text-xs font-semibold text-zinc-300">
					Contraseña
				</label>
				<input
					id="app-password"
					type="password"
					bind:value={password}
					required
					autocomplete="current-password"
					placeholder="••••••••"
					class="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500"
				/>
			</div>

			<button
				type="submit"
				disabled={loading}
				class="w-full rounded-xl bg-red-600 py-3 text-sm font-bold text-white transition hover:bg-red-500 active:scale-[0.99] disabled:opacity-50"
			>
				{loading ? 'Ingresando...' : 'Entrar al catálogo'}
			</button>
		</form>

		<p class="text-center text-[11px] text-zinc-500">
			¿Problemas de acceso? Solicita activación a tu administrador.
		</p>
	</div>
</div>
