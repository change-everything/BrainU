import js from '@eslint/js'
import vue from 'eslint-plugin-vue'
import globals from 'globals'

export default [
    { ignores: ['dist/**', 'dist-demo/**', '.wrangler/**'] },
    js.configs.recommended,
    ...vue.configs['flat/essential'],
    { files: ['src/**'], languageOptions: { globals: globals.browser } },
    { files: ['mock/**', '*.config.js'], languageOptions: { globals: globals.node } },
    { rules: { 'vue/multi-word-component-names': 'off' } }
]
