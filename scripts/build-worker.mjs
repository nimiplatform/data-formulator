import { existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const win = process.platform === 'win32';
const python = path.join(root, '.venv', win ? 'Scripts/python.exe' : 'bin/python');
const output = path.join(root, '.nimi/local/worker');
mkdirSync(output, { recursive: true });

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
if (!existsSync(python)) {
  run(win ? 'py' : 'python3', win ? ['-3.11', '-m', 'venv', '.venv'] : ['-m', 'venv', '.venv']);
}
run(python, ['-m', 'ensurepip']);
run(python, ['-m', 'pip', 'install', '.', 'pyinstaller>=6,<7']);
run(python, ['-m', 'PyInstaller', '--noconfirm', '--distpath', output,
  '--workpath', path.join(root, '.nimi/local/pyinstaller'), 'packaging/data-formulator-worker.spec']);
