<!--
	A name in a box of a given width, for testing `clipped-text.svelte`: set as a card sets its owner,
	as a link, or as a row sets its name and kind, as spans inside a button in a scrolling list.
-->
<script lang="ts">
	import ClippedText from '../components/clipped-text.svelte';

	let {
		text,
		widthPx,
		inButton = false,
		note = '',
		cut,
	}: {
		text: string;
		widthPx: number;
		inButton?: boolean;
		note?: string;
		cut?: (target: HTMLElement) => boolean;
	} = $props();
</script>

{#if inButton}
	<div class="h-24 overflow-y-auto" data-testid="scroller">
		<button type="button" class="flex" style:width="{widthPx}px">
			<ClippedText {text} {cut}>
				{#snippet element({ reveal })}
					<span {@attach reveal} class="truncate">{text}</span>
				{/snippet}
			</ClippedText>
			{#if note}
				<ClippedText text={note} {cut}>
					{#snippet element({ reveal })}
						<span {@attach reveal} class="truncate">{note}</span>
					{/snippet}
				</ClippedText>
			{/if}
		</button>
		<div class="h-96"></div>
	</div>
{:else}
	<ClippedText {text} {cut}>
		{#snippet element({ reveal })}
			<a {@attach reveal} href="/u/ada" class="block truncate text-xs" style:width="{widthPx}px">{text}</a>
		{/snippet}
	</ClippedText>
{/if}
