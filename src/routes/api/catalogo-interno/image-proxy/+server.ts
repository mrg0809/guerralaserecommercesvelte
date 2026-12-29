import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { PUBLIC_SUPABASE_URL } from '$env/static/public';
import { IMAGEKIT_BASE_URL, PRODUCT_IMAGES_BUCKET, getImageKitUrl } from '$lib/storage';

const SUPABASE_HOST = new URL(PUBLIC_SUPABASE_URL).hostname;
const IMAGEKIT_HOST = new URL(IMAGEKIT_BASE_URL).hostname;

function buildSafeImageFetchUrl(rawUrl: string, format: 'jpg' | 'png'): string | null {
	const normalized = getImageKitUrl(rawUrl.trim());
	if (!normalized) return null;

	let parsed: URL;
	try {
		parsed = new URL(normalized);
	} catch {
		return null;
	}

	if (parsed.protocol !== 'https:') return null;

	const isAllowedImageKit =
		parsed.hostname === IMAGEKIT_HOST && parsed.pathname.startsWith('/oljeu5ae7y/');
	const isAllowedSupabase =
		parsed.hostname === SUPABASE_HOST &&
		parsed.pathname.startsWith(`/storage/v1/object/public/${PRODUCT_IMAGES_BUCKET}/`);

	if (!isAllowedImageKit && !isAllowedSupabase) {
		return null;
	}

	if (isAllowedImageKit) {
		const transform = format === 'png' ? 'w-1200,f-png' : 'w-1200,q-85,f-jpg';
		parsed.searchParams.set('tr', transform);
	}

	return parsed.toString();
}

export const GET: RequestHandler = async ({ url, fetch }) => {
	const rawUrl = url.searchParams.get('url');
	const format = url.searchParams.get('format') === 'png' ? 'png' : 'jpg';

	if (!rawUrl) {
		throw error(400, 'Parámetro url requerido');
	}

	const safeUrl = buildSafeImageFetchUrl(rawUrl, format);
	if (!safeUrl) {
		throw error(403, 'Origen de imagen no permitido');
	}

	const upstream = await fetch(safeUrl);
	if (!upstream.ok) {
		throw error(upstream.status, 'No se pudo obtener la imagen');
	}

	const contentType =
		upstream.headers.get('content-type') || (format === 'png' ? 'image/png' : 'image/jpeg');
	const buffer = await upstream.arrayBuffer();

	return new Response(buffer, {
		status: 200,
		headers: {
			'Content-Type': contentType,
			'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800'
		}
	});
};
