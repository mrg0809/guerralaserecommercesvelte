import { getImageKitUrlWithTransform } from '$lib/storage';

function toPdfFriendlyImageUrl(url: string): string {
	if (!url) return '';
	// Forzar JPEG cuadrado limpio cuando viene de ImageKit (jsPDF no soporta WebP)
	if (url.includes('ik.imagekit.io')) {
		return getImageKitUrlWithTransform(url, 'tr=w-320,h-320,cm-pad_resize,bg-FFFFFF,q-85,f-jpg');
	}
	return url;
}

export async function loadImageForPdf(
	url: string
): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG' } | null> {
	if (!url) return null;

	try {
		const fetchUrl = toPdfFriendlyImageUrl(url);
		const response = await fetch(fetchUrl);
		if (!response.ok) return null;

		const contentType = (response.headers.get('content-type') || '').toLowerCase();
		const format: 'PNG' | 'JPEG' = contentType.includes('png') ? 'PNG' : 'JPEG';
		const mime = format === 'PNG' ? 'image/png' : 'image/jpeg';

		// Compatible con Node.js (SSR/API) y navegador (sin depender de FileReader en servidor)
		if (typeof Buffer !== 'undefined') {
			const arrayBuffer = await response.arrayBuffer();
			const base64 = Buffer.from(arrayBuffer).toString('base64');
			return { dataUrl: `data:${mime};base64,${base64}`, format };
		}

		const blob = await response.blob();
		const dataUrl = await new Promise<string>((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(reader.result as string);
			reader.onerror = reject;
			reader.readAsDataURL(blob);
		});

		return { dataUrl, format };
	} catch {
		return null;
	}
}
