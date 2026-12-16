import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit()],
	resolve: {
		alias: {
			'@': path.resolve(__dirname, './src')
		}
	},
	ssr: {
		noExternal: ['@tabler/icons-svelte-runes']
	},
	optimizeDeps: {
		// Icons are imported one by one (…/icons/<name>); serve them directly instead of
		// pre-bundling, so the dev server doesn't re-bundle and reload when a page uses new icons
		exclude: ['@tabler/icons-svelte-runes']
	}
});
