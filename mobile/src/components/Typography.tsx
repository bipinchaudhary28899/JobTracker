// Text and TextInput that render in Inter Tight. The family is picked from fontWeight
// (Android can't synthesise weights for a custom font), and headings get tight tracking.
import type { ComponentProps } from "react";
import { StyleSheet, Text as RNText, TextInput as RNTextInput, type TextProps, type TextStyle } from "react-native";
import { F } from "../theme";

function family(style: TextProps["style"]): TextStyle {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  if (flat.fontFamily) return {};
  const w = String(flat.fontWeight ?? "400");
  const bold = w === "bold" || Number(w) >= 700;
  const fontFamily = bold ? F.bold : Number(w) >= 600 ? F.semibold : Number(w) >= 500 ? F.medium : F.regular;
  const size = flat.fontSize ?? 14;
  return {
    fontFamily,
    fontWeight: "normal",
    ...(bold && size >= 18 && flat.letterSpacing === undefined ? { letterSpacing: -0.02 * size } : null),
  };
}

// React 19: `ref` is an ordinary prop, so it passes straight through.
// Large accessibility font sizes still apply, but capped so dense layouts don't break.
export function Text({ style, maxFontSizeMultiplier = 1.35, ...props }: ComponentProps<typeof RNText>) {
  return <RNText {...props} maxFontSizeMultiplier={maxFontSizeMultiplier} style={[style, family(style)]} />;
}

export function TextInput({ style, maxFontSizeMultiplier = 1.35, ...props }: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput {...props} maxFontSizeMultiplier={maxFontSizeMultiplier} style={[style, family(style)]} />;
}
