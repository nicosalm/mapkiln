<!-- Running text on a page of the site in which some of its words, said once there, lead to a page. -->
<script lang="ts" module>
	export interface TextLink {
		label: string;
		href: string;
	}
</script>

<script lang="ts">
	import { TEXT_LINK } from '../../styles/type.js';

	let { text, link }: { text: string; link?: TextLink } = $props();

	const at = $derived(link ? text.indexOf(link.label) : -1);
</script>

{#if link && at >= 0}{text.slice(0, at)}<a href={link.href} class={TEXT_LINK}>{link.label}</a>{text.slice(at + link.label.length)}{:else}{text}{/if}
