// Temporary hidden input focused inside the first tap gesture on mobile so
// iOS Safari keeps the soft keyboard open until the core loads and focuses
// the real palette input.
let seed = null;

/**
 * Create (or reuse) a visually-hidden input and focus it synchronously inside
 * the user gesture. Call only before the palette core has loaded.
 */
export function primeKeyboard() {
	if ( !seed ) {
		seed = document.createElement( 'input' );
		seed.type = 'text';
		seed.className = 'tacp-keyboard-seed';
		seed.tabIndex = -1;
		seed.setAttribute( 'autocomplete', 'off' );
		seed.setAttribute( 'aria-label', 'Search' );
	}
	const host = document.body || document.documentElement;
	if ( host && !seed.parentNode ) {
		host.appendChild( seed );
	}
	seed.focus();
}

/**
 * Blur and remove the temporary keyboard-priming input.
 */
export function releaseKeyboard() {
	if ( !seed ) {
		return;
	}
	seed.blur();
	if ( seed.parentNode ) {
		seed.parentNode.removeChild( seed );
	}
	seed = null;
}
