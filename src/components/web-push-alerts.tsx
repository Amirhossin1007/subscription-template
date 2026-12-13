import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { BellRing, BellOff, Send, ShieldAlert, Loader2, Check, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useWebPush } from '@/hooks/useWebPush';
import { cn } from '@/lib/utils';
import type { UserAlertPrefs } from '@/types/user';

const ALERT_KEYS: Array<keyof UserAlertPrefs> = [
  'usage_80',
  'usage_95',
  'expiry_24h',
  'limited',
  'expired',
];

export const WebPushAlerts = memo(() => {
  const { t } = useTranslation();
  const {
    loading,
    enabled,
    supported,
    permission,
    subscribed,
    devices,
    alerts,
    busyAction,
    subscribe,
    unsubscribe,
    toggleAlert,
    sendTest,
  } = useWebPush();

  if (loading || !enabled) {
    return null;
  }

  return (
    <div className="mt-6 sm:mt-8 rounded-2xl border bg-card p-4 sm:p-6 shadow-sm animate-fadeIn">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div
            className={cn(
              'w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors',
              subscribed
                ? 'bg-green-500/15 text-green-600 dark:text-green-400'
                : 'bg-primary/10 text-primary'
            )}
          >
            {subscribed ? <BellRing className="w-5 h-5" /> : <BellOff className="w-5 h-5" />}
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-foreground">
                {t('push.title')}
              </h3>
              <span
                className={cn(
                  'inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border',
                  subscribed
                    ? 'bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20'
                    : 'bg-muted text-muted-foreground border-border'
                )}
              >
                {subscribed && <Smartphone className="w-3 h-3" />}
                {subscribed
                  ? t('push.activeBadge', { count: Math.max(1, devices) })
                  : t('push.inactiveBadge')}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              {t('push.subtitle')}
            </p>
          </div>
        </div>

        {supported && (
          <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
            {subscribed ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={sendTest}
                  disabled={busyAction !== null}
                  className="gap-1.5 cursor-pointer"
                >
                  {busyAction === 'test' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>{t('push.test')}</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={unsubscribe}
                  disabled={busyAction !== null}
                  className="gap-1.5 cursor-pointer"
                >
                  {busyAction === 'unsubscribe' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <BellOff className="w-4 h-4" />
                  )}
                  <span>{t('push.disable')}</span>
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={subscribe}
                disabled={busyAction !== null}
                className="gap-1.5 cursor-pointer"
              >
                {busyAction === 'subscribe' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <BellRing className="w-4 h-4" />
                )}
                <span>{t('push.enable')}</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {!supported && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-yellow-500/20 bg-yellow-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-yellow-700 dark:text-yellow-400">
          <ShieldAlert className="w-4 h-4 flex-shrink-0" />
          <span>{t('push.unsupported')}</span>
        </div>
      )}

      {supported && permission === 'denied' && !subscribed && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/10 px-3.5 py-2.5 text-xs sm:text-sm text-destructive">
          <ShieldAlert className="w-4 h-4 flex-shrink-0" />
          <span>{t('push.permissionDenied')}</span>
        </div>
      )}

      {supported && (
        <div className="mt-4 pt-4 border-t grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {ALERT_KEYS.map((key) => {
            const active = alerts[key];
            return (
              <button
                key={key}
                type="button"
                role="switch"
                aria-checked={active}
                disabled={busyAction === 'prefs'}
                onClick={() => toggleAlert(key)}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition-all cursor-pointer select-none',
                  active
                    ? 'border-primary/40 bg-primary/5 text-foreground hover:border-primary/60'
                    : 'border-border bg-background/60 text-muted-foreground hover:border-border/80'
                )}
              >
                <span className="truncate">{t(`push.alerts.${key}`)}</span>
                <span
                  className={cn(
                    'w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0 transition-colors',
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-transparent'
                  )}
                >
                  <Check className="w-3.5 h-3.5" />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});

WebPushAlerts.displayName = 'WebPushAlerts';
