const Mercury = require('@postlight/mercury-parser');
const he = require('he');
const { registerExtractors } = require('../../extractors');
const { isBotChallenge, feedFallback, BLOCKED_MESSAGE } = require('../../lib/blocked');

// Register all custom extractors with Mercury Parser
registerExtractors(Mercury);

const CORS_HEADERS = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Headers': 'Content-Type',
	'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Netlify caps request bodies at ~6 MB; leave room for the JSON envelope
const MAX_PROVIDED_HTML = 5 * 1024 * 1024;

/**
 * Fetch the page like a regular desktop browser request.
 */
function fetchPage(gotScraping, url) {
	return gotScraping({
		url,
		responseType: 'buffer',
		headerGeneratorOptions: {
			browsers: [
				{ name: 'chrome', minVersion: 110 },
				{ name: 'firefox', minVersion: 110 },
			],
			devices: ['desktop'],
			locales: ['en-US', 'it-IT'],
			operatingSystems: ['windows', 'linux', 'macos'],
		},
	});
}

/**
 * Repair mojibake - fix text where UTF-8 bytes were incorrectly decoded as ISO-8859-1
 */
function repairMojibake(text) {
	if (!text) return text;

	try {
		// Convert the string to bytes as if it were ISO-8859-1
		const bytes = Buffer.from(text, 'latin1');
		// Then decode those bytes as UTF-8
		return bytes.toString('utf-8');
	} catch (e) {
		// If repair fails, return original
		return text;
	}
}

exports.handler = async (event) => {
	// Handle CORS preflight
	if (event.httpMethod === 'OPTIONS') {
		return {
			statusCode: 200,
			headers: CORS_HEADERS,
			body: '',
		};
	}

	if (event.httpMethod !== 'POST') {
		return {
			statusCode: 405,
			headers: CORS_HEADERS,
			body: JSON.stringify({ error: 'Method not allowed' }),
		};
	}

	let url = '';

	try {
		const body = JSON.parse(event.body || '{}');
		url = body.url;

		if (!url) {
			return {
				statusCode: 400,
				headers: CORS_HEADERS,
				body: JSON.stringify({ error: 'URL is required' }),
			};
		}

		// Load got-scraping dynamically (ESM module)
		const { gotScraping } = await import('got-scraping');

		// Optional: HTML of the page as the user's own browser rendered it (e.g.
		// shared from Safari). Used as-is instead of fetching the URL, so sites
		// that block automated readers can still be saved in full.
		const providedHtml = typeof body.html === 'string' && body.html.length > 0 ? body.html : null;
		if (providedHtml && providedHtml.length > MAX_PROVIDED_HTML) {
			return {
				statusCode: 413,
				headers: CORS_HEADERS,
				body: JSON.stringify({ error: 'Page HTML is too large' }),
			};
		}

		let response;
		if (providedHtml) {
			console.log(`Using HTML provided by the client for: ${url} (${providedHtml.length} chars)`);
			response = {
				statusCode: 200,
				headers: { 'content-type': 'text/html; charset=utf-8' },
				body: Buffer.from(providedHtml, 'utf8'),
			};
		} else {
			console.log(`Fetching URL with got-scraping: ${url}`);
			response = await fetchPage(gotScraping, url);
		}

		// Anti-bot challenge instead of the article: never save it as content.
		// We don't try to get around it: fall back to the site's RSS feed, or
		// tell the client to send the page from the user's own browser.
		if (isBotChallenge({ statusCode: response.statusCode, headers: response.headers, html: response.body })) {
			console.log(`Blocked by an anti-bot challenge (status ${response.statusCode})`);
			const fallback = providedHtml ? null : await feedFallback(url, gotScraping);
			if (fallback) {
				console.log('Returning partial result from the site feed');
				return {
					statusCode: 200,
					headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
					body: JSON.stringify(fallback),
				};
			}
			return {
				statusCode: 422,
				headers: CORS_HEADERS,
				body: JSON.stringify({ error: BLOCKED_MESSAGE, code: 'SITE_BLOCKED' }),
			};
		}

		const content = response.body;


		// Log encoding information for debugging
		console.log(`Content Type: ${response.headers['content-type']}`);
		console.log('Content retrieved, length:', content.length);

		// Pre-process HTML to unwrap templates (e.g. for lazy-loaded embeds on Sky Sport)
		let htmlContent = content;
		try {
			const cheerio = require('cheerio');
			const $ = cheerio.load(content);
			$('template').each(function () {
				const innerHtml = $(this).html();
				// Check if innerHTML looks like content (not just scripts)
				if (innerHtml && (innerHtml.includes('<blockquote') || innerHtml.includes('<div') || innerHtml.includes('<img'))) {
					$(this).replaceWith(innerHtml);
				}
			});
			htmlContent = $.html();
			console.log('Unwrapped templates in HTML');
		} catch (err) {
			console.error('Failed to unwrap templates:', err);
			// Continue with original content if cheerio fails
		}

		console.log('Parsing with Mercury...');
		const result = await Mercury.parse(url, {
			html: htmlContent,
			contentType: response.headers['content-type']
		});
		if (result && providedHtml) result.source = 'client_html';

		// Post-processing for Sky Sport: Append Instagram embed if missing
		if (url.includes('sports.sky.it') && result.content) {
			const cheerio = require('cheerio');
			const $ = cheerio.load(htmlContent); // Load the Pre-processed HTML with iframes
			const iframes = $('iframe.instagram-media');

			iframes.each((i, el) => {
				const iframeHtml = $.html(el);
				// Check if this iframe is already in the content
				// Simple check on src or id might be enough
				const src = $(el).attr('src');
				if (src && !result.content.includes(src)) {
					console.log('Appending missing Instagram iframe to content');
					result.content += `<div class="instagram-embed">${iframeHtml}</div>`;
				}
			});
		}



		// Fallback: fill date/author from JSON-LD when Mercury found none
		// (e.g. unaparolaalgiorno.it only exposes datePublished there)
		if (result && (!result.date_published || !result.author)) {
			try {
				const cheerio = require('cheerio');
				const $ = cheerio.load(htmlContent);
				const nodes = [];
				$('script[type="application/ld+json"]').each((i, el) => {
					try {
						const data = JSON.parse($(el).html());
						const queue = Array.isArray(data) ? data : [data];
						while (queue.length) {
							const node = queue.shift();
							if (!node || typeof node !== 'object') continue;
							nodes.push(node);
							if (Array.isArray(node['@graph'])) queue.push(...node['@graph']);
						}
					} catch (e) { /* ignore malformed JSON-LD */ }
				});
				const withDate = nodes.find(n => n.datePublished);
				if (!result.date_published && withDate) {
					const date = new Date(withDate.datePublished);
					if (!isNaN(date)) result.date_published = date.toISOString();
				}
				const withAuthor = nodes.find(n => n.author);
				if (!result.author && withAuthor) {
					const authors = [].concat(withAuthor.author)
						.map(a => (typeof a === 'string' ? a : a && a.name))
						.filter(Boolean);
					if (authors.length) result.author = authors.join(', ');
				}
			} catch (err) {
				console.error('JSON-LD fallback failed:', err);
			}
		}

		// Decode HTML entities in all text fields after Mercury parsing
		if (result) {
			if (result.title) result.title = he.decode(result.title);
			if (result.content) {
				// Clean up content: Remove class and style attributes from ALL elements
				// to prevent source styling (lazy loading, absolute positioning, etc.) from breaking the reader layout
				try {
					console.log('Starting content cleanup...');
					const cheerio = require('cheerio');
					const $ = cheerio.load(result.content, { decodeEntities: false });

					// Aggressively strip class and style from common elements
					// Using explicit list to be safe with older cheerio versions
					const tagsToClean = [
						'div', 'span', 'p', 'a',
						'img', 'picture', 'figure', 'figcaption',
						'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
						'ul', 'ol', 'li', 'dl', 'dt', 'dd',
						'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th',
						'section', 'article', 'aside', 'header', 'footer', 'nav',
						'blockquote', 'pre', 'code', 'form', 'input', 'button',
						'video', 'source', 'iframe'
					].join(', ');

					$(tagsToClean).removeAttr('class').removeAttr('style');

					// Also clean up source elements inside picture specifically
					$('source').removeAttr('srcset');

					// Double check wildcard for anything else, inside try-catch to not break if it fails
					try {
						$('*').removeAttr('class').removeAttr('style');
					} catch (e) {
						console.log('Wildcard cleanup failed, relying on explicit tags', e);
					}

					result.content = $.html();
					console.log('Cheerio cleanup done');
				} catch (err) {
					console.error('Failed to clean up content with cheerio:', err);
				}

				// NUCLEAR FALLBACK: Regex-based removal of class and style attributes
				// This catches anything Cheerio 0.22 might have missed (especially on self-closing tags)
				const beforeRegex = result.content.includes('class=');
				result.content = result.content
					.replace(/\s+class="[^"]*"/gi, '')
					.replace(/\s+class='[^']*'/gi, '')
					.replace(/\s+style="[^"]*"/gi, '')
					.replace(/\s+style='[^']*'/gi, '');
				const afterRegex = result.content.includes('class=');
				console.log(`Regex cleanup: class= before=${beforeRegex}, after=${afterRegex}`);

				result.content = he.decode(result.content);
			}
			if (result.excerpt) result.excerpt = he.decode(result.excerpt);
			if (result.author) result.author = he.decode(result.author);
		}



		return {
			statusCode: 200,
			headers: {
				...CORS_HEADERS,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify(result),
		};

	} catch (error) {
		console.error('Fetch/Parse error:', error);
		return {
			statusCode: 500,
			headers: CORS_HEADERS,
			body: JSON.stringify({
				error: 'Failed to process URL',
				details: error.message,
				stack: error.stack
			}),
		};
	}
};
