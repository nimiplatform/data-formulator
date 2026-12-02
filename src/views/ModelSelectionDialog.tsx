import { useEffect, useState } from 'react';
import { Button, Dialog, DialogContent, DialogTitle } from '@mui/material';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { useNimiAppSession } from '@nimiplatform/kit/auth/app';
import { ModelConfigAIConfigSurface } from '@nimiplatform/kit/features/model-config';
import type { NimiAIConfigSnapshot } from '@nimiplatform/sdk';
import { fetchAvailableModels } from '../app/dfSlice';
import type { AppDispatch } from '../app/store';

declare const __DATA_FORMULATOR_WEB__: boolean;

export function ModelSelectionButton({ appearance = 'toolbar' }: { appearance?: 'toolbar' | 'inline' }) {
  const { snapshot } = useNimiAppSession();
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith('zh');
  const dispatch = useDispatch<AppDispatch>();
  const scope = snapshot.runtime.status === 'connected' ? snapshot.runtime.scope : null;
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState<NimiAIConfigSnapshot>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!open || !scope || __DATA_FORMULATOR_WEB__) return;
    let live = true;
    setError('');
    void scope.client.aiConfig.get().then(value => { if (live) setConfig(value); },
      reason => { if (live) setError(String(reason)); });
    return () => { live = false; };
  }, [scope, open, revision]);
  const title = zh ? '分析模型' : 'Analysis model';
  return <><Button size={appearance === 'inline' ? 'small' : 'medium'} onClick={() => setOpen(true)}>{title}</Button>
    <Dialog fullWidth maxWidth="md" open={open} onClose={() => setOpen(false)}>
      <DialogTitle>{title}</DialogTitle><DialogContent>
      {__DATA_FORMULATOR_WEB__ ? <p>{zh ? '在已连接主 PC 的 Data Formulator 中选择分析模型。' : 'Choose the analysis model in Data Formulator on the connected PC.'}</p>
        : scope && <ModelConfigAIConfigSurface context={{ owner: 'app-ai-config', appId: 'io.github.nimiplatform.data-formulator' }}
          copy={{ title, backLabel: zh ? '返回' : 'Back', detailTitle: () => title, activeModelLabel: title,
            modelPickerTitle: zh ? '选择模型' : 'Choose model', modelPickerSearchPlaceholder: zh ? '搜索模型' : 'Search models',
            cancelLabel: zh ? '取消' : 'Cancel', confirmSelectionLabel: zh ? '确认' : 'Confirm',
            saveCloudLabel: zh ? '保存' : 'Save', saveLocalLabel: zh ? '保存' : 'Save',
            notConfiguredLabel: zh ? '尚未配置' : 'Unconfigured', capabilityLabel: () => title, capabilityDescription: () => '' }}
          capabilityContracts={['text.generate']} initialCapabilityContract="text.generate" language={zh ? 'zh' : 'en'}
          capabilities={config ? config.config?.capabilities ?? null : undefined} revision={config?.revision} effectiveSelections={config?.effectiveSelections}
          loading={!config && !error} loadError={error || null} onRetry={() => setRevision(v => v + 1)}
          listOptions={query => scope.client.aiConfig.listOptions(query)}
          onOverwrite={async input => {
            const result = await scope.client.aiConfig.overwrite(input);
            scope.signal.throwIfAborted();
            setRevision(v => v + 1);
            void dispatch(fetchAvailableModels());
            return result;
          }} />}
      </DialogContent></Dialog></>;
}
