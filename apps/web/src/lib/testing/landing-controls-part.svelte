<!-- The landing page's controls, for a test to draw inside what the root layout puts around every page. -->
<script lang="ts">
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import LandingControls from '../components/landing/landing-controls.svelte';
	import { OPENING_LATITUDE } from '../components/landing/landing-editor';
	import type { Editor } from '../editor/editor.svelte';

	let { editor }: { editor: Editor } = $props();
</script>

<Tooltip.Provider>
	<LandingControls {editor} latitude={OPENING_LATITUDE} onlatitude={() => {}} />
</Tooltip.Provider>
