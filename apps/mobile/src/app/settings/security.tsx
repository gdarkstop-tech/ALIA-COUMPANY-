import { radii, spacing } from '@ghayarly/tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { authClient } from '@/lib/auth-client';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { Badge, Button, Header, ListRow, LoadingScreen, Notice, Rows, Screen, Section, Text, TextField, useToast } from '@/ui';

/** "Chrome · Android" out of a browser's long signature; null when it says nothing a person would recognise. */
function deviceName(userAgent: string | null | undefined): string | null {
  const ua = userAgent ?? '';
  const app = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /expo|okhttp|CFNetwork/i.test(ua) ? 'Dress My Wound' : null;
  const system = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Darwin/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : null;
  return [app, system].filter(Boolean).join(' · ') || null;
}

export default function Security() {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const me = useMe();
  const session = authClient.useSession();
  const sessions = useQuery({
    queryKey: ['auth-sessions'],
    queryFn: async () => {
      const res = await authClient.listSessions();
      if (res.error) throw new Error(res.error.message);
      return res.data ?? [];
    },
  });
  const revoke = useMutation({
    mutationFn: async (token: string) => {
      const res = await authClient.revokeSession({ token });
      if (res.error) throw new Error(res.error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['auth-sessions'] }),
  });

  const [password, setPassword] = useState('');
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const enable = useMutation({
    mutationFn: async () => {
      const res = await authClient.twoFactor.enable({ password });
      if (res.error) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (data) => {
      setTotpUri(data && 'totpURI' in data ? data.totpURI : null);
      setError(null);
    },
    onError: () => setError(t('errors.invalidCredentials')),
  });
  const verify = useMutation({
    mutationFn: async () => {
      const res = await authClient.twoFactor.verifyTotp({ code });
      if (res.error) throw new Error(res.error.message);
    },
    onSuccess: async () => {
      toast(t('me.twoFactorEnabled'));
      setTotpUri(null);
      await qc.invalidateQueries({ queryKey: ['me'] });
    },
    onError: () => setError(t('errors.invalidOtp')),
  });
  const secret = totpUri ? new URL(totpUri).searchParams.get('secret') : null;

  return (
    <Screen header={<Header back title={t('me.security')} />}>
      <Section title={t('me.twoFactor')}>
        <View style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text variant="callout" weight="semibold">{t('me.twoFactor')}</Text>
            <Badge label={me.data?.user.twoFactorEnabled ? t('me.twoFactorOn') : t('me.twoFactorOff')} tone={me.data?.user.twoFactorEnabled ? 'success' : 'warning'} />
          </View>
          {error ? <Notice tone="danger" body={error} /> : null}
          {!me.data?.user.twoFactorEnabled && !totpUri ? (
            <>
              <TextField label={t('me.confirmPassword')} value={password} onChangeText={setPassword} secureTextEntry ltr />
              <Button label={t('me.twoFactorEnable')} icon="shield" loading={enable.isPending} disabled={!password} onPress={() => enable.mutate()} />
            </>
          ) : null}
          {totpUri ? (
            <>
              <Text variant="footnote" color="textSecondary">{t('me.twoFactorSecret')}</Text>
              <View style={{ backgroundColor: colors.surfaceSunken, borderRadius: radii.md, padding: spacing.lg }}>
                <Text variant="callout" weight="semibold" selectable style={{ letterSpacing: 2, textAlign: 'center' }}>{secret}</Text>
              </View>
              <TextField label={t('auth.otpCode')} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" ltr />
              <Button label={t('auth.verify')} loading={verify.isPending} disabled={code.length !== 6} onPress={() => verify.mutate()} />
            </>
          ) : null}
        </View>
      </Section>
      <Section title={t('me.sessions')}>
        {sessions.isPending ? (
          <LoadingScreen />
        ) : (
          <Rows>
            {(sessions.data ?? []).map((s) => (
              <ListRow
                key={s.id}
                icon={/mobile|android|iphone|expo/i.test(s.userAgent ?? '') ? 'smartphone' : 'monitor'}
                title={deviceName(s.userAgent) ?? t('me.otherDevice')}
                subtitle={formatDate(String(s.createdAt), locale)}
                trailing={s.id === session.data?.session.id ? <Badge label={t('me.currentDevice')} tone="success" /> : <Button label={t('me.revokeSession')} variant="ghost" size="sm" fullWidth={false} onPress={() => revoke.mutate(s.token)} />}
              />
            ))}
          </Rows>
        )}
      </Section>
    </Screen>
  );
}
