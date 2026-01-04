// rollup.config.js
//import surplus from 'rollup-plugin-surplus';
import withSolid from "rollup-preset-solid";
import nodeResolve from '@rollup/plugin-node-resolve';
import typescript from '@rollup/plugin-typescript';
import { typescriptPaths } from 'rollup-plugin-typescript-paths';
import cssImport from 'rollup-plugin-import-css';
import replace from '@rollup/plugin-replace';
import execute from 'rollup-plugin-execute'

import path from "path"
import fs from "fs"
import { globSync } from 'node:fs'; // fast-glob

function copyWatchFiles(from, to, watch = false, overwrite = false) {
	return {
		name: 'copy-files',
    buildStart() {
      if (!watch) return;
      globSync(from).forEach(file => {
        this.addWatchFile(file);
      });
    },
		generateBundle() {
      const _this = this;
			const log = msg => console.log('\x1b[36m%s\x1b[0m', msg)
			globSync(from).forEach(file => {
				const fromFile = `${file}`;
				const toFile = `${to}/${file.replaceAll('\\','/').split("/").pop()}`;
				if (overwrite === false && fs.existsSync(toFile)) return;
				log(`• copy ${fromFile} → ${toFile}`);
        // Emit the file as an asset
        /*_this.emitFile({
          type: 'asset',
          fileName: 'index.html',
          source: fs.readFileSync(fromFile, 'utf-8')
        });*/
				fs.copyFileSync(
					path.resolve(fromFile),
					path.resolve(toFile)
				);
			})
		}
	}
}

export default withSolid({
  input: "src/main.ts",
  external: [], // Bundles all dependencies
  output: {
    dir: 'resources/js',
    //file: 'resources/js/main.js',
    format: 'iife',
    sourcemap: false,
    //globals: {
    //  "solid-js/web": "web",
    //},
  },
  plugins: [
    copyWatchFiles("./src/**/*.html", "./resources", true, true),
    copyWatchFiles("./src/styles/**/*.css", "./resources/styles", true, true),
    copyWatchFiles("./node_modules/remixicon/fonts/*.{css,ttf,woff,woff2}", "./resources"),
    //copyWatchFiles("./node_modules/solid-js/web/dist/*.js", "./resources/js/solid-js"),
    cssImport({ output : false }),
    nodeResolve({ extensions: ['.js', '.jsx', '.ts', '.tsx'] }),
    replace({
      preventAssignment: true,
      DATA_LOCATION : JSON.stringify("./data")
    }),
    typescript(),
    //typescriptPaths(),
    //execute('npx cssimport main.css ./node_modules/ > resources/main.css'),
    //execute('start chrome --new-window http://localhost/')
    //execute('npm run dev')
  ]
});
