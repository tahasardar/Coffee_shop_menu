"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  Check,
  Laptop,
  Moon,
  Palette,
  Save,
  Sparkles,
  Sun,
} from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { useAdminEditor } from "@/components/admin/editor-context";
import { useLocale } from "@/lib/i18n/context";
import {
  Badge,
  Button,
  Callout,
  Field,
  PageHeader,
  Panel,
  PanelHeader,
  SegmentedControl,
} from "@/components/admin/ui";

const appearanceSchema = z.object({
  preset: z.enum([
    "modern-coffee",
    "elegant-restaurant",
    "colorful-cafe",
  ]),
  primaryColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Use a six-digit hex color."),
  accentColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Use a six-digit hex color."),
  appearance: z.enum(["light", "dark", "system"]),
});

type AppearanceValues = z.infer<typeof appearanceSchema>;

const themes: Array<{
  value: AppearanceValues["preset"];
  name: string;
  description: string;
  colors: {
    bg: string;
    surface: string;
    primary: string;
    accent: string;
    muted: string;
  };
}> = [
  {
    value: "modern-coffee",
    name: "Modern Coffee",
    description: "Warm, relaxed, crafted",
    colors: {
      bg: "#f6f1e9",
      surface: "#fffdf8",
      primary: "#6f4e37",
      accent: "#d6a85f",
      muted: "#d8cfc1",
    },
  },
  {
    value: "elegant-restaurant",
    name: "Elegant Restaurant",
    description: "Refined, minimal, editorial",
    colors: {
      bg: "#efefec",
      surface: "#ffffff",
      primary: "#1e2923",
      accent: "#b39561",
      muted: "#d7d8d4",
    },
  },
  {
    value: "colorful-cafe",
    name: "Colorful Café",
    description: "Bright, friendly, playful",
    colors: {
      bg: "#fff3e8",
      surface: "#ffffff",
      primary: "#d45252",
      accent: "#5aa89a",
      muted: "#f0cfbf",
    },
  },
];

function ColorField({
  label,
  value,
  error,
  onChange,
}: {
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} error={error}>
      <div className="admin-color-input">
        <input
          type="color"
          value={/^#[0-9A-Fa-f]{6}$/.test(value) ? value : "#000000"}
          aria-label={`Choose ${label.toLowerCase()}`}
          onChange={(event) => onChange(event.target.value)}
        />
        <input
          type="text"
          value={value}
          maxLength={7}
          aria-label={`${label} hex value`}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </Field>
  );
}

export default function AppearancePage() {
  const { draft, updateDraft } = useAdminEditor();
  const { t, locale: uiLocale } = useLocale();
  const theme = draft.business.theme;
  // Content follows the interface language, so the field you see is the
  // translation you are editing.
  const locale = uiLocale;
  const businessName =
    draft.business.name[locale] || Object.values(draft.business.name)[0] || "Your café";
  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors, isDirty },
  } = useForm<AppearanceValues>({
    resolver: zodResolver(appearanceSchema),
    defaultValues: theme,
  });
  const watchedValues = useWatch({ control });
  const values: AppearanceValues = {
    preset: watchedValues.preset ?? theme.preset,
    primaryColor: watchedValues.primaryColor ?? theme.primaryColor,
    accentColor: watchedValues.accentColor ?? theme.accentColor,
    appearance: watchedValues.appearance ?? theme.appearance,
  };
  const activeTheme = themes.find((preset) => preset.value === values.preset)!;

  const saveAppearance = handleSubmit((nextTheme) => {
    updateDraft((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      business: {
        ...current.business,
        theme: nextTheme,
      },
    }));
  });

  return (
    <>
      <PageHeader
        eyebrow={t("appearance", "eyebrow")}
        title={t("appearance", "title")}
        description={t("appearance", "description")}
        actions={
          <Button onClick={() => void saveAppearance()} disabled={!isDirty}>
            <Save size={16} />
            {t("appearance", "save")}
          </Button>
        }
      />

      <form onSubmit={saveAppearance}>
        <div className="admin-two-column">
          <div className="admin-section-stack">
            <Panel>
              <PanelHeader
                title={t("appearance", "themePreset")}
                description={t("appearance", "themePresetDesc")}
                action={<Badge tone="brand">3 presets</Badge>}
              />
              <div className="admin-theme-grid">
                {themes.map((preset) => {
                  const active = values.preset === preset.value;
                  return (
                    <button
                      type="button"
                      className={`admin-theme-card ${active ? "is-active" : ""}`}
                      key={preset.value}
                      aria-pressed={active}
                      onClick={() =>
                        setValue("preset", preset.value, {
                          shouldDirty: true,
                          shouldValidate: true,
                        })
                      }
                    >
                      <span
                        className="admin-theme-card__preview"
                        style={
                          {
                            "--theme-bg": preset.colors.bg,
                            "--theme-surface": preset.colors.surface,
                            "--theme-primary": preset.colors.primary,
                            "--theme-accent": preset.colors.accent,
                            "--theme-muted": preset.colors.muted,
                          } as React.CSSProperties
                        }
                      />
                      <span className="admin-theme-card__copy">
                        <span>
                          <strong>{preset.name}</strong>
                          <small>{preset.description}</small>
                        </span>
                        {active ? (
                          <span className="admin-theme-check">
                            <Check size={13} />
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                title={t("appearance", "brandColors")}
                description={t("appearance", "brandColorsDesc")}
              />
              <div className="admin-form-grid">
                <ColorField
                  label={t("appearance", "primaryColor")}
                  value={values.primaryColor}
                  error={errors.primaryColor?.message}
                  onChange={(value) =>
                    setValue("primaryColor", value, {
                      shouldDirty: true,
                      shouldValidate: true,
                    })
                  }
                />
                <ColorField
                  label={t("appearance", "accentColor")}
                  value={values.accentColor}
                  error={errors.accentColor?.message}
                  onChange={(value) =>
                    setValue("accentColor", value, {
                      shouldDirty: true,
                      shouldValidate: true,
                    })
                  }
                />
              </div>
              <hr className="admin-divider" />
              <div className="admin-palette-strip">
                <span style={{ background: values.primaryColor }} />
                <span style={{ background: values.accentColor }} />
                <span
                  style={{
                    background: activeTheme.colors.bg,
                    border: "1px solid #e3e3df",
                  }}
                />
                <span style={{ background: activeTheme.colors.primary }} />
                <span style={{ background: activeTheme.colors.muted }} />
              </div>
              <Callout tone="info" title={t("appearance", "contrastTitle")}>
                {t("appearance", "contrastBody")}
              </Callout>
            </Panel>
          </div>

          <aside
            className="admin-section-stack"
            aria-label={t("appearance", "colorModeAside")}
          >
            <Panel>
              <PanelHeader
                title={t("appearance", "colorMode")}
                description={t("appearance", "colorModeDesc")}
              />
              <SegmentedControl
                value={values.appearance}
                label={t("appearance", "colorModeLabel")}
                options={[
                  {
                    value: "light",
                    label: t("appearance", "light"),
                    icon: <Sun size={14} />,
                  },
                  {
                    value: "dark",
                    label: t("appearance", "dark"),
                    icon: <Moon size={14} />,
                  },
                  {
                    value: "system",
                    label: t("appearance", "system"),
                    icon: <Laptop size={14} />,
                  },
                ]}
                onChange={(value) =>
                  setValue("appearance", value, { shouldDirty: true })
                }
              />
              <p className="admin-subtle" style={{ margin: "13px 0 0" }}>
                {t("appearance", "systemNote")}
              </p>
            </Panel>

            <Panel className="admin-live-style-card">
              <PanelHeader
                title={t("appearance", "liveSample")}
                action={<Palette size={17} />}
              />
              <div
                className={`admin-style-sample admin-style-sample--${values.appearance}`}
                style={
                  {
                    "--sample-primary": values.primaryColor,
                    "--sample-accent": values.accentColor,
                    "--sample-bg": activeTheme.colors.bg,
                  } as React.CSSProperties
                }
              >
                <span className="admin-style-sample__label">
                  <Sparkles size={11} /> Featured
                </span>
                <h3>{businessName}</h3>
                <p>Thoughtfully made, beautifully served.</p>
                <div className="admin-style-sample__item">
                  <span />
                  <div>
                    <strong>Signature Latte</strong>
                    <small>Silky milk, espresso, house syrup</small>
                  </div>
                  <b>5,000</b>
                </div>
              </div>
            </Panel>
          </aside>
        </div>

        <div className="admin-sticky-save">
          <span>
            {isDirty
              ? t("appearance", "stickyDirty")
              : t("appearance", "stickyClean")}
          </span>
          <Button type="submit" disabled={!isDirty}>
            <Save size={15} />
            {t("appearance", "save")}
          </Button>
        </div>
      </form>
    </>
  );
}
