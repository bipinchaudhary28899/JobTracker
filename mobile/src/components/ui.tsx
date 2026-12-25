import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { addDays, C, ink, relDay, statusMeta, themed } from "../theme";
import { BrandIcon, type IconName } from "./BrandIcon";
import { Text, TextInput } from "./Typography";

type Style = StyleProp<ViewStyle>;

export function Card({ children, style }: { children: React.ReactNode; style?: Style }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function H1({ children }: { children: React.ReactNode }) {
  return <Text style={s.h1} accessibilityRole="header">{children}</Text>;
}

export function Muted({ children, style, numberOfLines }: { children: React.ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  return <Text style={[s.muted, style]} numberOfLines={numberOfLines}>{children}</Text>;
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={s.sectionRow}>
      <Text style={s.section} accessibilityRole="header">{children}</Text>
      {right}
    </View>
  );
}

/** Large title + subtitle + optional right-side action, used at the top of tab screens. */
export function ScreenHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <View style={s.header}>
      <View style={{ flex: 1, gap: 2 }}>
        <H1>{title}</H1>
        {subtitle ? <Muted>{subtitle}</Muted> : null}
      </View>
      {right}
    </View>
  );
}

export function Button({
  title, onPress, variant = "primary", loading, disabled, style, icon, small,
}: {
  title: string; onPress: () => void; variant?: "primary" | "outline" | "ghost" | "danger" | "dangerOutline";
  loading?: boolean; disabled?: boolean; style?: Style; icon?: IconName; small?: boolean;
}) {
  const bg = variant === "primary" ? C.primary : variant === "danger" ? C.danger : "transparent";
  const fg =
    variant === "primary" ? C.primaryText : variant === "danger" ? "#fff" : variant === "dangerOutline" ? C.danger : C.text;
  const border = variant === "outline" ? C.inputBorder : variant === "dangerOutline" ? "rgba(255,90,95,0.4)" : "transparent";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      // Without a label, Android keeps announcing "busy" after loading ends.
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      style={({ pressed }) => [
        s.btn,
        small && s.btnSmall,
        { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.45 : pressed ? 0.82 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {icon ? <BrandIcon name={icon} size={small ? 16 : 18} color={fg} dot={variant === "primary" ? C.primaryText : "transparent"} /> : null}
          {/* Always one line: on narrow phones or with large text, the label shrinks to fit instead of being cut. */}
          <Text numberOfLines={1} adjustsFontSizeToFit style={[s.btnText, small && { fontSize: 13 }, { color: fg, flexShrink: 1 }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** Round icon button (header actions). */
export function IconButton({
  icon, onPress, label, badge, tone = "default",
}: { icon: IconName; onPress: () => void; label: string; badge?: number; tone?: "default" | "primary" }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} new` : label}
      hitSlop={6}
      style={({ pressed }) => [s.iconBtn, tone === "primary" && { backgroundColor: C.primary, borderColor: C.primary }, pressed && { opacity: 0.75 }]}
    >
      <BrandIcon name={icon} size={20} color={tone === "primary" ? C.primaryText : C.text} dot="transparent" />
      {badge ? (
        <View style={s.badgeCount}>
          <Text style={s.badgeCountText}>{badge > 9 ? "9+" : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function Field({ label, error, hint, ...props }: TextInputProps & { label: string; error?: string; hint?: string; ref?: React.ComponentProps<typeof TextInput>["ref"] }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        placeholderTextColor={C.faint}
        accessibilityLabel={label}
        {...props}
        onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
        style={[s.input, focused && s.inputFocus, error ? s.inputError : null, props.multiline && s.multiline, props.style]}
      />
      {error ? <Text style={s.error}>{error}</Text> : hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

/** Password input with a show/hide (eye) toggle. */
export function PasswordField({ label, error, ...props }: TextInputProps & { label: string; error?: string }) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <View style={{ justifyContent: "center" }}>
        <TextInput
          placeholderTextColor={C.faint}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={label}
          {...props}
          onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
          style={[s.input, { paddingRight: 48 }, focused && s.inputFocus, error ? s.inputError : null]}
        />
        <Pressable
          onPress={() => setVisible((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={visible ? "Hide password" : "Show password"}
          hitSlop={8}
          style={s.eye}
        >
          <EyeIcon open={!visible} />
        </Pressable>
      </View>
      {error ? <Text style={s.error}>{error}</Text> : null}
    </View>
  );
}

/** Eye (show) / eye-with-slash (hide), drawn in the product-icon stroke style. */
function EyeIcon({ open }: { open: boolean }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      <Path d="M2 12C4.5 7.5 8 5.5 12 5.5S19.5 7.5 22 12C19.5 16.5 16 18.5 12 18.5S4.5 16.5 2 12Z" fill="none" stroke={C.muted} strokeWidth={2} />
      <Circle cx={12} cy={12} r={3} fill={open ? C.primary : C.muted} />
      {open ? null : <Path d="M4 20L20 4" stroke={C.muted} strokeWidth={2} />}
    </Svg>
  );
}

export function Chip({ label, active, onPress, color }: { label: string; active?: boolean; onPress?: () => void; color?: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={({ pressed }) => [s.chip, active && { backgroundColor: C.text, borderColor: C.text }, pressed && !active && { backgroundColor: C.surface }]}
    >
      {color ? <View style={[s.dot, { backgroundColor: color }]} /> : null}
      <Text style={[s.chipText, active && { color: C.bg, fontWeight: "600" }]}>{label}</Text>
    </Pressable>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const m = statusMeta(status);
  return (
    <View style={[s.badge, { borderColor: m.color + "55", backgroundColor: m.color + "1f" }]}>
      <View style={[s.dot, { backgroundColor: m.color }]} />
      <Text style={{ color: ink(m.color), fontSize: 11, fontWeight: "600" }} numberOfLines={1}>{m.label}</Text>
    </View>
  );
}

/** On/off switch in brand colours. */
export function Toggle({ value, onChange, label, sub, disabled }: { value: boolean; onChange: (v: boolean) => void; label: string; sub?: string; disabled?: boolean }) {
  const x = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(x, { toValue: value ? 1 : 0, duration: 160, useNativeDriver: false }).start();
  }, [value, x]);
  return (
    <Pressable
      onPress={() => !disabled && onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={label}
      style={[s.toggleRow, disabled && { opacity: 0.45 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: C.text, fontSize: 15 }}>{label}</Text>
        {sub ? <Muted style={{ fontSize: 12 }}>{sub}</Muted> : null}
      </View>
      <Animated.View
        style={[s.track, { backgroundColor: x.interpolate({ inputRange: [0, 1], outputRange: [C.surface2, C.primary] }) }]}
      >
        <Animated.View
          style={[s.knob, {
            backgroundColor: value ? C.primaryText : C.muted,
            transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [2, 20] }) }],
          }]}
        />
      </Animated.View>
    </Pressable>
  );
}

/** ‹ Today › stepper with quick picks (day offsets from today); never goes past `max`. */
export function DateStepper({
  value, onChange, today, max, quick = [0, -1, -2],
}: { value: string; onChange: (d: string) => void; today: string; max?: string; quick?: number[] }) {
  const limit = max ?? today;
  return (
    <View style={{ gap: 8 }}>
      <View style={s.stepper}>
        <Pressable onPress={() => onChange(addDays(value, -1))} accessibilityLabel="Previous day" hitSlop={8} style={s.stepBtn}>
          <View style={{ transform: [{ rotate: "180deg" }] }}><BrandIcon name="chevron" size={18} color={C.text} dot="transparent" /></View>
        </Pressable>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text style={{ color: C.text, fontWeight: "600", fontSize: 15 }}>{relDay(value, today)}</Text>
          <Muted style={{ fontSize: 11 }}>
            {new Date(value + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}
          </Muted>
        </View>
        <Pressable
          onPress={() => value < limit && onChange(addDays(value, 1))}
          disabled={value >= limit}
          accessibilityLabel="Next day"
          hitSlop={8}
          style={[s.stepBtn, value >= limit && { opacity: 0.3 }]}
        >
          <BrandIcon name="chevron" size={18} color={C.text} dot="transparent" />
        </Pressable>
      </View>
      {quick.length ? <View style={{ flexDirection: "row", gap: 8 }}>
        {quick.map((n) => {
          const d = addDays(today, n);
          return <Chip key={n} label={relDay(d, today)} active={value === d} onPress={() => onChange(d)} />;
        })}
      </View> : null}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  // The animated JobTracker mark (components/JtLoader), centred like the web loader.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { JtLoader } = require("./JtLoader") as typeof import("./JtLoader");
  return <View style={s.center}><JtLoader size={56} label={label ?? null} /></View>;
}

/** Full-area error with a retry button (first load failed). */
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <View style={s.center}>
      <View style={s.stateIcon}><BrandIcon name="globe" size={28} color={C.muted} dot={C.danger} /></View>
      <Text style={s.stateTitle}>Couldn't load this</Text>
      <Muted style={{ textAlign: "center", maxWidth: 300 }}>{message}</Muted>
      <Button
        title="Try again"
        variant="outline"
        loading={busy}
        onPress={async () => { setBusy(true); try { await onRetry(); } finally { setBusy(false); } }}
        style={{ marginTop: 16, minWidth: 160 }}
      />
    </View>
  );
}

export function EmptyState({
  icon, title, text, action,
}: { icon: IconName; title: string; text?: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={s.empty}>
      <View style={s.stateIcon}><BrandIcon name={icon} size={28} color={C.muted} /></View>
      <Text style={s.stateTitle}>{title}</Text>
      {text ? <Muted style={{ textAlign: "center", maxWidth: 280 }}>{text}</Muted> : null}
      {action ? <Button title={action.label} onPress={action.onPress} small style={{ marginTop: 14 }} /> : null}
    </View>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return <Text style={s.errorBox} accessibilityLiveRegion="polite">{message}</Text>;
}

/** Scrollable form body that stays clear of the keyboard (edge-to-edge Android needs padding mode). */
export function FormScroll({ children, contentStyle }: { children: React.ReactNode; contentStyle?: Style }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: C.bg }} keyboardVerticalOffset={64}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[{ padding: 16, gap: 16, paddingBottom: insets.bottom + 32 }, contentStyle]}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Bottom sheet built on Modal, with a grab handle and safe-area padding. */
export function Sheet({
  visible, onClose, title, children,
}: { visible: boolean; onClose: () => void; title?: string; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      {/* The Modal is its own window, so it needs its own keyboard handling to keep inputs visible. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable style={[s.backdrop, { paddingTop: insets.top + 8 }]} onPress={onClose} accessibilityLabel="Close">
          <Pressable style={[s.sheet, { paddingBottom: insets.bottom + 20 }]} onPress={() => {}}>
            <View style={s.handle} />
            {title ? <Text style={{ color: C.text, fontSize: 17, fontWeight: "700", marginBottom: 10 }}>{title}</Text> : null}
            {children}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---- Toasts
type ToastKind = "success" | "error" | "info";
const ToastCtx = createContext<(message: string, kind?: ToastKind) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<{ message: string; kind: ToastKind; id: number } | null>(null);
  const y = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((message: string, kind: ToastKind = "success") => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ message, kind, id: Date.now() });
    y.setValue(0);
    Animated.spring(y, { toValue: 1, useNativeDriver: true, damping: 16, stiffness: 200 }).start();
    timer.current = setTimeout(() => {
      Animated.timing(y, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => setToast(null));
    }, kind === "error" ? 4200 : 2600);
  }, [y]);

  const color = toast?.kind === "error" ? C.danger : toast?.kind === "info" ? C.info : C.primary;
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[s.toast, {
            top: insets.top + 8,
            opacity: y,
            transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }],
          }]}
        >
          <View style={[s.toastDot, { backgroundColor: color }]} />
          <Text style={{ color: C.text, flex: 1, fontSize: 14 }}>{toast.message}</Text>
        </Animated.View>
      ) : null}
    </ToastCtx.Provider>
  );
}

export const s = themed(() => ({
  card: { backgroundColor: C.surface, borderColor: C.border, borderWidth: 1, borderRadius: 16, padding: 14 },
  h1: { color: C.text, fontSize: 26, fontWeight: "700" },
  muted: { color: C.muted, fontSize: 13 },
  section: { color: C.text, fontSize: 15, fontWeight: "700" },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 6 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10 },
  btn: { height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 18, borderWidth: 1 },
  btnSmall: { height: 36, borderRadius: 10, paddingHorizontal: 14 },
  btnText: { fontSize: 15, fontWeight: "600" },
  iconBtn: {
    width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center",
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
  },
  /** Held by its bottom edge: with large text it grows upwards, so the count is never cut and the icon stays visible. */
  badgeCount: {
    position: "absolute", bottom: 24, right: -2, minWidth: 18, minHeight: 18, borderRadius: 12, paddingHorizontal: 4,
    backgroundColor: C.primary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: C.bg,
  },
  badgeCountText: { color: C.primaryText, fontSize: 10, fontWeight: "700", includeFontPadding: false },
  label: { color: C.muted, fontSize: 12, fontWeight: "500" },
  hint: { color: C.faint, fontSize: 12 },
  input: {
    minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: C.inputBorder, paddingHorizontal: 14,
    color: C.text, backgroundColor: C.surface, fontSize: 15,
  },
  inputFocus: { borderColor: "rgba(43,255,136,0.6)" },
  inputError: { borderColor: "rgba(255,90,95,0.6)" },
  multiline: { minHeight: 96, paddingTop: 12, textAlignVertical: "top" },
  error: { color: C.danger, fontSize: 12 },
  eye: { position: "absolute", right: 10, paddingHorizontal: 4, paddingVertical: 6 },
  errorBox: {
    color: C.danger, backgroundColor: "rgba(255,90,95,0.1)", borderColor: "rgba(255,90,95,0.3)", borderWidth: 1,
    borderRadius: 12, padding: 12, fontSize: 13, overflow: "hidden",
  },
  chip: {
    flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: C.border, borderRadius: 999,
    paddingHorizontal: 12, paddingVertical: 7,
  },
  chipText: { color: C.muted, fontSize: 13 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  badge: {
    flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1, borderRadius: 999, paddingHorizontal: 8,
    paddingVertical: 3, flexShrink: 0,
  },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  track: { width: 44, height: 26, borderRadius: 13, justifyContent: "center" },
  knob: { width: 22, height: 22, borderRadius: 11 },
  stepper: {
    flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surface, borderRadius: 12, borderWidth: 1,
    borderColor: C.inputBorder, paddingHorizontal: 6, paddingVertical: 8,
  },
  stepBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.bg, padding: 24, gap: 6 },
  empty: { alignItems: "center", paddingVertical: 48, paddingHorizontal: 24, gap: 6 },
  stateIcon: {
    width: 60, height: 60, borderRadius: 18, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    alignItems: "center", justifyContent: "center", marginBottom: 8,
  },
  stateTitle: { color: C.text, fontSize: 17, fontWeight: "700" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: {
    flexShrink: 1, // a tall form scrolls inside the space above the keyboard
    backgroundColor: C.sheet, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingTop: 10,
    borderColor: C.border, borderWidth: 1,
  },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: C.inputBorder, marginBottom: 14 },
  toast: {
    position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: C.toast, borderColor: C.border, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14,
    paddingVertical: 12, elevation: 12, shadowColor: "#000", shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
  },
  toastDot: { width: 8, height: 8, borderRadius: 4 },
}));
