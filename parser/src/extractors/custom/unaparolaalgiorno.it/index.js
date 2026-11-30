// Kept in sync with parser-api/extractors/unaparolaalgiorno.it.js (the one used
// in production). Nuxt markup (Nov 2026): everything is inside `article.word`,
// with no `.content` wrapper.
export const UnaparolaalgiornoltExtractor = {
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
    selectors: [['meta[property="article:published_time"]', 'value']],
  },

  lead_image_url: {
    selectors: [['meta[property="og:image"]', 'value']],
  },

  content: {
    selectors: ['article.word'],

    transforms: {
      // Drop the bottom share bar: the <hr> and everything after it
      hr: $node => {
        $node.nextAll().remove();
        $node.remove();
      },
      // "significato" / "etimologia" labels as bold paragraphs
      'article.word h2': ($node, $) => {
        const label = $node.text().trim();
        const pretty = label.charAt(0).toUpperCase() + label.slice(1);
        $node.replaceWith(
          $('<p></p>').append($('<strong></strong>').text(pretty))
        );
      },
      '.word-esempi ul': 'div',
      '.word-esempi li': 'blockquote',
      // "Parola pubblicata il … · di …" line
      strong: $node => {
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

    defaultCleaner: false,
  },

  excerpt: {
    selectors: [
      ['meta[name="description"]', 'value'],
      ['meta[property="og:description"]', 'value'],
    ],
  },
};
