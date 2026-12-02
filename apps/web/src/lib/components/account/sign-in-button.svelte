<!-- What a guest sees where a signed-in person has the account menu (PLAN D54): never an empty avatar. It returns them to where they were once signed in. -->
<script lang="ts">
	import { page } from '$app/state';
	import { signInHref } from '../../account/sign-in';
	import { Button } from '../ui/button/index.js';
</script>

<Button href={signInHref(page.url)} variant="outline">Sign in</Button>
