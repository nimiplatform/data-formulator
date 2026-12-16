import { useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
import { QualityHost, WorkspaceConnection, type QualityStatus } from './workspace-connection';

export function CsvReview({ compact }: { compact?: boolean }) {
  const { t } = useTranslation();
  const host = useContext(QualityHost);
  const connected = useContext(WorkspaceConnection);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<QualityStatus>({ state: 'off' });
  const enabled = result.state === 'ready';

  useEffect(() => {
    if (!host || !connected || busy) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const status = await host!('status');
        if (!active) return;
        setResult(status);
        if (
          status.state === 'starting' ||
          status.state === 'stopping' ||
          (open && status.state === 'ready')
        ) {
          timer = setTimeout(read, status.state === 'ready' ? 1800 : 350);
        }
      } catch {
        if (active) setResult({ state: 'failed' });
      }
    }
    void read();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [host, connected, open, busy]);

  if (!host || !connected) return null;
  const title = t('csvReview.title');
  const toggle = async () => {
    setBusy(true);
    try {
      setResult(await host(enabled ? 'stop' : 'start'));
    } catch {
      setResult({ state: 'failed' });
    } finally {
      setBusy(false);
    }
  };
  const png = result.preview ? 'data:image/png;base64,' + result.preview : '';
  const icon = <FactCheckOutlined fontSize="small" color={enabled ? 'success' : 'inherit'} />;
  return (
    <>
      {compact ? (
        <Tooltip title={title}>
          <IconButton aria-label={title} size="small" onClick={() => setOpen(true)}>
            {icon}
          </IconButton>
        </Tooltip>
      ) : (
        <Button
          startIcon={icon}
          color="inherit"
          size="small"
          sx={{ whiteSpace: 'nowrap', textTransform: 'none' }}
          onClick={() => setOpen(true)}
        >
          {title}
        </Button>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        aria-labelledby="csv-review-title"
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle id="csv-review-title">
          <Stack direction="row" alignItems="center" gap={1.5}>
            {title}
            <Chip
              size="small"
              color={enabled ? 'success' : result.state === 'failed' ? 'error' : 'default'}
              label={t('csvReview.' + result.state)}
            />
          </Stack>
        </DialogTitle>
        <DialogContent>
          <Stack gap={2}>
            <Typography variant="body2">{t('csvReview.purpose')}</Typography>
            {enabled && <Alert severity="info">{t('csvReview.grant')}</Alert>}
            {png && (
              <Box>
                <Box
                  component="img"
                  src={png}
                  alt={t('csvReview.last')}
                  sx={{ width: '100%', borderRadius: 1.5 }}
                />
                <Button href={png} download="data-formulator-quality.png" size="small">
                  {t('csvReview.save')}
                </Button>
              </Box>
            )}
            <Typography variant="body2" color="text.secondary">
              {t('csvReview.privacy')}
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button color="inherit" onClick={() => setOpen(false)}>
            {t('app.close')}
          </Button>
          <Button
            variant="contained"
            onClick={() => void toggle()}
            disabled={busy || ['starting', 'stopping'].includes(result.state)}
          >
            {t(enabled ? 'csvReview.stop' : 'csvReview.start')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
