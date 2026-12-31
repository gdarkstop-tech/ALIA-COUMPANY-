import type { TranslationKey } from '@ghayarly/i18n';
import { cityName, type Appointment, type AppointmentStatus } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorKey } from '@/lib/api';
import { ltr, money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { Badge, Icon, PressableScale, Steps, Text, type Tone } from '@/ui';

/** Bookings are always shown in Cairo time (where every provider works), whatever the phone's zone. */
const TZ = 'Africa/Cairo';
const tag = (locale: string) => (locale === 'ar' ? 'ar-EG' : 'en-GB');

export const cairoDayKey = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
export const cairoDay = (iso: string, locale: string) => new Intl.DateTimeFormat(tag(locale), { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));
export const cairoShortDay = (iso: string, locale: string) => new Intl.DateTimeFormat(tag(locale), { timeZone: TZ, weekday: 'short', day: 'numeric' }).format(new Date(iso));
export const cairoTime = (iso: string, locale: string) => new Intl.DateTimeFormat(tag(locale), { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

/** "5:00" and "PM" apart, so the hour can be set large. */
export function cairoClock(iso: string, locale: string): { clock: string; period: string } {
  const [clock = '', ...period] = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso)).split(/\s+/);
  return { clock, period: period.join(' ') };
}
export const isTodayInCairo = (iso: string) => cairoDayKey(iso) === cairoDayKey(new Date().toISOString());

/** Whole days from today to the day of `iso`, both in Cairo. */
export const daysFromToday = (iso: string) => Math.round((Date.parse(cairoDayKey(iso)) - Date.parse(cairoDayKey(new Date().toISOString()))) / 864e5);

/** "in 40 minutes" for a visit later today, kept up to date while the screen is open; null for any other. */
export function useStartsIn(iso: string | undefined): string | null {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  if (!iso || !isTodayInCairo(iso)) return null;
  const minutes = Math.ceil((Date.parse(iso) - now) / 60_000);
  if (minutes <= 0) return null;
  return minutes < 90 ? t('provider.inMinutes', { count: minutes }) : t('provider.inHours', { count: Math.round(minutes / 60) });
}

export const counterpartName = (a: Appointment, locale: string) => (a.viewerRole === 'PROVIDER' ? a.patient.displayName : locale === 'ar' ? a.provider.displayNameAr : a.provider.displayNameEn);
/** "Clinic visit" or, for a home visit, the nursing service itself. */
export function useVisitTitle() {
  const { t, locale } = useI18n();
  return (a: Appointment) => (a.service ? (locale === 'ar' ? a.service.nameAr : a.service.nameEn) : t(`booking.kind_${a.kind}`));
}

export const STATUS_TONE: Record<AppointmentStatus, Tone> = {
  REQUESTED: 'warning',
  CONFIRMED: 'success',
  IN_PROGRESS: 'info',
  COMPLETED: 'primary',
  DECLINED: 'neutral',
  CANCELLED: 'neutral',
  EXPIRED: 'neutral',
  NO_SHOW: 'danger',
  VISIT_FAILED: 'danger',
};

const BOOKING_ERRORS = new Set(['SLOT_TAKEN', 'SLOT_NOT_AVAILABLE', 'AREA_NOT_SERVED', 'OUTSIDE_PROVIDER_AREA', 'CLINICAL_AUTHORIZATION_REQUIRED', 'REASON_REQUIRED', 'INVALID_PHONE', 'FEATURE_DISABLED', 'BOOKING_RESTRICTED', 'VISIT_NOT_PAID', 'VISIT_NOT_PAYABLE', 'ALREADY_PAID', 'PAYMENT_NOT_CONFIGURED', 'PAYMENT_PROVIDER_UNAVAILABLE']);

/** Booking refusals come back as stable codes; show the specific reason when we have one. */
export function bookingErrorKey(err: unknown): TranslationKey {
  if (err instanceof ApiError && BOOKING_ERRORS.has(err.code)) return `booking.err_${err.code}` as TranslationKey;
  return errorKey(err);
}

/** Accepted, and the card payment has not arrived yet. */
export const awaitsCard = (a: Appointment) => a.status === 'CONFIRMED' && a.pricePiasters > 0 && !a.payment.paid;

const MONEY_EVENTS = new Set(['PAID', 'PAYMENT_FAILED', 'UNPAID', 'REFUND_REQUESTED', 'REFUNDED', 'REFUND_FAILED']);

/** One booking in a list of hairline rows (`Rows`): when, who, what. */
export function AppointmentRow({ a, onPress, testID }: { a: Appointment; onPress: () => void; testID?: string }) {
  const { t, locale } = useI18n();
  const title = useVisitTitle();
  const { clock, period } = cairoClock(a.startsAt, locale);
  const name = counterpartName(a, locale);
  return (
    <PressableScale testID={testID} accessibilityRole="button" accessibilityLabel={`${name}, ${cairoDay(a.startsAt, locale)} ${cairoTime(a.startsAt, locale)}, ${t(`booking.status_${a.status}`)}`} onPress={onPress} scaleTo={0.99} style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center', paddingVertical: spacing.lg }}>
      <View style={{ width: 78 }}>
        <Text variant="title3" tabular>
          {clock}
          <Text variant="caption" color="textTertiary"> {period}</Text>
        </Text>
        <Text variant="caption" color="textTertiary">{cairoShortDay(a.startsAt, locale)}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="body" weight="semibold" numberOfLines={1}>{name}</Text>
        <Text variant="footnote" color="textTertiary" numberOfLines={1}>{title(a)}</Text>
      </View>
      {a.status === 'CONFIRMED' ? awaitsCard(a) ? <Badge label={t(a.viewerRole === 'PROVIDER' ? 'booking.awaitsCard' : 'booking.payToKeep')} tone="warning" /> : null : <Badge label={t(`booking.status_${a.status}`)} tone={STATUS_TONE[a.status]} />}
      <Icon name="chevron-right" size={18} color="textTertiary" />
    </PressableScale>
  );
}

export function AppointmentFacts({ a }: { a: Appointment }) {
  const { t, locale } = useI18n();
  const rows: [string, string, string][] = [
    ['calendar', t('booking.when'), `${cairoDay(a.startsAt, locale)} · ${cairoTime(a.startsAt, locale)}`],
    ['stethoscope', t('booking.chooseType'), t(`booking.kind_${a.kind}`) + (a.service ? ` · ${locale === 'ar' ? a.service.nameAr : a.service.nameEn}` : '')],
    ['user', t(a.viewerRole === 'PROVIDER' ? 'booking.patient' : 'booking.whoFor'), a.patient.displayName],
    ['credit-card', t('booking.price'), [a.serviceFeePiasters ? t('booking.withFee', { price: money(a.pricePiasters, locale), fee: money(a.serviceFeePiasters, locale) }) : money(a.pricePiasters, locale), a.pricePiasters > 0 && (a.payment.paid || a.status === 'CONFIRMED') ? t(`orders.pay_${a.payment.status}`) : null].filter(Boolean).join(' · ')],
    ['hash', t('booking.reference'), ltr(a.reference)],
  ];
  const clinic = locale === 'ar' ? (a.clinicAddressAr ?? a.clinicAddressEn) : (a.clinicAddressEn ?? a.clinicAddressAr);
  if (clinic) rows.push(['map-pin', t('booking.clinicAddress'), clinic]);
  if (a.visit) {
    const where = [a.visit.address, a.visit.district, cityName(a.visit.city, locale), t(`governorate.${a.visit.governorate}` as TranslationKey)].filter(Boolean).join('، ');
    rows.push(['house', t('booking.visitAddress'), where]);
    if (a.visit.contactPhone) rows.push(['phone', t('booking.contactPhone'), ltr(a.visit.contactPhone)]);
  }
  return (
    <View>
      <View style={{ gap: spacing.md }}>
        {rows.map(([icon, label, value]) => (
          <View key={label} style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' }}>
            <Icon name={icon as 'calendar'} size={20} color="textTertiary" alive />
            <View style={{ flex: 1 }}>
              <Text variant="caption" color="textTertiary">{label}</Text>
              <Text variant="callout">{value}</Text>
            </View>
          </View>
        ))}
        {a.visit && !a.visit.address && a.viewerRole === 'PROVIDER' ? <Text variant="footnote" color="textSecondary">{t('booking.addressAfterAccept')}</Text> : null}
        {a.status === 'REQUESTED' && a.pricePiasters > 0 && !a.payment.paid ? <Text variant="footnote" color="textSecondary">{t(a.viewerRole === 'PROVIDER' ? 'booking.payByCardProvider' : 'booking.payByCard')}</Text> : null}
      </View>
    </View>
  );
}

export function AppointmentHistory({ a }: { a: Appointment }) {
  const { t, locale } = useI18n();
  if (!a.events?.length) return null;
  return (
    <Steps>
        {a.events.map((e, i) => (
          <View key={`${e.at}-${i}`} style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Text variant="footnote" color="textTertiary" style={{ minWidth: 92 }}>{`${cairoShortDay(e.at, locale)} ${cairoTime(e.at, locale)}`}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="footnote" weight="medium">{MONEY_EVENTS.has(e.event) ? t(`booking.ev_${e.event}` as TranslationKey) : `${t(`booking.status_${e.toStatus}`)} · ${t(`booking.by_${e.actorRole}`)}`}</Text>
              {e.newStartsAt && e.event === 'RESCHEDULED' ? <Text variant="caption" color="textSecondary">{`${cairoDay(e.newStartsAt, locale)} ${cairoTime(e.newStartsAt, locale)}`}</Text> : null}
              {e.note ? <Text variant="caption" color="textSecondary">{e.note}</Text> : null}
            </View>
          </View>
        ))}
    </Steps>
  );
}
