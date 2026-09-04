const eslint = require('@eslint/js');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');
const stylisticTs = require('@stylistic/eslint-plugin-ts');
const onlyWarn = require('eslint-plugin-only-warn');

module.exports = tseslint.config(
    {
        ignores: ['project/dummy/**', 'dist/**', 'node_modules/**']
    },
    {
        files: ['**/*.ts'],
        plugins: {
            '@stylistic/ts': stylisticTs,
            'only-warn': onlyWarn
        },
        extends: [
            eslint.configs.recommended,
            ...tseslint.configs.recommended,
            ...angular.configs.tsRecommended
        ],
        processor: angular.processInlineTemplates,
        rules: {
            '@angular-eslint/directive-selector': [
                'error',
                { type: 'attribute', prefix: 'svywidget', style: 'camelCase' }
            ],
            '@angular-eslint/component-selector': [
                'error',
                { type: 'element', prefix: 'svywidget', style: 'kebab-case' }
            ],
            '@angular-eslint/component-class-suffix': 'off',
            '@stylistic/ts/quotes': ['warn', 'single'],
            'max-len': ['warn', { code: 200 }]
        }
    },
    {
        files: ['**/*.html'],
        extends: [
            ...angular.configs.templateRecommended,
            ...angular.configs.templateAccessibility
        ],
        rules: {}
    }
);
