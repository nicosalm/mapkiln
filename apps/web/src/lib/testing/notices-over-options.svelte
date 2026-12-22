<!-- The top of the map as the editor's page lays it: the tool's options, and the room's notices. -->
<script lang="ts">
	import type { Editor } from '../editor/editor.svelte';
	import RoomNotices from '../editor/room-notices.svelte';
	import ToolOptions from '../editor/tool-options.svelte';

	let { editor }: { editor: Editor } = $props();
</script>

<div class="relative h-64 w-full">
	<ToolOptions {editor} />
	{#if editor.world.room}<RoomNotices room={editor.world.room} {editor} />{/if}
</div>
