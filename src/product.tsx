// Copyright (c) Microsoft Corporation. Licensed under the MIT license.
import './index.css';
import './i18n';
import { Provider } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import store, { persistor } from './app/store';
import { AppFC } from './app/App';
import { restoreInputTablePreviews } from './app/workspaceService';

async function restoreWorkspace() {
  const { activeWorkspace, inputTables } = store.getState();
  if (activeWorkspace) await restoreInputTablePreviews(inputTables, activeWorkspace.id);
}

export default function Product() {
  return <Provider store={store}><PersistGate loading={null} persistor={persistor} onBeforeLift={restoreWorkspace}><AppFC /></PersistGate></Provider>;
}
