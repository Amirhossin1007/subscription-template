import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { getBaseUrl } from '@/lib/fetcher';
import type { PushConfigResponse, UserAlertPrefs, UserPushStatus } from '@/types/user';

const DEFAULT_ALERTS: UserAlertPrefs = {
  usage_80: true,
  usage_95: true,
  expiry_24h: true,
  limited: true,
  expired: true,
};

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function normalizeLang(lang: string | undefined): string {
  if (!lang) return 'en';
  if (lang.startsWith('fa')) return 'fa';
  if (lang.startsWith('ru')) return 'ru';
  if (lang.startsWith('zh')) return 'zh';
  return 'en';
}

export function useWebPush() {
  const { t, i18n } = useTranslation();
  const currentLang = normalizeLang(i18n.language);

  const initialPushConfig = typeof window !== 'undefined' ? window.__INITIAL_DATA__?.push_config : undefined;
  const initialEnabled = Boolean(initialPushConfig?.enabled && initialPushConfig?.public_key);
  const initialSupported =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

  const [loading, setLoading] = useState(!initialEnabled);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [supported, setSupported] = useState(initialEnabled ? initialSupported : false);
  const [permission, setPermission] = useState<NotificationPermission>(
    initialEnabled && initialSupported ? Notification.permission : 'default'
  );
  const [subscribed, setSubscribed] = useState(false);
  const [devices, setDevices] = useState(0);
  const [alerts, setAlerts] = useState<UserAlertPrefs>(DEFAULT_ALERTS);
  const [busyAction, setBusyAction] = useState<'subscribe' | 'unsubscribe' | 'test' | 'prefs' | null>(null);

  const configRef = useRef<PushConfigResponse | null>(initialEnabled ? initialPushConfig ?? null : null);
  const endpointRef = useRef<string | null>(null);
  const lastSyncedLangRef = useRef<string>(currentLang);

  const pushBase = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const cleanPath = window.location.pathname
      .replace(/\/(info|usage)\/?$/i, '')
      .replace(/\/+$/, '');
    return `${getBaseUrl()}${cleanPath}/push`;
  }, []);

  const syncStatus = useCallback(async (endpoint: string) => {
    const res = await fetch(`${pushBase}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint }),
    });
    if (!res.ok) return null;
    const statusData = (await res.json()) as UserPushStatus;
    setSubscribed(Boolean(statusData.subscribed));
    setDevices(Number(statusData.devices || 0));
    if (statusData.alerts) {
      setAlerts(statusData.alerts);
    }
    return statusData;
  }, [pushBase]);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const res = await fetch(`${pushBase}/config`, { cache: 'no-store' });
        if (!res.ok) {
          if (active) setEnabled(false);
          return;
        }
        const cfg = (await res.json()) as PushConfigResponse;
        if (!active) return;

        if (!cfg.enabled || !cfg.public_key) {
          setEnabled(false);
          return;
        }

        configRef.current = cfg;
        setEnabled(true);

        if (cfg.manifest_url && typeof document !== 'undefined') {
          const existingManifest = document.querySelector('link[rel="manifest"]');
          if (!existingManifest) {
            const link = document.createElement('link');
            link.rel = 'manifest';
            link.href = cfg.manifest_url;
            document.head.appendChild(link);
          }
        }

        const isSupported =
          typeof window !== 'undefined' &&
          'Notification' in window &&
          'serviceWorker' in navigator &&
          'PushManager' in window;

        setSupported(isSupported);
        if (!isSupported) return;

        setPermission(Notification.permission);

        const reg =
          (cfg.sw_url ? await navigator.serviceWorker.getRegistration(cfg.sw_url) : undefined) ||
          (await navigator.serviceWorker.getRegistration('/'));

        if (reg && active) {
          const sub = await reg.pushManager.getSubscription();
          if (sub?.endpoint && active) {
            endpointRef.current = sub.endpoint;
            await syncStatus(sub.endpoint);
          }
        }
      } catch {
        if (active) setEnabled(false);
      } finally {
        if (active) setLoading(false);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [pushBase, syncStatus]);

  useEffect(() => {
    if (!subscribed || !endpointRef.current || lastSyncedLangRef.current === currentLang) {
      lastSyncedLangRef.current = currentLang;
      return;
    }
    lastSyncedLangRef.current = currentLang;

    fetch(`${pushBase}/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint: endpointRef.current,
        lang: currentLang,
        alerts,
      }),
    }).catch(() => {});
  }, [alerts, currentLang, pushBase, subscribed]);

  const subscribe = useCallback(async () => {
    const cfg = configRef.current;
    if (!cfg?.public_key || !supported) return;

    setBusyAction('subscribe');
    try {
      let perm = Notification.permission;
      if (perm === 'default') {
        perm = await Notification.requestPermission();
      }
      setPermission(perm);
      if (perm !== 'granted') {
        toast.error(t('push.permissionDenied'));
        return;
      }

      const swUrl = cfg.sw_url || `${pushBase}/sw.js`;
      await navigator.serviceWorker.register(swUrl, { scope: '/' });
      const readyReg = await navigator.serviceWorker.ready;

      let sub = await readyReg.pushManager.getSubscription();
      if (!sub) {
        const applicationServerKey = urlBase64ToUint8Array(cfg.public_key);
        sub = await readyReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
        });
      }

      const json = sub.toJSON();
      const res = await fetch(`${pushBase}/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          page_url: window.location.href,
          lang: currentLang,
          keys: {
            p256dh: json.keys?.p256dh || '',
            auth: json.keys?.auth || '',
          },
          alerts,
        }),
      });

      if (!res.ok) {
        toast.error(t('push.actionFailed'));
        return;
      }

      const data = (await res.json()) as UserPushStatus;
      endpointRef.current = sub.endpoint;
      setSubscribed(Boolean(data.subscribed ?? true));
      setDevices(Number(data.devices || 1));
      if (data.alerts) setAlerts(data.alerts);
      toast.success(t('push.subscribedSuccess'));
    } catch {
      toast.error(t('push.actionFailed'));
    } finally {
      setBusyAction(null);
    }
  }, [alerts, currentLang, pushBase, supported, t]);

  const unsubscribe = useCallback(async () => {
    setBusyAction('unsubscribe');
    try {
      const cfg = configRef.current;
      const reg =
        (cfg?.sw_url ? await navigator.serviceWorker.getRegistration(cfg.sw_url) : undefined) ||
        (await navigator.serviceWorker.getRegistration('/'));
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      const endpoint = endpointRef.current || sub?.endpoint;

      if (endpoint) {
        const res = await fetch(`${pushBase}/unsubscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint }),
        });
        if (res.ok) {
          const data = (await res.json()) as UserPushStatus;
          setDevices(Number(data.devices || 0));
        }
      }

      if (sub) {
        await sub.unsubscribe();
      }

      endpointRef.current = null;
      setSubscribed(false);
      toast.success(t('push.unsubscribedSuccess'));
    } catch {
      toast.error(t('push.actionFailed'));
    } finally {
      setBusyAction(null);
    }
  }, [pushBase, t]);

  const toggleAlert = useCallback(async (key: keyof UserAlertPrefs) => {
    const nextAlerts = { ...alerts, [key]: !alerts[key] };
    setAlerts(nextAlerts);

    if (!subscribed || !endpointRef.current) {
      return;
    }

    setBusyAction('prefs');
    try {
      const res = await fetch(`${pushBase}/preferences`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: endpointRef.current,
          lang: currentLang,
          alerts: nextAlerts,
        }),
      });
      if (!res.ok) {
        setAlerts(alerts);
        toast.error(t('push.actionFailed'));
        return;
      }
      const data = (await res.json()) as UserPushStatus;
      if (data.alerts) setAlerts(data.alerts);
      toast.success(t('push.prefsSaved'));
    } catch {
      setAlerts(alerts);
      toast.error(t('push.actionFailed'));
    } finally {
      setBusyAction(null);
    }
  }, [alerts, currentLang, pushBase, subscribed, t]);

  const sendTest = useCallback(async () => {
    if (!endpointRef.current) return;
    setBusyAction('test');
    try {
      const res = await fetch(`${pushBase}/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: endpointRef.current }),
      });
      if (res.status === 429) {
        toast.warning(t('push.testRateLimited'));
        return;
      }
      if (res.status === 410 || res.status === 404) {
        setSubscribed(false);
        endpointRef.current = null;
        toast.error(t('push.actionFailed'));
        return;
      }
      if (!res.ok) {
        toast.error(t('push.actionFailed'));
        return;
      }
      toast.success(t('push.testSent'));
    } catch {
      toast.error(t('push.actionFailed'));
    } finally {
      setBusyAction(null);
    }
  }, [pushBase, t]);

  return {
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
  };
}
