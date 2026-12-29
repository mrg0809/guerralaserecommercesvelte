const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extrae el ID de 11 caracteres de cualquier URL de YouTube (watch, youtu.be, shorts, embed) o ID directo.
 */
export function extractYouTubeId(input: string | null | undefined): string | null {
	if (!input) return null;
	const trimmed = input.trim();
	if (!trimmed) return null;

	if (YOUTUBE_ID_REGEX.test(trimmed)) {
		return trimmed;
	}

	try {
		const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
		const url = new URL(normalized);
		const host = url.hostname.replace(/^www\./, '').toLowerCase();

		if (host === 'youtu.be') {
			const candidate = url.pathname.split('/').filter(Boolean)[0];
			if (candidate && YOUTUBE_ID_REGEX.test(candidate)) return candidate;
		}

		if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
			const vParam = url.searchParams.get('v');
			if (vParam && YOUTUBE_ID_REGEX.test(vParam)) return vParam;

			const parts = url.pathname.split('/').filter(Boolean);
			if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0])) {
				if (YOUTUBE_ID_REGEX.test(parts[1])) return parts[1];
			}
		}
	} catch {
		// Fallback regex
	}

	const match = trimmed.match(/(?:v=|\/embed\/|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
	return match?.[1] ?? null;
}

export function getYouTubeEmbedUrl(videoId: string): string {
	return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`;
}

export function getYouTubeWatchUrl(videoId: string): string {
	return `https://youtu.be/${videoId}`;
}

export function getYouTubeThumbnailUrl(videoId: string): string {
	return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}
