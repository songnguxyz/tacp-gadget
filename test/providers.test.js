/* eslint-disable camelcase -- REST API field names */
import { describe, it, expect, vi } from 'vitest';
import { mockFetch, siteinfo } from './setup.js';
import { searchTitles } from '../src/core/providers/search.js';
import { getRelated } from '../src/core/providers/related.js';
import { getGroups, normalizeGroups, exactFirst, userCanEdit } from '../src/core/results.js';
import { createRegistry, defineMode } from '../src/core/services/registry.js';
import { builtinCommands } from '../src/core/providers/commands.js';
import { addRecent, getRecent, clearRecent } from '../src/core/services/recent.js';
import icons from '../src/core/icons.js';
import { thumbWidth } from '../src/core/items.js';
import { sharpThumb } from '../src/core/services/thumbs.js';
import { newController } from '../src/core/services/api.js';

const context = Object.freeze( {
	title: 'Main_Page', namespace: 0, articleId: 1, isArticle: true, canEdit: true
} );

function registry() {
	const r = createRegistry( [] );
	r.register( defineMode( { id: 'tacp-user', trigger: '/user', label: 'tacp-mode-user', description: 'tacp-mode-user-desc', getResults: () => [] } ), true );
	builtinCommands.forEach( ( c ) => r.register( c, true ) );
	return r;
}

const restPages = {
	pages: [
		{ title: 'Apple', description: 'A fruit', thumbnail: { url: '//img/apple.jpg' }, matched_title: null },
		{ title: 'User:Apple', description: null, thumbnail: null, matched_title: 'Apples' }
	]
};

describe( 'search provider', () => {
	it( 'maps REST results to page items', async () => {
		mockFetch( { '/rest.php/v1/search/title': restPages } );
		const items = await searchTitles( 'app', new AbortController().signal );
		expect( items[ 0 ] ).toMatchObject( { label: 'Apple', description: 'A fruit', thumbnail: { url: '//img/apple.jpg' }, badge: '' } );
		expect( items[ 1 ] ).toMatchObject( { label: 'Apple', badge: 'User', redirectFrom: 'Apples', title: 'User:Apple' } );
		expect( items[ 0 ].actions.map( ( a ) => a.id ) ).toEqual( [ 'edit', 'history' ] );
	} );

	it( 'falls back to opensearch when rest.php fails', async () => {
		const fetch = mockFetch( {
			'/rest.php/': new Error( '404' ),
			'action=opensearch': [ 'app', [ 'Apple' ], [ 'A fruit' ], [] ]
		} );
		const items = await searchTitles( 'app', new AbortController().signal );
		expect( items.map( ( i ) => i.label ) ).toEqual( [ 'Apple' ] );
		const opensearchUrl = fetch.mock.calls.find( ( c ) => c[ 0 ].includes( 'action=opensearch' ) )[ 0 ];
		expect( opensearchUrl ).toContain( 'maxage=120' );
		expect( opensearchUrl ).toContain( 'smaxage=120' );
	} );
} );

describe( 'related provider', () => {
	it( 'uses CirrusSearch morelike: on content pages', async () => {
		const fetch = mockFetch( {
			'meta=siteinfo': siteinfo,
			'morelike:Main_Page': { query: { pages: [ { title: 'B', index: 2 }, { title: 'A', index: 1, description: 'first' } ] } }
		} );
		const items = await getRelated( context, new AbortController().signal );
		expect( items.map( ( i ) => i.label ) ).toEqual( [ 'A', 'B' ] );
		expect( fetch ).toHaveBeenCalledTimes( 2 );
		expect( fetch.mock.calls[ 0 ][ 0 ] ).toContain( 'maxage=21600' );
		expect( fetch.mock.calls[ 0 ][ 0 ] ).toContain( 'smaxage=21600' );
		expect( fetch.mock.calls[ 1 ][ 0 ] ).toContain( 'maxage=900' );
		expect( fetch.mock.calls[ 1 ][ 0 ] ).toContain( 'smaxage=900' );
	} );

	it( 'shows nothing outside content pages', async () => {
		expect( await getRelated( Object.assign( {}, context, { isArticle: false } ) ) ).toEqual( [] );
		mockFetch( { 'meta=siteinfo': siteinfo } );
		expect( await getRelated( Object.assign( {}, context, { namespace: 2 } ) ) ).toEqual( [] );
	} );
} );

describe( 'recent items', () => {
	it( 'keeps newest first without duplicates, up to 20', () => {
		for ( let i = 0; i < 25; i++ ) {
			addRecent( 'Page ' + i );
		}
		addRecent( 'Page 3' );
		const list = getRecent();
		expect( list ).toHaveLength( 20 );
		expect( list[ 0 ].title ).toBe( 'Page 3' );
		expect( list.filter( ( e ) => e.title === 'Page 3' ) ).toHaveLength( 1 );
		clearRecent();
		expect( getRecent() ).toEqual( [] );
	} );

	it( 'is empty when storage throws', () => {
		mw.storage.getObject = () => {
			throw new Error( 'denied' );
		};
		expect( getRecent() ).toEqual( [] );
	} );
} );

describe( 'getGroups', () => {
	const signal = () => new AbortController().signal;

	it( 'shows recent, related and suggested commands for an empty query', async () => {
		mockFetch( { 'meta=siteinfo': siteinfo, morelike: { query: { pages: [ { title: 'Rel', index: 1 } ] } } } );
		addRecent( 'Seen' );
		const groups = await getGroups( { query: '', mode: null, context, registry: registry() }, signal() );
		expect( groups.map( ( g ) => g.label ) ).toEqual( [ 'Recent', 'Related', 'Commands' ] );
		expect( groups[ 2 ].items.map( ( i ) => i.label ) ).toEqual( [ 'Edit this page', 'View history', 'Random page', 'Discussion' ] );
	} );

	it( 'shows results, matching commands and query actions while typing', async () => {
		// REST was marked broken by the fallback test above, so opensearch answers
		mockFetch( { 'action=opensearch': [ 'random', [ 'Random walk' ], [ '' ], [] ] } );
		const groups = await getGroups( { query: 'random', mode: null, context, registry: registry() }, signal() );
		expect( groups.map( ( g ) => g.label ) ).toEqual( [ 'Results', 'Commands', 'More' ] );
		expect( groups[ 1 ].items.map( ( i ) => i.label ) ).toEqual( [ 'Random page' ] );
		expect( groups[ 2 ].items.map( ( i ) => i.label ) ).toEqual( [
			'Go to "Random"', 'Search full text for "random"', 'Create or edit "Random"'
		] );
	} );

	it( 'lists modes for a query starting with /', async () => {
		const groups = await getGroups( { query: '/us', mode: null, context, registry: registry() }, signal() );
		expect( groups[ 0 ].items[ 0 ] ).toMatchObject( { label: 'Users', badge: '/user' } );
		expect( groups[ 0 ].items[ 0 ].mode.id ).toBe( 'tacp-user' );
	} );

	it( 'asks the active mode and keeps only safe output', async () => {
		const mode = { id: 'x-mode', getResults: ( q ) => [ {
			label: 'G',
			items: [
				// eslint-disable-next-line no-script-url -- must be dropped
				{ label: '<b>' + q + '</b>', url: 'javascript:alert(1)', icon: '<path d="M0"/>', actions: [ { label: 'bad', url: 'data:text/html,x' } ] },
				{ label: 'named', icon: 'reload', actions: [ { label: 'ok', url: '/wiki/X', icon: icons.edit } ] },
				null
			]
		} ] };
		const groups = await getGroups( { query: 'q', mode, context, registry: registry() }, signal() );
		expect( groups[ 0 ].items ).toHaveLength( 2 );
		expect( groups[ 0 ].items[ 0 ] ).toMatchObject( { label: '<b>q</b>', url: null, icon: undefined, actions: [] } );
		expect( groups[ 0 ].items[ 1 ].icon ).toBe( icons.reload );
		expect( groups[ 0 ].items[ 1 ].actions[ 0 ] ).toMatchObject( { icon: icons.edit, url: 'http://localhost:3000/wiki/X' } );
	} );

	it( 'drops empty groups and garbage', () => {
		expect( normalizeGroups( 'nope', 'x' ) ).toEqual( [] );
		expect( normalizeGroups( [ { label: 'Empty', items: [] } ], 'x' ) ).toEqual( [] );
		expect( normalizeGroups( [ { items: [ { label: '' }, { url: '/wiki/A' }, { label: 'Ok' } ] } ], 'x' )[ 0 ].items )
			.toEqual( [ expect.objectContaining( { label: 'Ok' } ) ] );
	} );
} );

describe( 'search box behaviour', () => {
	const signal = () => new AbortController().signal;

	it( 'puts the exact title, or the redirect to it, first', () => {
		const items = [ { title: 'Apple pie' }, { title: 'Apple' }, { title: 'Malus', redirectFrom: 'Crab apple' } ];
		expect( exactFirst( items, 'apple' ).map( ( i ) => i.title ) ).toEqual( [ 'Apple', 'Apple pie', 'Malus' ] );
		expect( exactFirst( items, 'crab apple' )[ 0 ].title ).toBe( 'Malus' );
		expect( exactFirst( items, 'pear' ) ).toBe( items );
	} );

	it( 'adds CirrusSearch full text and its suggestion while typing', async () => {
		const fetch = mockFetch( {
			'meta=siteinfo': siteinfo,
			'action=opensearch': [ 'aple', [ 'Apple' ], [ '' ], [] ],
			'list=search': { query: {
				searchinfo: { suggestion: 'apple' },
				search: [
					{ title: 'Apple', snippet: 'dup' },
					{ title: 'Orchard', snippet: 'an <span class="searchmatch">aple</span> &amp; pear <img src=x onerror=alert(1)>' }
				]
			} }
		} );
		const groups = await getGroups( { query: 'aple', mode: null, context, registry: registry() }, signal() );
		expect( groups.map( ( g ) => g.label ) ).toEqual( [ 'Results', 'In page text', 'More' ] );
		expect( groups[ 1 ].items ).toHaveLength( 1 );
		expect( groups[ 1 ].items[ 0 ] ).toMatchObject( { label: 'Orchard', description: 'an aple & pear ' } );
		expect( groups[ 2 ].items[ 0 ] ).toMatchObject( { label: 'Did you mean "apple"?', query: 'apple', url: null } );
		const searchUrl = fetch.mock.calls.find( ( c ) => c[ 0 ].includes( 'list=search' ) )[ 0 ];
		expect( searchUrl ).toContain( 'maxage=120' );
		expect( searchUrl ).toContain( 'smaxage=120' );
	} );

	it( 'skips full text for short input', async () => {
		const fetch = mockFetch( { 'action=opensearch': [ 'ap', [ 'Apple' ], [ '' ], [] ] } );
		await getGroups( { query: 'ap', mode: null, context, registry: registry() }, signal() );
		expect( fetch.mock.calls.some( ( c ) => c[ 0 ].includes( 'list=search' ) ) ).toBe( false );
	} );
} );

describe( 'thumbnails', () => {
	it( 'fetches sharp thumbnails in one batched, cached request', async () => {
		window.devicePixelRatio = 2;
		const fetch = mockFetch( { 'prop=pageimages': ( url ) => {
			expect( url ).toContain( 'pithumbsize=80' );
			expect( url ).toContain( 'maxage=900' );
			expect( url ).toContain( 'smaxage=900' );
			return { query: {
				normalized: [ { from: 'apple', to: 'Apple' } ],
				pages: [ { title: 'Apple', thumbnail: { source: '//img/80px-apple.jpg' } }, { title: 'Pear' } ]
			} };
		} } );
		const urls = await Promise.all( [ sharpThumb( 'apple' ), sharpThumb( 'Pear' ), sharpThumb( 'apple' ) ] );
		expect( urls ).toEqual( [ '//img/80px-apple.jpg', null, '//img/80px-apple.jpg' ] );
		expect( await sharpThumb( 'Pear' ) ).toBe( null );
		expect( fetch ).toHaveBeenCalledTimes( 1 );
		expect( decodeURIComponent( fetch.mock.calls[ 0 ][ 0 ] ) ).toContain( 'titles=apple|Pear' );
		window.devicePixelRatio = 1;
	} );

	it( 'sizes thumbnails by device pixel ratio, between 1x and 3x', () => {
		const dpr = window.devicePixelRatio;
		[ [ 1, 40 ], [ 1.5, 60 ], [ 2, 80 ], [ 4, 120 ], [ 0.5, 40 ] ].forEach( ( [ r, w ] ) => {
			window.devicePixelRatio = r;
			expect( thumbWidth() ).toBe( w );
		} );
		window.devicePixelRatio = dpr;
	} );
} );

describe( 'userCanEdit', () => {
	it( 'fast-paths when wgIsProbablyEditable is true without calling getRights', async () => {
		const getRights = vi.fn( () => Promise.resolve( [ 'read', 'edit' ] ) );
		mw.user.getRights = getRights;
		mw.config.set( 'wgIsProbablyEditable', true );
		expect( await userCanEdit() ).toBe( true );
		expect( getRights ).not.toHaveBeenCalled();
	} );

	it( 'caches resolved rights in sessionStorage and isolates anonymous vs logged-in users', async () => {
		const getRights = vi.fn()
			.mockResolvedValueOnce( [ 'read' ] )
			.mockResolvedValueOnce( [ 'read', 'edit' ] );
		mw.user.getRights = getRights;
		mw.config.set( 'wgIsProbablyEditable', false );
		mw.config.set( 'wgUserName', null );

		expect( await userCanEdit() ).toBe( false );
		expect( getRights ).toHaveBeenCalledTimes( 1 );
		expect( mw.storage.session.get( 'tacp-can-edit-v1-testwiki-anon' ) ).toBe( '0' );

		// Switching identity must not reuse the anonymous cached value
		mw.config.set( 'wgUserName', 'Alice' );
		expect( await userCanEdit() ).toBe( true );
		expect( getRights ).toHaveBeenCalledTimes( 2 );
		expect( mw.storage.session.get( 'tacp-can-edit-v1-testwiki-u:Alice' ) ).toBe( '1' );

		// A different wiki with a pre-seeded sessionStorage entry hits sessionStorage without calling getRights
		mw.config.set( 'wgWikiID', 'otherwiki' );
		mw.storage.session.set( 'tacp-can-edit-v1-otherwiki-u:Alice', '1' );
		const freshGetRights = vi.fn( () => Promise.resolve( [] ) );
		mw.user.getRights = freshGetRights;
		expect( await userCanEdit() ).toBe( true );
		expect( freshGetRights ).not.toHaveBeenCalled();
	} );

	it( 'returns false without caching a negative entry when getRights rejects', async () => {
		const getRights = vi.fn()
			.mockRejectedValueOnce( new Error( 'network' ) )
			.mockResolvedValueOnce( [ 'read', 'edit' ] );
		mw.user.getRights = getRights;
		mw.config.set( 'wgIsProbablyEditable', false );
		mw.config.set( 'wgUserName', 'Bob' );

		expect( await userCanEdit() ).toBe( false );
		expect( mw.storage.session.get( 'tacp-can-edit-v1-testwiki-u:Bob' ) ).toBe( null );
		expect( await userCanEdit() ).toBe( true );
		expect( getRights ).toHaveBeenCalledTimes( 2 );
	} );

	it( 'falls back cleanly when sessionStorage throws', async () => {
		const getRights = vi.fn( () => Promise.resolve( [ 'read', 'edit' ] ) );
		mw.user.getRights = getRights;
		mw.config.set( 'wgIsProbablyEditable', false );
		mw.config.set( 'wgUserName', 'Carol' );
		mw.storage.session.get = () => {
			throw new Error( 'denied' );
		};
		mw.storage.session.set = () => {
			throw new Error( 'denied' );
		};
		expect( await userCanEdit() ).toBe( true );
		expect( getRights ).toHaveBeenCalledTimes( 1 );
	} );
} );

describe( 'newController', () => {
	it( 'stands in for AbortController where the browser has none', () => {
		const real = global.AbortController;
		global.AbortController = undefined;
		const ctrl = newController();
		expect( ctrl.signal.aborted ).toBe( false );
		ctrl.signal.addEventListener( 'abort', () => {} );
		ctrl.abort();
		expect( ctrl.signal.aborted ).toBe( true );
		global.AbortController = real;
		expect( newController() ).toBeInstanceOf( real );
	} );
} );
