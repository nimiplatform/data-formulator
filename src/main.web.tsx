import { mount } from './nimi/mount';

const dispose = mount({ web: true });
if (import.meta.hot) import.meta.hot.dispose(dispose);
