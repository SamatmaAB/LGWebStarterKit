import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const godot = process.env.GODOT_BIN || 'godot';
const project = fileURLToPath(new URL('../godot/', import.meta.url));
const output = fileURLToPath(new URL('../public/godot/build/', import.meta.url));
const version = spawnSync(godot, ['--headless', '--version'], { encoding: 'utf8' });

if (version.error) {
  console.error(
    `Cannot run Godot (${version.error.message}). Set GODOT_BIN to the Godot executable.`
  );
  process.exit(1);
}

if (version.status !== 0 || !version.stdout.trim().startsWith('4.7.2.stable.')) {
  console.error('This export is pinned to Godot 4.7.2 stable and its matching export templates.');
  process.exit(1);
}

mkdirSync(output, { recursive: true });
const exported = spawnSync(
  godot,
  ['--headless', '--path', project, '--export-release', 'Web', join(output, 'aquarium.html')],
  { stdio: 'inherit' }
);

if (exported.error) console.error(exported.error.message);
process.exitCode = exported.status ?? 1;
