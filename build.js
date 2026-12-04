/* Copyright (c) Richard Rodger 2019-2026, MIT license. */

// Builds the bundle seneca-browser.js with esbuild: `npm run build`.
//
// The bundle is a classic script that defines the global `Seneca`, as the
// UMD bundle of browserify did. Loaded as a CommonJS module, as the tests
// load it, it sets `module.exports`, and with an AMD loader it calls
// `define`.
//
// Seneca and its dependencies use some Node.js built-in modules. The
// bundle has the same browser versions of them that browserify gave it:
// the npm packages util, events, path-browserify and timers-browserify,
// and an empty module for fs and module. Code in the bundle that uses the
// global `process` gets the npm package process (process/browser.js)
// instead, and `global` is `globalThis`. The bundle does not define a
// global `process`, `Buffer` or `global`.
//
// Seneca calls `Object.hasOwn` when it checks validation rules. Some
// browsers from 2021 lack it (Chrome before 93, Firefox before 92, Safari
// before 15.4), so the bundle uses its own version. The global `Object` of
// the page is not changed.

const Path = require('node:path')

const Esbuild = require('esbuild')

// Browsers released in 2021 or later. esbuild rewrites the newer syntax
// that these browsers lack, such as class static blocks.
const TARGET = ['chrome88', 'edge88', 'firefox85', 'safari14.1', 'ios14.5']

const BUILTINS = {
  util: require.resolve('util/'),
  events: require.resolve('events/'),
  path: require.resolve('path-browserify'),
  timers: require.resolve('timers-browserify'),
  fs: null,
  module: null,
}

const builtins = {
  name: 'builtins',
  setup(build) {
    const names = Object.keys(BUILTINS).join('|')
    build.onResolve(
      { filter: new RegExp('^(node:)?(' + names + ')/?$') },
      (args) => {
        const name = args.path.replace(/^node:/, '').replace(/\/$/, '')
        return BUILTINS[name]
          ? { path: BUILTINS[name] }
          : { path: name, namespace: 'empty' }
      },
    )
    build.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({
      contents: 'module.exports = {}',
    }))

    build.onResolve({ filter: /^seneca-browser:shim$/ }, () => ({
      path: 'shim',
      namespace: 'shim',
    }))
    build.onLoad({ filter: /.*/, namespace: 'shim' }, () => ({
      contents:
        'export { default as process } from "process/browser.js"\n' +
        'export const seneca_browser_hasOwn = (obj, key) =>\n' +
        '  Object.prototype.hasOwnProperty.call(obj, key)\n',
      resolveDir: __dirname,
    }))
  },
}

Esbuild.build({
  entryPoints: [Path.join(__dirname, 'seneca-browser-src.js')],
  outfile: Path.join(__dirname, 'seneca-browser.js'),
  bundle: true,
  minify: true,
  platform: 'browser',
  target: TARGET,
  format: 'iife',
  globalName: 'Seneca',
  footer: {
    js:
      "if('object'===typeof module&&module.exports)module.exports=Seneca;" +
      "else if('function'===typeof define&&define.amd)" +
      'define([],function(){return Seneca});',
  },
  // Seneca ships TypeScript sources next to the compiled .js files.
  // Bundle the .js files, as Node.js loads them.
  resolveExtensions: ['.js', '.json'],
  inject: ['seneca-browser:shim'],
  define: {
    global: 'globalThis',
    'Object.hasOwn': 'seneca_browser_hasOwn',
  },
  plugins: [builtins],
  logLevel: 'info',
}).catch(() => process.exit(1))
