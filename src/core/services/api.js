function getJson( url, signal ) {
	return fetch( url, { signal, credentials: 'same-origin' } ).then( ( res ) => {
		if ( !res.ok ) {
			throw new Error( 'HTTP ' + res.status + ' for ' + url );
		}
		return res.json();
	} );
}

export const CACHE_SITEINFO = 21600;
export const CACHE_META = 900;
export const CACHE_SEARCH = 120;

/**
 * GET from this wiki's api.php. Uses fetch rather than mw.Api so every
 * request honours an AbortSignal on all supported MediaWiki versions.
 *
 * @param {Object} params
 * @param {AbortSignal} [signal]
 * @param {number} [maxage] Shared and browser cache lifetime in seconds
 * @return {Promise<Object>}
 */
export function apiGet( params, signal, maxage ) {
	const cache = maxage > 0 ? { maxage, smaxage: maxage } : null;
	const query = new URLSearchParams(
		Object.assign( { format: 'json', formatversion: '2' }, cache, params )
	);
	return getJson( mw.util.wikiScript( 'api' ) + '?' + query, signal ).then( ( data ) => {
		if ( data.error ) {
			throw new Error( data.error.info || data.error.code );
		}
		return data;
	} );
}

/**
 * GET from this wiki's rest.php.
 *
 * @param {string} path e.g. '/v1/search/title?q=foo'
 * @param {AbortSignal} [signal]
 * @return {Promise<Object>}
 */
export function restGet( path, signal ) {
	return getJson( mw.config.get( 'wgScriptPath' ) + '/rest.php' + path, signal );
}

/**
 * An AbortController, or on browsers without one (Chrome 63-65, Safari
 * 11.1-12.0) a stand-in whose signal only sets `aborted`: requests then run
 * to the end, and their results are dropped.
 *
 * @return {AbortController|{signal: Object, abort: Function}}
 */
export function newController() {
	if ( typeof AbortController === 'function' ) {
		return new AbortController();
	}
	const noop = () => {};
	const signal = { aborted: false, addEventListener: noop, removeEventListener: noop };
	return {
		signal,
		abort() {
			signal.aborted = true;
		}
	};
}

export function isAbort( err ) {
	return !!err && err.name === 'AbortError';
}
