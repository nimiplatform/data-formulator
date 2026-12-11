import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { asNimiError } from '@nimiplatform/sdk';
import type { NimiLocalAppTextTurnSpecInput } from '@nimiplatform/sdk/app';
import type { NimiElectronAppBusinessServices } from '@nimiplatform/kit/shell/electron/main';

const PRIMARY_AI_SLOT = 'main';

export class Workspace {
  readonly token = randomBytes(32).toString('hex');
  readonly lifetime = new AbortController();
  readonly calls = new Map<string, { task?: string; controller: AbortController }>();
  apiUrl = '';
  private child?: ChildProcessWithoutNullStreams;

  constructor(private services: NimiElectronAppBusinessServices) {}

  async start(appRoot: string, dataRoot: string, renderer: string, packaged: boolean) {
    const key = 'data-formulator/workspace.json';
    const stored = await this.services.storage.readJson(key).catch(error => {
      if (['NOT_FOUND', 'not-found'].includes(asNimiError(error).reasonCode)) return { value: null };
      throw error;
    });
    const id = stored.value == null ? randomUUID() : (stored.value as { id: string }).id;
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid workspace identifier');
    if (stored.value == null) await this.services.storage.writeJson(key, { id });
    const home = path.join(dataRoot, 'workspaces', id);
    await mkdir(home, { recursive: true, mode: 0o700 });
    this.lifetime.signal.throwIfAborted();
    const win = process.platform === 'win32';
    const executable = packaged ? path.join(process.resourcesPath, 'data-formulator-worker', win ? 'data-formulator-worker.exe' : 'data-formulator-worker')
      : path.join(appRoot, '.venv', win ? 'Scripts/python.exe' : 'bin/python');
    const child = spawn(executable, packaged ? [] : ['-m', 'data_formulator.nimi_worker'], {
      cwd: home, windowsHide: true, stdio: 'pipe', env: {
        PATH: process.env.PATH, HOME: process.env.HOME, SYSTEMROOT: process.env.SYSTEMROOT,
        TMPDIR: process.env.TMPDIR, TEMP: process.env.TEMP, APPDATA: process.env.APPDATA,
        PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1', PYTHON_DOTENV_DISABLED: '1',
        DATA_FORMULATOR_HOME: home, DF_WORKSPACE_ID: id, DF_PROCESS_KEY: this.token,
        DF_RENDERER_ORIGIN: new URL(renderer).origin, DISABLE_CUSTOM_MODELS: 'true', DISABLE_DISPLAY_KEYS: 'true',
      },
    });
    this.child = child;
    child.stderr.pipe(process.stderr, { end: false });
    return await new Promise<string>((resolve, reject) => {
      const fail = (err: Error) => { this.stop(); reject(err); };
      child.once('error', fail);
      child.once('exit', code => fail(new Error('Data workspace exited (' + code + ')')));
      const lines = createInterface({ input: child.stdout });
      lines.on('line', line => {
        try {
          const message = JSON.parse(line);
          if (Number.isInteger(message.port) && message.port > 0 && message.port < 65536 && !this.apiUrl) {
            this.apiUrl = 'http://127.0.0.1:' + message.port;
            resolve(this.apiUrl);
          } else if (typeof message.cancel === 'string') this.calls.get(message.cancel)?.controller.abort();
          else if (typeof message.id === 'string' && !this.calls.has(message.id)) {
            const controller = new AbortController();
            this.calls.set(message.id, { task: message.task, controller });
            const reply = (packet: object) => {
              if (!this.lifetime.signal.aborted && !child.stdin.destroyed) child.stdin.write(JSON.stringify({ id: message.id, ...packet }) + '\n');
            };
            void this.dispatch(message.operation, message.payload, controller.signal, event => reply({ event }))
              .then(result => reply({ result }), error => reply({ error: error instanceof Error ? error.message : String(error) }))
              .finally(() => this.calls.delete(message.id));
          } else throw new Error('Invalid data workspace message');
        } catch (error) { fail(error as Error); }
      });
    });
  }

  private async dispatch(operation: string, input: NimiLocalAppTextTurnSpecInput, signal: AbortSignal, emit: (event: unknown) => void) {
    if (operation === 'analysis.image') {
      const { dataUrl } = input as unknown as { dataUrl: unknown };
      if (typeof dataUrl !== 'string') throw new Error('Missing image data');
      const header = /^data:(image\/(?:png|jpeg|webp|gif));base64,/.exec(dataUrl);
      if (!header) throw new Error('Choose a PNG, JPEG, WebP or GIF image');
      const mimeType = header[1] as 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
      const bytes = Buffer.from(dataUrl.slice(header[0].length), 'base64');
      const result = await this.services.ai.artifacts.uploadStream({ body: bytes, mimeType, signal });
      signal.throwIfAborted();
      return { type: 'artifact-ref', artifactId: result.artifactId, mediaType: mimeType };
    }
    if (operation === 'analysis.models') {
      const config = await this.services.aiConfig.get({ slotId: PRIMARY_AI_SLOT });
      const slot = config.effectiveSelections.find(s => s.capabilityContract === 'text.generate');
      return slot ? [{ id: 'text.generate', endpoint: 'nimi', model: 'Nimi', is_global: true,
        status: slot.state === 'ready' ? 'connected' : 'unavailable', error: slot.reasons.join(', ') }] : [];
    }
    if (operation === 'analysis.complete') {
      const result = await this.services.ai.scenario.execute(
        { ...input, type: 'text-generate' },
        { signal, selection: { slotId: PRIMARY_AI_SLOT } },
      );
      signal.throwIfAborted();
      if (result.output.type !== 'text-generate') throw new Error('Unexpected analysis response');
      return result.output;
    }
    if (operation !== 'analysis.stream') throw new Error('Unknown workspace operation');
    const stream = await this.services.ai.text.streamTurn({
      ...input,
      selection: { slotId: PRIMARY_AI_SLOT },
    });
    const cancel = () => { void stream.cancel(); };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      signal.throwIfAborted();
      for await (const event of stream) {
        signal.throwIfAborted();
        if (event.type === 'failed') throw new Error(event.reasonCode + ' · ' + event.actionHint);
        if (event.type === 'completed') return event;
        emit(event);
      }
      throw new Error('Analysis stream ended without a result');
    } finally { signal.removeEventListener('abort', cancel); await stream.cancel(); }
  }

  cancel(task: string) {
    if (this.child && !this.child.stdin.destroyed) this.child.stdin.write(JSON.stringify({ cancelTask: task }) + '\n');
    for (const entry of this.calls.values()) if (entry.task === task) entry.controller.abort();
  }

  stop(): Promise<void> {
    this.lifetime.abort();
    for (const entry of this.calls.values()) entry.controller.abort();
    const child = this.child;
    this.child = undefined;
    if (!child || child.exitCode !== null || child.signalCode !== null) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(forceTimer);
        clearTimeout(giveUpTimer);
        resolve();
      };
      child.once('exit', finish);
      child.once('close', finish);
      child.once('error', finish);
      const forceTimer = setTimeout(() => {
        if (!settled && child.exitCode === null && child.signalCode === null) {
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore if already exited
          }
        }
      }, 1500);
      const giveUpTimer = setTimeout(finish, 3000);
      try {
        child.kill();
      } catch {
        finish();
      }
    });
  }
}
