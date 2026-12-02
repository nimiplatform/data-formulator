import { createDesktopNimiAppSession } from '@nimiplatform/kit/auth/app/desktop';
import { installNimiShellRuntimeBridge } from '@nimiplatform/kit/shell/renderer/bridge';
import { mount } from './nimi/mount';

installNimiShellRuntimeBridge();
const dispose = mount(createDesktopNimiAppSession(), false);
if (import.meta.hot) import.meta.hot.dispose(dispose);
