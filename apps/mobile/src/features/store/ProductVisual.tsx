import { COMMERCE_BRAND } from '@ghayarly/shared';
import { radii } from '@ghayarly/tokens';
import { Image, View } from 'react-native';
import { API_URL } from '@/lib/config';
import { useI18n } from '@/providers/i18n';
import { Badge, Icon, TetraSolLogo, Text, Weave } from '@/ui';

export const productImageUri = (imageId: string) => `${API_URL}/v1/store/images/${imageId}`;

/**
 * Product picture: the brand-supplied image when one has been uploaded and the product is on sale,
 * otherwise a piece of gauze carrying the brand's official logo — never something that looks like a
 * real packaging shot.
 */
export function ProductVisual({ height = 120, maxWidth, radius = radii.lg, demo, imageId, alt, brand = COMMERCE_BRAND }: { height?: number; maxWidth?: number; radius?: number; demo?: boolean; imageId?: string | null; alt?: string; brand?: string }) {
  const { t } = useI18n();
  return (
    <View style={{ width: '100%', maxWidth, alignSelf: 'center', height, borderRadius: radius, alignItems: 'center', justifyContent: 'center', gap: 6, overflow: 'hidden' }}>
      {imageId ? (
        <Image source={{ uri: productImageUri(imageId) }} accessibilityLabel={alt} accessible={Boolean(alt)} resizeMode="cover" style={{ position: 'absolute', top: 0, start: 0, end: 0, bottom: 0, width: '100%', height: '100%' }} />
      ) : (
        <>
          <Weave />
          {brand === COMMERCE_BRAND ? (
            <TetraSolLogo height={Math.round(Math.min(height * 0.2, 44))} testID="product-visual-logo" style={{ alignSelf: 'center' }} />
          ) : (
            <>
              <Icon name="bandage" size={height * 0.28} color="primary" />
              <Text variant="caption" weight="bold" color="textSecondary">{brand}</Text>
            </>
          )}
        </>
      )}
      {demo ? (
        <View style={{ position: 'absolute', bottom: 10, start: 10 }}>
          <Badge label={t('app.demoBadge')} tone="demo" />
        </View>
      ) : null}
    </View>
  );
}
