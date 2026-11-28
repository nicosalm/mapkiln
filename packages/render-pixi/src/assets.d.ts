// A file a test imports by its URL, as Vite serves it.
declare module '*.ttf?url' {
	const url: string;
	export default url;
}
