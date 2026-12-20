import { Section } from "@/components/settings-form";
import { ThemeSwitcher } from "@/components/theme-switcher";

/** Settings › Appearance: Light ("Paper & Emerald"), Dark (the brand default) or follow the device. */
export function AppearanceCard() {
  return (
    <Section id="appearance" title="Appearance" description="Light, dark, or match your device. Saved on this browser.">
      <ThemeSwitcher />
    </Section>
  );
}
