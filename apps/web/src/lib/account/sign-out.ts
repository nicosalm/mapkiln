// Signing out, from the account menu or the account page (PLAN D54): it leaves whatever page showed
// the account's own things for the site's home, and leaves it first, since a page that asks for
// an account would send the person to sign in again the moment the account went.
import { goto } from '$app/navigation';
import { accountSession } from './session.svelte';

export const HOME = '/';

export async function signOut(): Promise<void> {
	await goto(HOME);
	await accountSession.signOut();
}
