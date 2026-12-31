import { layout, radii, spacing } from '@ghayarly/tokens';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { useBottomInset } from './bottomInset';
import { Icon } from './Icon';
import { Text } from './Text';

/** Bottom sheet built on the platform Modal (accessible, works on iOS/Android/web). */
export function Sheet({ visible, onClose, title, children, testID }: { visible: boolean; onClose: () => void; title?: string; children: ReactNode; testID?: string }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const bottom = useBottomInset();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }}>
        {/* A sheet with a title has its own closing button; the shade is then only for a finger or a mouse. */}
        <Pressable {...(title ? { 'aria-hidden': true, focusable: false } : { accessibilityRole: 'button', accessibilityLabel: t('common.close') })} onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
        <View
          testID={testID}
          accessibilityViewIsModal
          style={{
            maxHeight: '85%',
            backgroundColor: colors.backgroundElevated,
            borderTopLeftRadius: radii.xxl,
            borderTopRightRadius: radii.xxl,
            paddingBottom: Math.max(bottom, spacing.lg),
          }}
        >
          {/* flexShrink lets the content scroll inside the 85 % cap instead of overflowing past the screen. */}
          <View style={{ width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center', flexShrink: 1 }}>
            <View style={{ alignItems: 'center', paddingTop: spacing.sm }}>
              <View style={{ width: 44, height: 3, backgroundColor: colors.brass, opacity: 0.7 }} />
            </View>
            {title ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xl, paddingTop: spacing.md }}>
                <Text variant="title3">{title}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={onClose} hitSlop={12} testID="sheet-close">
                  <Icon name="x" size={22} color="textSecondary" />
                </Pressable>
              </View>
            ) : null}
            <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
