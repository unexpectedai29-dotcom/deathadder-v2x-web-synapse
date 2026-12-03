import { AlertTriangle, Download, Info, RefreshCw, ShieldAlert, Usb, X } from 'lucide-react';
import type React from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { BridgeProbeFailureKind } from '@/transport/bridgeTransport';

export const WINDOWS_BRIDGE_DOWNLOAD_URL = './downloads/Synapse-Web-Bridge.zip';
export const WINDOWS_BRIDGE_DOWNLOAD_FILENAME = 'Synapse-Web-Bridge.zip';

export type BridgeGuideReason = BridgeProbeFailureKind | 'device_missing' | 'webhid_blocked';

export interface AppBanner {
  kind: 'info' | 'error';
  text: string;
  bridgeGuide?: {
    reason: BridgeGuideReason;
    statusUrl?: string;
  };
}

interface TransportBannerProps {
  banner: AppBanner;
  busy: boolean;
  isWindows: boolean;
  isLoopback: boolean;
  onRetryBridge: () => void;
  onDismiss: () => void;
}

function getGuideHeading(reason: BridgeGuideReason): string {
  switch (reason) {
    case 'pna_denied':
      return 'Local network access blocked by browser';
    case 'timeout':
      return 'Timed out waiting for Windows HID Bridge';
    case 'insecure_context':
      return 'HTTPS required for Private Network Access';
    case 'device_missing':
      return 'Windows HID Bridge is online — mouse not detected';
    case 'webhid_blocked':
      return 'Windows Chromium blocks WebHID on Mouse MI_00';
    case 'invalid_response':
      return 'Unexpected response from local bridge endpoint';
    case 'pna_or_unreachable':
    case 'unreachable':
      return 'Windows HID Bridge Setup & Connect';
  }
}

function getGuideIcon(reason: BridgeGuideReason, kind: 'info' | 'error') {
  if (reason === 'pna_denied' || reason === 'insecure_context') {
    return ShieldAlert;
  }
  if (reason === 'device_missing') {
    return kind === 'error' ? AlertTriangle : Usb;
  }
  return kind === 'error' ? AlertTriangle : Info;
}

export const TransportBanner: React.FC<TransportBannerProps> = ({
  banner,
  busy,
  isWindows,
  isLoopback,
  onRetryBridge,
  onDismiss,
}) => {
  const isError = banner.kind === 'error';
  const guide = banner.bridgeGuide;

  if (!guide) {
    return (
      <Alert
        role="status"
        variant={isError ? 'destructive' : 'default'}
        className={
          isError
            ? 'mb-4 flex min-w-0 items-start justify-between gap-3 overflow-hidden border-destructive/60 bg-[#231315] py-2.5 text-red-100 sm:items-center'
            : 'mb-4 flex min-w-0 items-start justify-between gap-3 overflow-hidden border-primary/45 bg-primary/10 py-2.5 text-[#dffbd9] sm:items-center'
        }
      >
        <AlertDescription className="block min-w-0 flex-1 break-words [overflow-wrap:anywhere] text-current">
          {banner.text}
        </AlertDescription>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          onClick={onDismiss}
          className={
            isError
              ? 'ml-3 shrink-0 text-red-100 hover:bg-white/10 hover:text-white'
              : 'ml-3 shrink-0 text-[#dffbd9] hover:bg-white/10 hover:text-white'
          }
        >
          <X className="size-3.5" aria-hidden="true" /> Dismiss
        </Button>
      </Alert>
    );
  }

  const GuideIcon = getGuideIcon(guide.reason, banner.kind);
  const heading = getGuideHeading(guide.reason);
  const showDownload =
    guide.reason !== 'device_missing' &&
    guide.reason !== 'pna_denied' &&
    guide.reason !== 'insecure_context' &&
    (isWindows || guide.reason === 'webhid_blocked' || !isLoopback);
  const showPnaTip =
    !isLoopback &&
    (guide.reason === 'pna_denied' ||
      guide.reason === 'pna_or_unreachable' ||
      guide.reason === 'timeout');
  const retryLabel = guide.reason === 'webhid_blocked' ? 'Connect Bridge' : 'Retry Bridge';

  return (
    <Alert
      role="status"
      variant={isError ? 'destructive' : 'default'}
      className={
        isError
          ? 'mb-4 flex w-full min-w-0 flex-col items-stretch gap-3 overflow-hidden border-destructive/65 bg-[#231315] px-4 py-3.5 text-red-100'
          : 'mb-4 flex w-full min-w-0 flex-col items-stretch gap-3 overflow-hidden border-primary/45 bg-[#131d12] px-4 py-3.5 text-[#dffbd9]'
      }
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <GuideIcon
            className={`mt-0.5 size-4 shrink-0 ${isError ? 'text-[#ff8585]' : 'text-primary'}`}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <div className="font-display text-sm font-semibold text-foreground">{heading}</div>
            <AlertDescription
              className={`mt-1 block min-w-0 break-words [overflow-wrap:anywhere] text-xs leading-relaxed ${
                isError ? 'text-red-100' : 'text-[#dffbd9]'
              }`}
            >
              {banner.text}
            </AlertDescription>
          </div>
        </div>

        <Button
          type="button"
          size="xs"
          variant="ghost"
          onClick={onDismiss}
          className={
            isError
              ? 'shrink-0 text-red-100 hover:bg-white/10 hover:text-white'
              : 'shrink-0 text-[#dffbd9] hover:bg-white/10 hover:text-white'
          }
        >
          <X className="size-3.5" aria-hidden="true" /> Dismiss
        </Button>
      </div>

      <div
        className={`flex min-w-0 flex-col gap-2.5 border-t pt-2.5 ${
          isError ? 'border-red-300/20' : 'border-primary/25'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          {showDownload && (
            <Button
              asChild
              size="sm"
              className="h-8 bg-primary font-display text-xs font-semibold text-[#071205] hover:bg-primary/90"
            >
              <a href={WINDOWS_BRIDGE_DOWNLOAD_URL} download={WINDOWS_BRIDGE_DOWNLOAD_FILENAME}>
                <Download className="size-3.5" aria-hidden="true" /> Download Windows Bridge
              </a>
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={onRetryBridge}
            className="h-8 border-[#8a9099] bg-[#141414] font-display text-xs font-semibold text-foreground hover:border-primary/70 hover:bg-[#1e1e1e] dark:border-[#8a9099] dark:bg-[#141414] dark:hover:bg-[#1e1e1e]"
          >
            <RefreshCw
              className={busy ? 'size-3.5 motion-safe:animate-spin' : 'size-3.5'}
              aria-hidden="true"
            />
            <span>{retryLabel}</span>
          </Button>
        </div>

        <p
          className={`min-w-0 break-words [overflow-wrap:anywhere] text-xs leading-relaxed ${
            isError ? 'text-red-200' : 'text-[#cceec5]'
          }`}
        >
          {guide.reason === 'device_missing' ? (
            <>
              Ensure the 2.4 GHz USB receiver is plugged in and move/click the mouse to wake it,
              then click <strong>Retry Bridge</strong>.
            </>
          ) : guide.reason === 'pna_denied' ? (
            <>
              In Chrome or Edge: click the site info icon left of the URL bar, set{' '}
              <strong>Local network access</strong> to <strong>Allow</strong>, then click{' '}
              <strong>Retry Bridge</strong>.
            </>
          ) : guide.reason === 'insecure_context' ? (
            <>
              Open the HTTPS GitHub Pages URL or run{' '}
              <code className="rounded bg-black/40 px-1 py-0.5 font-mono text-xs text-foreground">
                Start-Synapse-Web.bat
              </code>{' '}
              to use{' '}
              <code className="rounded bg-black/40 px-1 py-0.5 font-mono text-xs text-foreground">
                http://127.0.0.1:41932/
              </code>
              .
            </>
          ) : (
            <>
              Extract{' '}
              <code className="rounded bg-black/40 px-1 py-0.5 font-mono text-xs text-foreground">
                Synapse-Web-Bridge.zip
              </code>{' '}
              and double-click{' '}
              <code className="rounded bg-black/40 px-1 py-0.5 font-mono text-xs text-foreground">
                Start-Synapse-Web.bat
              </code>{' '}
              (no admin rights or Node.js required), then click <strong>{retryLabel}</strong>.
              {showPnaTip &&
                ' Allow Chrome or Edge if it asks for Local network access permission.'}
            </>
          )}
        </p>
      </div>
    </Alert>
  );
};
