import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        globals: true,
        environment: 'jsdom',
        coverage: {
            reporter: ['text-summary', 'json-summary', 'lcov', 'cobertura']
        },
        server: {
            deps: {
                inline: [/gridstack/]
            }
        }
    },
    resolve: {
        extensions: ['.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json']
    }
});
