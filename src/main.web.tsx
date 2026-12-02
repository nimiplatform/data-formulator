import { createWebNimiAppSession, type NimiRemoteAppConfig } from '@nimiplatform/kit/auth/app/web';
import { mount } from './nimi/mount';

declare const __NIMI_APP_WEB_CONFIG__: NimiRemoteAppConfig;
const dispose = mount(createWebNimiAppSession(__NIMI_APP_WEB_CONFIG__), true);
if (import.meta.hot) import.meta.hot.dispose(dispose);
