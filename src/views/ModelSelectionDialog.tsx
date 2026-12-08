import { useEffect } from 'react';
import { Button } from '@mui/material';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { getNimiShell, waitForNimiShell } from '@nimiplatform/app-shell';
import { fetchAvailableModels } from '../app/dfSlice';
import type { AppDispatch } from '../app/store';

export function ModelSelectionButton({ appearance = 'toolbar' }: { appearance?: 'toolbar' | 'inline' }) {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith('zh');
  const dispatch = useDispatch<AppDispatch>();

  useEffect(() => {
    const controller = new AbortController();
    let cleanup: (() => void) | null = null;

    void waitForNimiShell({ signal: controller.signal })
      .then((shell) => {
        if (controller.signal.aborted) return;
        const refreshModels = () => {
          if (shell.scope && !shell.scope.signal.aborted) {
            void dispatch(fetchAvailableModels());
          }
        };
        shell.addEventListener('nimi:slot-change', refreshModels);
        shell.addEventListener('nimi:scope-change', refreshModels);
        cleanup = () => {
          shell.removeEventListener('nimi:slot-change', refreshModels);
          shell.removeEventListener('nimi:scope-change', refreshModels);
        };
      })
      .catch(() => undefined);

    return () => {
      controller.abort();
      cleanup?.();
    };
  }, [dispatch]);

  if (appearance === 'inline') {
    const title = zh ? '分析模型' : 'Analysis model';
    return (
      <Button
        size="small"
        onClick={() => getNimiShell()?.openModelDrawer('main')}
      >
        {title}
      </Button>
    );
  }

  return <nimi-model-pill slot-id="main" />;
}
