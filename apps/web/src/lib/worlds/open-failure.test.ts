import { NewerSchemaError } from '@map/doc';
import { expect, it } from 'vitest';
import { NEWER_WORLD } from '../failures';
import { NOT_OPENED, openFailure } from './open-failure';
import { refusedError, WorldNotFoundError } from './worlds';

it('treats a world that is not found as missing', () => {
	expect(openFailure(new WorldNotFoundError('No world w in this browser'))).toEqual({
		status: 'missing',
	});
});

// Regression: a world saved by a newer version showed "World uses schema 7; this app understands up to 6".
it('uses standard wording for a world saved by a newer version', () => {
	const failure = openFailure(
		new NewerSchemaError('World uses schema 7; this app understands up to 6.'),
	);
	expect(failure).toEqual({ status: 'error', message: NEWER_WORLD });
});

it('tells the user to reload when the app is out of date', () => {
	expect(openFailure(refusedError('w', 'update-app'))).toEqual({
		status: 'error',
		message: 'Reload the page to update MapKiln.',
	});
});

it('hides the text of an unexpected error', () => {
	expect(openFailure(new TypeError('Failed to fetch'))).toEqual({
		status: 'error',
		message: NOT_OPENED,
	});
});
