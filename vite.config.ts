import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: 'src/index.ts',
    platform: 'neutral',
    target: 'es2022',
    dts: true,
  },
  lint: {
    jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
    rules: { 'vite-plus/prefer-vite-plus-imports': 'error' },
    options: { typeAware: true, typeCheck: true },
  },
  fmt: {
    singleQuote: true,
    printWidth: 120,
    proseWrap: 'always',
    sortPackageJson: false,
    ignorePatterns: ['pnpm-lock.yaml'],
  },
  staged: {
    // A commit that only stages GIFs or CSVs leaves `vp check` with no file to check, which it reports as an error
    // without the flag.
    '*': 'vp check --fix --no-error-on-unmatched-pattern',
  },
});
