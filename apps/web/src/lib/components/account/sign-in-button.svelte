<!--
	What a guest sees where a signed-in person has the account menu (PLAN D54): never an empty
	avatar. Once signed in they are back where they were, or at their worlds where that was a page
	of the site that shows the same to everyone.
-->
<script lang="ts">
	import { page } from '$app/state';
	import { barSignInHref, SIGN_IN_PATH } from '../../account/sign-in';
	import { Button } from '../ui/button/index.js';
</script>

{#if page.url.pathname !== SIGN_IN_PATH}
	<Button href={barSignInHref(page.url)} variant="outline">Sign in</Button>
{/if}
