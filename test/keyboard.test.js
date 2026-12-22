import { describe, it, expect, vi, afterEach } from 'vitest';
import { primeKeyboard, releaseKeyboard } from '../src/loader/keyboard.js';

afterEach( () => {
	releaseKeyboard();
	document.body.innerHTML = '';
} );

describe( 'keyboard priming', () => {
	it( 'creates and focuses a visually-hidden seed input without aria-hidden', () => {
		primeKeyboard();
		const seed = document.querySelector( '.tacp-keyboard-seed' );
		expect( seed ).not.toBe( null );
		expect( seed.tagName ).toBe( 'INPUT' );
		expect( seed.type ).toBe( 'text' );
		expect( seed.tabIndex ).toBe( -1 );
		expect( seed.getAttribute( 'autocomplete' ) ).toBe( 'off' );
		expect( seed.getAttribute( 'aria-label' ) ).toBe( 'Search' );
		expect( seed.getAttribute( 'aria-hidden' ) ).toBe( null );
		expect( document.activeElement ).toBe( seed );
	} );

	it( 'reuses the existing seed input on repeated calls', () => {
		primeKeyboard();
		const first = document.querySelector( '.tacp-keyboard-seed' );
		first.blur();
		primeKeyboard();
		const all = document.querySelectorAll( '.tacp-keyboard-seed' );
		expect( all.length ).toBe( 1 );
		expect( all[ 0 ] ).toBe( first );
		expect( document.activeElement ).toBe( first );
	} );

	it( 'blurs and removes the seed input on releaseKeyboard()', () => {
		primeKeyboard();
		const seed = document.querySelector( '.tacp-keyboard-seed' );
		const blurSpy = vi.spyOn( seed, 'blur' );
		releaseKeyboard();
		expect( blurSpy ).toHaveBeenCalledTimes( 1 );
		expect( document.querySelector( '.tacp-keyboard-seed' ) ).toBe( null );
		// Calling again is a clean no-op
		expect( () => releaseKeyboard() ).not.toThrow();
	} );
} );
