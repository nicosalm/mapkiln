<!-- What stands in place of the map in a browser without WebGL 2, which nothing else can draw it with. -->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { FLOAT_CARD } from '../styles/surfaces.js';

	let { worldKept = false }: { /** Whether a world of the person's own is open, and is not lost. */ worldKept?: boolean } =
		$props();
</script>

<div class="{FLOAT_CARD} text-fg flex max-w-sm flex-col gap-1 p-4 text-center text-sm" role="alert">
	<p class="font-medium">This browser cannot draw the map.</p>
	<p class="text-fg-muted text-balance">
		{SITE.name} draws with WebGL 2, which is turned off or missing here.{worldKept ? ' Your world is kept.' : ''}
	</p>
</div>
