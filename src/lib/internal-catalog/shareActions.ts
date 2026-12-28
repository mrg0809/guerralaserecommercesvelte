export async function copyTextToClipboard(text: string): Promise<boolean> {
	if (typeof window === 'undefined') return false;

	try {
		if (navigator.clipboard && window.isSecureContext) {
			await navigator.clipboard.writeText(text);
			return true;
		}
	} catch {
		// Fallback below
	}

	try {
		const textarea = document.createElement('textarea');
		textarea.value = text;
		textarea.style.position = 'fixed';
		textarea.style.left = '-9999px';
		textarea.style.top = '0';
		document.body.appendChild(textarea);
		textarea.focus();
		textarea.select();
		const ok = document.execCommand('copy');
		document.body.removeChild(textarea);
		return ok;
	} catch {
		return false;
	}
}

export function buildWhatsAppShareUrl(text: string, phone?: string): string {
	const cleanPhone = phone ? phone.replace(/\D/g, '') : '';
	const base = cleanPhone ? `https://wa.me/${cleanPhone}` : 'https://wa.me/';
	return `${base}?text=${encodeURIComponent(text)}`;
}

export function buildImageProxyUrl(imageUrl: string, format: 'jpg' | 'png' = 'jpg'): string {
	const params = new URLSearchParams({
		url: imageUrl,
		format
	});
	return `/api/catalogo-interno/image-proxy?${params.toString()}`;
}

async function convertBlobToPng(blob: Blob): Promise<Blob> {
	if (blob.type === 'image/png') return blob;

	const bitmap = await createImageBitmap(blob);
	const canvas = document.createElement('canvas');
	canvas.width = bitmap.width;
	canvas.height = bitmap.height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('No se pudo crear contexto de canvas');
	ctx.drawImage(bitmap, 0, 0);
	bitmap.close();

	return await new Promise<Blob>((resolve, reject) => {
		canvas.toBlob((out) => {
			if (out) resolve(out);
			else reject(new Error('Error convirtiendo imagen a PNG'));
		}, 'image/png');
	});
}

export async function copyImageToClipboard(
	imageUrl: string
): Promise<{ ok: boolean; message: string }> {
	if (typeof window === 'undefined') {
		return { ok: false, message: 'No disponible en servidor' };
	}

	if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
		const copiedUrl = await copyTextToClipboard(imageUrl);
		return {
			ok: copiedUrl,
			message: copiedUrl
				? 'Tu navegador no permite copiar imágenes binarias; se copió el enlace de la imagen.'
				: 'No se pudo copiar la imagen en este navegador.'
		};
	}

	try {
		const res = await fetch(buildImageProxyUrl(imageUrl, 'png'));
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const rawBlob = await res.blob();
		const pngBlob = await convertBlobToPng(rawBlob);
		await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
		return { ok: true, message: 'Imagen copiada al portapapeles (lista para pegar).' };
	} catch (error) {
		console.error('Error copiando imagen:', error);
		return {
			ok: false,
			message: 'No se pudo copiar la imagen. Intenta copiar el enlace público /info.'
		};
	}
}

export function canShareFilesOnDevice(): boolean {
	if (typeof navigator === 'undefined') return false;
	return typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
}

export async function shareImagePack(options: {
	imageUrls: string[];
	title: string;
	text: string;
	fallbackUrl: string;
	slug: string;
}): Promise<{ ok: boolean; mode: 'files' | 'link' | 'clipboard' | 'cancelled'; message: string }> {
	if (typeof window === 'undefined') {
		return { ok: false, mode: 'clipboard', message: 'Solo disponible en navegador.' };
	}

	const selectedUrls = options.imageUrls.slice(0, 5);

	// 1. Intentar Web Share API con archivos adjuntos (ideal en móvil)
	if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && selectedUrls.length > 0) {
		try {
			const files = await Promise.all(
				selectedUrls.map(async (url, idx) => {
					const res = await fetch(buildImageProxyUrl(url, 'jpg'));
					if (!res.ok) throw new Error(`Error descargando foto ${idx + 1}`);
					const blob = await res.blob();
					const ext = blob.type.includes('png') ? 'png' : 'jpg';
					return new File([blob], `${options.slug}-${idx + 1}.${ext}`, {
						type: blob.type || 'image/jpeg'
					});
				})
			);

			if (navigator.canShare({ files })) {
				await navigator.share({
					title: options.title,
					text: options.text,
					files
				});
				return {
					ok: true,
					mode: 'files',
					message: `Paquete de ${files.length} foto(s) compartido.`
				};
			}
		} catch (error: any) {
			if (error?.name === 'AbortError') {
				return { ok: false, mode: 'cancelled', message: 'Compartido cancelado.' };
			}
			console.warn('Web Share con archivos no soportado o falló, usando fallback:', error);
		}
	}

	// 2. Fallback: Web Share solo texto + enlace limpio /info/[slug]
	if (typeof navigator.share === 'function') {
		try {
			await navigator.share({
				title: options.title,
				text: options.text,
				url: options.fallbackUrl
			});
			return {
				ok: true,
				mode: 'link',
				message: 'Tu dispositivo no permite adjuntar múltiples fotos; se compartió el enlace con la galería.'
			};
		} catch (error: any) {
			if (error?.name === 'AbortError') {
				return { ok: false, mode: 'cancelled', message: 'Compartido cancelado.' };
			}
		}
	}

	// 3. Fallback final (escritorio): copiar texto + link limpio al portapapeles
	const combined = `${options.text}\n${options.fallbackUrl}`;
	const copied = await copyTextToClipboard(combined);
	return {
		ok: copied,
		mode: 'clipboard',
		message: copied
			? 'Web Share no disponible en este navegador. Se copió el mensaje y enlace de galería al portapapeles.'
			: 'No se pudo compartir ni copiar al portapapeles.'
	};
}
