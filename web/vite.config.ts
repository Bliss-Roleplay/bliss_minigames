import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { nuiConfig } from '@vc/ui/vite';

// '@edition' is the list of games this build ships (src/editions). The release packager sets VC_EDITION per edition
// (release.json). Unset builds the full set, as the repo runs; a source release has only its own edition's list, so it
// builds that one. tsconfig.json points '@edition' at the same file for typing.
const lists = readdirSync(new URL('./src/editions', import.meta.url)).map((file) => file.replace(/\.ts$/, ''));
const edition = process.env.VC_EDITION || (lists.length === 1 ? lists[0] : 'pro');
const entry = fileURLToPath(new URL(`./src/editions/${edition}.ts`, import.meta.url));
if (!/^[a-z]+$/.test(edition) || !existsSync(entry)) throw new Error(`VC_EDITION=${edition}: no src/editions/${edition}.ts`);

export default defineConfig(nuiConfig({ resolve: { alias: { '@edition': entry } } }));
