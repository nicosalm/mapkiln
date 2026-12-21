<!--
	Someone's karma (PLAN D86) wherever a person reads it: in the account menu, Your worlds, account
	settings and a profile. Its letters glow like a coal, warming and cooling; where motion is
	unwanted they keep one ember color. None is unlit. A menu's item colors all it holds while
	pointed at, which the glow outranks, as the still color must be told to.
-->
<script lang="ts">
	let {
		value,
		unit = false,
	}: {
		value: number;
		/** Followed by the word karma, where no label says it. */
		unit?: boolean;
	} = $props();
</script>

<span class={['tabular-nums', value > 0 && 'text-karma motion-safe:animate-karma-glow motion-reduce:text-karma! font-semibold']}>{value.toLocaleString('en-US')}{unit ? ' karma' : ''}</span>
