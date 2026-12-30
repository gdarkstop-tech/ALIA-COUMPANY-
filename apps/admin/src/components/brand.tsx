'use client';
import { COMMERCE_BRAND } from '@ghayarly/shared';
import { brandConfig, iconPaths, type IconGlyph } from '@ghayarly/tokens';
import { useI18n } from './Providers';

/**
 * The official TetraSol logo (supplied file; scripts/brand/prepare-supplied-assets.py only removes
 * its white backdrop). `full` carries the tagline and is for large placements only. On dark
 * surfaces it sits on a light plate (globals.css).
 */
export function TetraSolLogo({ height = 24, variant = 'wordmark', testId }: { height?: number; variant?: 'full' | 'wordmark'; testId?: string }) {
  return (
    <span className="tetrasol-logo" data-testid={testId}>
      <img src={variant === 'full' ? file('tetrasol-logo.png') : file('tetrasol-wordmark.png')} alt="TetraSol" style={{ height }} />
    </span>
  );
}

/** A file of public/. Next adds the base path to links and scripts, not to plain images. */
const file = (name: string) => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/brand/${name}`;

/** The app's own outline icons (packages/tokens/src/icons.ts). Decorative: the label is next to it. */
export function Icon({ name, size = 20 }: { name: IconGlyph; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={(1.5 * 24) / size} strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0 }}>
      <path d={iconPaths[name]} />
    </svg>
  );
}

/** A brand name: the official logo when one is supplied (TetraSol), otherwise the plain name. */
export function BrandName({ brand, height = 18 }: { brand: string; height?: number }) {
  return brand === COMMERCE_BRAND ? <TetraSolLogo height={height} /> : <>{brand}</>;
}

/** The orange swirl loader, with its label for screen readers and sighted users. */
export function BrandLoader({ size = 48, label }: { size?: number; label?: string }) {
  const { t } = useI18n();
  const text = label ?? t('common.loading');
  return (
    <div className="brand-loader" role="status" aria-live="polite" data-testid="brand-loader">
      <img src={file('loader-swirl.png')} alt="" width={size} height={size} />
      <span>{text}</span>
    </div>
  );
}

/**
 * The name غير لي with Dress My Wound on its gauze (vector files from scripts/brand/generate-assets.mts). `onNavy`: on the
 * menu, which is navy in both colour schemes. Otherwise it sits on the page and its lettering follows the scheme. The
 * subtitle under it is live text and is used in this console only.
 */
export function BrandLockup({ width = 200, onNavy = false, testId }: { width?: number; onNavy?: boolean; testId?: string }) {
  const { t } = useI18n();
  const name = `${brandConfig.product.nameEn} | ${brandConfig.product.nameAr}`;
  return (
    <div className="brand-lockup" data-testid={testId}>
      <picture>
        {onNavy ? null : <source srcSet={file('name-inverse.svg')} media="(prefers-color-scheme: dark)" />}
        <img src={onNavy ? file('name-inverse.svg') : file('name.svg')} alt={name} width={width} />
      </picture>
      <div className="brand-subtitle">{t('admin.consoleSubtitle')}</div>
    </div>
  );
}
