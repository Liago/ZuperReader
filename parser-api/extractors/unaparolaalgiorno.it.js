/**
 * Custom extractor for unaparolaalgiorno.it
 *
 * Markup (Nuxt site, Nov 2026): everything lives in `article.word`:
 *   - header block: h1 (word), syllables <p>, "significato" and "etimologia"
 *     (h2 + p each), plus a social bar (buttons, #commenti link, share menu)
 *   - body block: `.word-esempi` (usage examples), `.word-commento` (the text),
 *     a "Parola pubblicata il <strong>date</strong> · di <strong>author</strong>"
 *     line, then <hr>, share bar and `section#commenti`.
 * There is no `.content` wrapper anymore, so we take the whole article and
 * strip the interactive bits.
 */

// Removes the <hr> before the bottom share bar and everything after it
// (share bar, empty spans) inside the same container.
function removeFromHere($node) {
	$node.nextAll().remove();
	$node.remove();
}

module.exports = {
	domain: 'unaparolaalgiorno.it',
	title: {
		selectors: [
			'article.word h1',
			'h1',
			['meta[property="og:title"]', 'value'],
		],
	},
	author: {
		selectors: [
			'article.word strong.whitespace-nowrap',
			['meta[name="author"]', 'value'],
		],
	},
	date_published: {
		selectors: [
			['meta[property="article:published_time"]', 'value'],
		],
	},
	lead_image_url: {
		selectors: [
			['meta[property="og:image"]', 'value'],
		],
	},
	content: {
		selectors: [
			'article.word',
		],
		transforms: {
			hr: removeFromHere,
			// "significato" / "etimologia" section labels: keep them as bold
			// paragraphs (h2 headers would be dropped by Mercury's cleaner)
			'article.word h2': ($node, $) => {
				const label = $node.text().trim();
				const pretty = label.charAt(0).toUpperCase() + label.slice(1);
				$node.replaceWith($('<p></p>').append($('<strong></strong>').text(pretty)));
			},
			// Usage examples: render each one as a quote
			'.word-esempi ul': 'div',
			'.word-esempi li': 'blockquote',
			// "Parola pubblicata il … · di …" line (date/author are separate fields)
			strong: ($node) => {
				const $parent = $node.parent();
				if (/^\s*Parola pubblicata il/.test($parent.text())) $parent.remove();
			},
		},
		clean: [
			'h1',
			'button',
			'a[href$="#commenti"]',
			'#commenti',
			'section#commenti',
			'script',
			'style',
			'svg',
			'.iconify',
		],
		// Don't clean too aggressively - keep all text content
		defaultCleaner: false,
	},
	excerpt: {
		selectors: [
			['meta[name="description"]', 'value'],
			['meta[property="og:description"]', 'value'],
		],
	},
};
