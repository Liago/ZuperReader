/**
 * Handling for sites that block automated readers (e.g. Cloudflare's
 * "Just a moment..." challenge).
 *
 * We never try to solve or get around these checks. Instead:
 *  - we detect the challenge page so it is never saved as an article;
 *  - we fall back to the site's own RSS feed (title, summary, image), which
 *    is published for machine readers;
 *  - clients can send the HTML of the page the user already opened in their
 *    own browser (see `html` in parse.js), which yields the full article.
 */
const cheerio = require('cheerio');

const CHALLENGE_TITLES = [
	'just a moment...',
	'attention required! | cloudflare',
	'please wait...',
	'access denied',
];

/**
 * True when the response/HTML is an anti-bot challenge or block page
 * instead of the real article.
 */
function isBotChallenge({ statusCode, headers = {}, html = '' }) {
	if (String(headers['cf-mitigated'] || '').toLowerCase() === 'challenge') return true;

	const text = typeof html === 'string' ? html : html.toString('utf8');
	const $ = cheerio.load(text.slice(0, 200000));
	const title = $('title').first().text().trim().toLowerCase();
	const isChallengeTitle = CHALLENGE_TITLES.includes(title);
	const hasChallengeScript = /challenges\.cloudflare\.com|cf-browser-verification|_cf_chl_opt/i.test(text);

	if (hasChallengeScript && (isChallengeTitle || statusCode === 403 || statusCode === 503)) return true;
	return isChallengeTitle && (statusCode === 403 || statusCode === 503 || text.length < 30000);
}

function normalizeUrl(u) {
	try {
		const parsed = new URL(u);
		return (parsed.hostname.replace(/^www\./, '') + parsed.pathname.replace(/\/+$/, '')).toLowerCase();
	} catch (e) {
		return String(u).toLowerCase();
	}
}

/**
 * Looks for the article in the site's RSS/Atom feed. Returns a partial
 * parse result, or null when the feed is unavailable or the article isn't in it.
 */
async function feedFallback(url, gotScraping) {
	let origin;
	try {
		origin = new URL(url).origin;
	} catch (e) {
		return null;
	}

	const target = normalizeUrl(url);
	const candidates = [`${origin}/feed`, `${origin}/rss`, `${origin}/feed.xml`, `${origin}/rss.xml`];

	for (const feedUrl of candidates) {
		let body;
		try {
			const res = await gotScraping({ url: feedUrl, timeout: { request: 8000 } });
			if (res.statusCode !== 200 || !/<(rss|feed)[\s>]/i.test(res.body.slice(0, 2000))) continue;
			body = res.body;
		} catch (e) {
			continue;
		}

		const $ = cheerio.load(body, { xmlMode: true });
		let found = null;
		$('item, entry').each((i, el) => {
			const $el = $(el);
			const link = $el.find('link').first().text().trim() || $el.find('link').first().attr('href') || '';
			const guid = $el.find('guid').first().text().trim();
			if (normalizeUrl(link) === target || normalizeUrl(guid) === target) {
				found = $el;
				return false;
			}
			return undefined;
		});
		if (!found) continue;

		const pick = (...selectors) => {
			for (const s of selectors) {
				const v = found.find(s).first().text().trim();
				if (v) return v;
			}
			return '';
		};

		const fullContent = pick('content\\:encoded', 'content');
		const summaryHtml = pick('description', 'summary');
		const summaryText = cheerio.load(summaryHtml).root().text().replace(/\s+/g, ' ').trim();
		const image =
			found.find('enclosure[type^="image"]').attr('url') ||
			found.find('media\\:content').attr('url') ||
			found.find('media\\:thumbnail').attr('url') ||
			cheerio.load(summaryHtml || fullContent)('img').first().attr('src') ||
			null;
		const dateRaw = pick('pubDate', 'published', 'updated', 'dc\\:date');
		const date = dateRaw ? new Date(dateRaw) : null;

		const safeUrl = url.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
		const notice =
			'<p><em>The full text isn\'t available: this site blocks automated readers. ' +
			`<a href="${safeUrl}">Read the original article</a>, or share it to SuperReader ` +
			'from Safari to save the full text.</em></p>';
		const content = fullContent
			? fullContent
			: `${summaryText ? `<p>${cheerio.load('<p></p>')('p').text(summaryText).html()}</p>` : ''}${notice}`;
		const words = cheerio.load(content).root().text().split(/\s+/).filter(Boolean).length;

		return {
			title: pick('title') || null,
			author: pick('dc\\:creator', 'author name', 'author') || null,
			date_published: date && !isNaN(date) ? date.toISOString() : null,
			dek: null,
			lead_image_url: image,
			content,
			next_page_url: null,
			url,
			domain: new URL(url).hostname,
			excerpt: summaryText || null,
			word_count: words,
			direction: 'ltr',
			total_pages: 1,
			rendered_pages: 1,
			// The full article text is missing unless the feed carried it
			partial: !fullContent,
			blocked: true,
			source: 'feed',
		};
	}
	return null;
}

const BLOCKED_MESSAGE =
	'This site blocks automated readers, so the article can\'t be loaded from its link. ' +
	'Open it in Safari and share it to SuperReader to save the full text.';

module.exports = { isBotChallenge, feedFallback, BLOCKED_MESSAGE };
