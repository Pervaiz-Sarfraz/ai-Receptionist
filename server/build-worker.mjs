import { build } from 'esbuild';
import { builtinModules } from 'node:module';

const UNSUPPORTED_BUILTINS = new Set([
  'tty',
  'child_process',
  'cluster',
  'dgram',
  'inspector',
  'perf_hooks',
  'repl',
  'v8',
  'vm',
  'worker_threads',
]);

const supportedBuiltins = builtinModules.filter((m) => !UNSUPPORTED_BUILTINS.has(m));

const cfNodeBuiltinsPlugin = {
  name: 'cf-node-builtins',
  setup(b) {
    const unsupportedFilter = new RegExp(`^(?:node:)?(?:${[...UNSUPPORTED_BUILTINS].join('|')})$`);
    b.onResolve({ filter: unsupportedFilter }, (args) => ({
      path: args.path,
      namespace: 'cf-shim',
    }));
    b.onLoad({ filter: /.*/, namespace: 'cf-shim' }, () => ({
      contents: 'export const isatty = () => false; export default { isatty: () => false };',
      loader: 'js',
    }));

    const supportedFilter = new RegExp(`^(?:node:)?(?:${supportedBuiltins.map((m) => m.replace('/', '\\/')).join('|')})$`);
    b.onResolve({ filter: supportedFilter }, (args) => ({
      path: args.path.startsWith('node:') ? args.path : `node:${args.path}`,
      namespace: 'cf-node-builtin',
    }));
    b.onLoad({ filter: /.*/, namespace: 'cf-node-builtin' }, (args) => ({
      contents: `const _m = __cfRequire(${JSON.stringify(args.path)}); module.exports = typeof _m === 'function' ? _m : (_m && typeof _m.default === 'function' ? _m.default : (_m && Object.getPrototypeOf(_m) === null ? Object.assign({}, _m) : _m));`,
      loader: 'js',
    }));
  },
};

await build({
  entryPoints: ['src/worker.js'],
  outfile: 'dist-worker/worker.mjs',
  bundle: true,
  minify: true,
  format: 'esm',
  platform: 'node',
  target: 'es2022',
  mainFields: ['module', 'main'],
  external: ['cloudflare:*'],
  plugins: [cfNodeBuiltinsPlugin],
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const __cfRequire = __createRequire('/worker.mjs');",
  },
});

console.log('Built dist-worker/worker.mjs');
