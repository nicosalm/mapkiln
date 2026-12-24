<script lang="ts" module>
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from "svelte/elements";
	import { tv, type VariantProps } from "tailwind-variants";
	import { FLAT_FOCUS, TILE } from "#lib/styles/surfaces.js";
	import { cn, type WithElementRef } from "#lib/utils.js";

	/**
	 * A tile stands on its foot until it is pressed: the press takes it down by the foot's depth
	 * and the foot with it, so its lower edge stays where it was. A button that opens a menu
	 * stays put, as what it opens is anchored to it, and one that cannot be pressed now does not
	 * give. A button with no foot gives by a hair.
	 */
	const PRESSED_TILE = `${TILE} active:not-aria-[haspopup]:not-aria-disabled:translate-y-(--foot-depth) active:not-aria-[haspopup]:not-aria-disabled:[--foot-out:0px]`;
	const FLAT = `${FLAT_FOCUS} active:not-aria-[haspopup]:translate-y-px`;
	/**
	 * A filled tile has no border: its color runs to its edge and down to its foot. Under a clear
	 * border the foot shows as a frame round the tile, or, in Firefox, the page as a white line.
	 */
	const FILLED_TILE = `inset-shadow-glaze border-0 ${PRESSED_TILE}`;

	export const buttonVariants = tv({
		base: "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 rounded-lg border border-transparent bg-clip-padding font-sans text-sm font-medium aria-invalid:ring-3 [&_svg:not([class*='size-'])]:size-4 group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-[color,background-color,border-color,box-shadow,translate] outline-none select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
		variants: {
			variant: {
				default: `bg-primary text-primary-foreground hover:bg-primary-hover [--foot-tone:var(--foot-accent)] ${FILLED_TILE}`,
				outline: `border-border-strong bg-tile hover:bg-tile-hover hover:text-foreground aria-expanded:bg-tile-hover aria-expanded:text-foreground ${PRESSED_TILE}`,
				secondary: `border-border-strong bg-secondary text-secondary-foreground hover:bg-tile-hover aria-expanded:bg-secondary aria-expanded:text-secondary-foreground ${PRESSED_TILE}`,
				ghost: `hover:bg-muted hover:text-foreground dark:hover:bg-muted/50 aria-expanded:bg-muted aria-expanded:text-foreground ${FLAT}`,
				destructive: `border-(--edge-danger-soft) bg-danger-soft hover:bg-danger-soft-hover text-destructive [--foot-tone:var(--foot-danger-soft)] ${PRESSED_TILE}`,
				danger: `bg-destructive text-fg-on-accent hover:bg-destructive-hover [--foot-tone:var(--foot-danger)] ${FILLED_TILE}`,
				field: `border-border-strong bg-surface inset-shadow-field text-fg-muted hover:text-fg font-normal ${FLAT_FOCUS}`,
				link: `text-primary underline-offset-4 hover:underline ${FLAT_FOCUS}`,
			},
			size: {
				default: "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
				xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
				sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
				lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
				icon: "size-8",
				"icon-xs": "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
				"icon-sm": "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
				"icon-lg": "size-9",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	});

	export type ButtonVariant = VariantProps<typeof buttonVariants>["variant"];
	export type ButtonSize = VariantProps<typeof buttonVariants>["size"];

	export type ButtonProps = WithElementRef<HTMLButtonAttributes> &
		WithElementRef<HTMLAnchorAttributes> & {
			variant?: ButtonVariant;
			size?: ButtonSize;
		};
</script>

<script lang="ts">
	let {
		class: className,
		variant = "default",
		size = "default",
		ref = $bindable(null),
		href = undefined,
		type = "button",
		disabled,
		children,
		...restProps
	}: ButtonProps = $props();
</script>

{#if href}
	<a
		bind:this={ref}
		data-slot="button"
		class={cn(buttonVariants({ variant, size }), className)}
		href={disabled ? undefined : href}
		aria-disabled={disabled}
		role={disabled ? "link" : undefined}
		tabindex={disabled ? -1 : undefined}
		{...restProps}
	>
		{@render children?.()}
	</a>
{:else}
	<button
		bind:this={ref}
		data-slot="button"
		class={cn(buttonVariants({ variant, size }), className)}
		{type}
		{disabled}
		{...restProps}
	>
		{@render children?.()}
	</button>
{/if}
