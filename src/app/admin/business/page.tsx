"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  Globe2,
  Languages,
  MapPin,
  Phone,
  Save,
  Store,
} from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useAdminEditor } from "@/components/admin/editor-context";
import {
  compactLocalizedValue,
  enabledContentLocales,
  LocalizedField,
  localizedValueFrom,
  missingAllTranslations,
  REQUIRED_CONTENT_LOCALE,
  type LocalizedValue,
} from "@/components/admin/localized-field";
import { useLocale } from "@/lib/i18n/context";
import { localeList } from "@/lib/i18n/locales";
import { ImageUploader } from "@/components/admin/image-uploader";
import {
  Badge,
  Button,
  Callout,
  Field,
  PageHeader,
  Panel,
  PanelHeader,
  Toggle,
} from "@/components/admin/ui";

const optionalUrl = z.union([
  z.literal(""),
  z.string().trim().url("Enter a complete URL including https://"),
]);

/*
  Only the inputs the form actually registers. Name, short description and
  about live in LocalizedField state outside react-hook-form — declaring them
  here made the resolver receive `undefined` for a required field, which failed
  every submit with no visible error and left the save button dead.
*/
const businessFormSchema = z.object({
  phone: z.string().trim().max(40),
  whatsapp: z.string().trim().max(40),
  email: z.union([
    z.literal(""),
    z.string().trim().email("Enter a valid email address."),
  ]),
  website: optionalUrl,
  instagram: optionalUrl,
  facebook: optionalUrl,
  snapchat: optionalUrl,
  tiktok: optionalUrl,
  address: z.string().trim().max(500),
  googleMapsUrl: optionalUrl,
  timezone: z.string().trim().min(1, "Choose a timezone."),
  currencyCode: z
    .string()
    .trim()
    .length(3, "Use a three-letter currency code.")
    .transform((value) => value.toUpperCase()),
  currencySymbol: z.string().trim().max(12),
  currencyPosition: z.enum(["before", "after"]),
  decimalDigits: z.number().int().min(0).max(3),
});

type BusinessFormValues = z.infer<typeof businessFormSchema>;

const weekdayKeys = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

/** Legacy drafts wrote plain "ku" before the app settled on the Badini tag. */
function normalizeMenuLanguages(codes: readonly string[]): string[] {
  const normalized = new Set(
    codes.map((code) => (code === "ku" ? "kmr" : code)),
  );
  // Badini cannot be switched off: it is the fallback for every other language.
  normalized.add(REQUIRED_CONTENT_LOCALE);
  return Array.from(normalized);
}

function emptyToUndefined(value: string) {
  return value.trim() || undefined;
}

export default function BusinessPage() {
  const { draft, updateDraft } = useAdminEditor();
  const business = draft.business;
  const { t, locale: uiLocale } = useLocale();
  // Content follows the interface language (see other admin pages).
  const locale = uiLocale;
  const weekdayName = (day: number) =>
    t("weekdays", weekdayKeys[day] ?? "sunday");
  const [hours, setHours] = useState(() =>
    weekdayKeys.map((_, day) => {
      const existing = business.openingHours.find((entry) => entry.day === day);
      return (
        existing ?? {
          day,
          isClosed: day === 5,
          periods: day === 5 ? [] : [{ opens: "08:00", closes: "22:00" }],
        }
      );
    }),
  );
  const [languages, setLanguages] = useState(() =>
    normalizeMenuLanguages(business.languages),
  );
  const [auxiliaryDirty, setAuxiliaryDirty] = useState(false);
  const [name, setName] = useState<LocalizedValue>(() =>
    localizedValueFrom(business.name),
  );
  const [shortDescription, setShortDescription] = useState<LocalizedValue>(
    () => localizedValueFrom(business.shortDescription),
  );
  const [about, setAbout] = useState<LocalizedValue>(() =>
    localizedValueFrom(business.about),
  );
  const [nameError, setNameError] = useState<string | undefined>();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<BusinessFormValues>({
    resolver: zodResolver(businessFormSchema),
    defaultValues: {
      phone: business.contacts.phone ?? "",
      whatsapp: business.contacts.whatsapp ?? "",
      email: business.contacts.email ?? "",
      website: business.contacts.website ?? "",
      instagram: business.contacts.instagram ?? "",
      facebook: business.contacts.facebook ?? "",
      snapchat: business.contacts.snapchat ?? "",
      tiktok: business.contacts.tiktok ?? "",
      address: business.address.displayText ?? "",
      googleMapsUrl: business.address.googleMapsUrl ?? "",
      timezone: business.timezone,
      currencyCode: business.currency.code,
      currencySymbol: business.currency.symbol ?? "",
      currencyPosition: business.currency.symbolPosition,
      decimalDigits: business.currency.decimalDigits,
    },
  });

  const saveProfile = handleSubmit((values) => {
    // Badini is the fallback every other language resolves to, so a profile
    // without it would render blank for anyone whose language is missing.
    if (missingAllTranslations(name)) {
      setNameError(t("common", "anyLanguageRequired"));
      return;
    }
    setNameError(undefined);
    updateDraft((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      business: {
        ...current.business,
        name: compactLocalizedValue(name),
        shortDescription: compactLocalizedValue(shortDescription),
        about: compactLocalizedValue(about),
        contacts: {
          phone: emptyToUndefined(values.phone),
          whatsapp: emptyToUndefined(values.whatsapp),
          email: emptyToUndefined(values.email),
          website: emptyToUndefined(values.website),
          instagram: emptyToUndefined(values.instagram),
          facebook: emptyToUndefined(values.facebook),
          snapchat: emptyToUndefined(values.snapchat),
          tiktok: emptyToUndefined(values.tiktok),
        },
        address: {
          displayText: emptyToUndefined(values.address),
          googleMapsUrl: emptyToUndefined(values.googleMapsUrl),
        },
        timezone: values.timezone,
        currency: {
          code: values.currencyCode,
          symbol: emptyToUndefined(values.currencySymbol),
          symbolPosition: values.currencyPosition,
          decimalDigits: values.decimalDigits,
        },
        openingHours: hours,
        defaultLanguage: REQUIRED_CONTENT_LOCALE,
        languages: Array.from(
          new Set([REQUIRED_CONTENT_LOCALE, ...languages]),
        ),
      },
    }));
    reset(values);
    setAuxiliaryDirty(false);
  });

  function updateImage(
    kind: "logo" | "cover",
    image: { fileId?: string | null; url?: string | null },
  ) {
    updateDraft((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      business: {
        ...current.business,
        ...(kind === "logo"
          ? { logoFileId: image.fileId ?? null, logoUrl: image.url ?? null }
          : { coverFileId: image.fileId ?? null, coverUrl: image.url ?? null }),
      },
    }));
  }

  return (
    <>
      <PageHeader
        eyebrow={t("business", "eyebrow")}
        title={t("business", "title")}
        description={t("business", "description")}
        actions={
          <Button onClick={() => void saveProfile()} disabled={isSubmitting}>
            <Save size={16} />
            {isSubmitting ? t("business", "saving") : t("business", "save")}
          </Button>
        }
      />

      <form onSubmit={saveProfile} noValidate>
        <div className="admin-two-column">
          <div className="admin-section-stack">
            <Panel>
              <PanelHeader
                title={t("business", "brandIdentity")}
                description={t("business", "brandIdentityAllLangs")}
              />
              <div className="admin-form-grid">
                <div className="admin-field--full">
                  <LocalizedField
                    label={t("business", "name")}
                    placeholder={t("business", "namePlaceholder")}
                    locales={enabledContentLocales(languages)}
                    value={name}
                    onChange={(next) => {
                      setAuxiliaryDirty(true);
                      setName(next);
                    }}
                    error={nameError}
                  />
                </div>
                <div className="admin-field--full">
                  <LocalizedField
                    label={t("business", "shortDescription")}
                    hint={t("business", "shortDescriptionHint")}
                    placeholder={t("business", "shortDescriptionPlaceholder")}
                    locales={enabledContentLocales(languages)}
                    value={shortDescription}
                    onChange={(next) => {
                      setAuxiliaryDirty(true);
                      setShortDescription(next);
                    }}
                    required={false}
                  />
                </div>
                <div className="admin-field--full">
                  <LocalizedField
                    label={t("business", "about")}
                    placeholder={t("business", "aboutPlaceholder")}
                    locales={enabledContentLocales(languages)}
                    value={about}
                    onChange={(next) => {
                      setAuxiliaryDirty(true);
                      setAbout(next);
                    }}
                    required={false}
                    multiline
                  />
                </div>
              </div>
              <hr className="admin-divider" />
              <div className="admin-section-stack">
                <ImageUploader
                  label={t("business", "logo")}
                  description={t("business", "logoDesc")}
                  kind="logo"
                  square
                  value={business.logoUrl}
                  fileId={business.logoFileId}
                  onChange={(image) => updateImage("logo", image)}
                />
                <ImageUploader
                  label={t("business", "cover")}
                  description={t("business", "coverDesc")}
                  kind="cover"
                  value={business.coverUrl}
                  fileId={business.coverFileId}
                  onChange={(image) => updateImage("cover", image)}
                />
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                title={t("business", "contactTitle")}
                description={t("business", "contactDesc")}
              />
              <div className="admin-form-grid">
                <Field label={t("business", "phone")} error={errors.phone?.message}>
                  <input
                    className="admin-input"
                    inputMode="tel"
                    placeholder="+964 750 000 0000"
                    {...register("phone")}
                  />
                </Field>
                <Field label={t("business", "whatsapp")} error={errors.whatsapp?.message}>
                  <input
                    className="admin-input"
                    inputMode="tel"
                    placeholder="+964 750 000 0000"
                    {...register("whatsapp")}
                  />
                </Field>
                <Field label={t("business", "email")} error={errors.email?.message}>
                  <input
                    className="admin-input"
                    type="email"
                    placeholder="hello@example.com"
                    aria-invalid={Boolean(errors.email)}
                    {...register("email")}
                  />
                </Field>
                <Field label={t("business", "website")} error={errors.website?.message}>
                  <input
                    className="admin-input"
                    type="url"
                    placeholder="https://example.com"
                    aria-invalid={Boolean(errors.website)}
                    {...register("website")}
                  />
                </Field>
                <Field label={t("business", "instagram")} error={errors.instagram?.message}>
                  <input
                    className="admin-input"
                    type="url"
                    placeholder="https://instagram.com/…"
                    {...register("instagram")}
                  />
                </Field>
                <Field label={t("business", "facebook")} error={errors.facebook?.message}>
                  <input
                    className="admin-input"
                    type="url"
                    placeholder="https://facebook.com/…"
                    {...register("facebook")}
                  />
                </Field>
                <Field
                  label={t("business", "snapchat")}
                  error={errors.snapchat?.message}
                >
                  <input
                    className="admin-input"
                    type="url"
                    placeholder="https://snapchat.com/add/…"
                    {...register("snapchat")}
                  />
                </Field>
                <Field label={t("business", "tiktok")} error={errors.tiktok?.message}>
                  <input
                    className="admin-input"
                    type="url"
                    placeholder="https://tiktok.com/@…"
                    {...register("tiktok")}
                  />
                </Field>
                <Field
                  label={t("business", "address")}
                  error={errors.address?.message}
                  className="admin-field--full"
                >
                  <textarea
                    className="admin-textarea"
                    placeholder={t("business", "addressPlaceholder")}
                    {...register("address")}
                  />
                </Field>
                <Field
                  label={t("business", "mapsLink")}
                  error={errors.googleMapsUrl?.message}
                  className="admin-field--full"
                >
                  <input
                    className="admin-input"
                    type="url"
                    placeholder="https://maps.google.com/…"
                    {...register("googleMapsUrl")}
                  />
                </Field>
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                title={t("business", "hoursTitle")}
                description={t("business", "hoursDesc")}
              />
              <div className="admin-hours">
                {hours.map((entry, index) => {
                  const period = entry.periods[0] ?? {
                    opens: "08:00",
                    closes: "22:00",
                  };
                  return (
                    <div className="admin-hours-row" key={entry.day}>
                      <strong>{weekdayName(entry.day)}</strong>
                      <label className="admin-hours-closed">
                        <input
                          type="checkbox"
                          checked={entry.isClosed}
                          onChange={(event) => {
                            setAuxiliaryDirty(true);
                            setHours((current) =>
                              current.map((day, dayIndex) =>
                                dayIndex === index
                                  ? {
                                      ...day,
                                      isClosed: event.target.checked,
                                      periods: event.target.checked
                                        ? []
                                        : [period],
                                    }
                                  : day,
                              ),
                            )
                          }}
                        />
                        {t("business", "closed")}
                      </label>
                      {entry.isClosed ? (
                        <span className="admin-hours-row__closed">
                          {t("business", "closedAllDay")}
                        </span>
                      ) : (
                        <div className="admin-hours-times">
                          <input
                            className="admin-input"
                            type="time"
                            value={period.opens}
                            aria-label={t("business", "openingTime", {
                              day: weekdayName(entry.day),
                            })}
                            onChange={(event) => {
                              setAuxiliaryDirty(true);
                              setHours((current) =>
                                current.map((day, dayIndex) =>
                                  dayIndex === index
                                    ? {
                                        ...day,
                                        periods: [
                                          { ...period, opens: event.target.value },
                                        ],
                                      }
                                    : day,
                                ),
                              )
                            }}
                          />
                          <span>{t("business", "to")}</span>
                          <input
                            className="admin-input"
                            type="time"
                            value={period.closes}
                            aria-label={t("business", "closingTime", {
                              day: weekdayName(entry.day),
                            })}
                            onChange={(event) => {
                              setAuxiliaryDirty(true);
                              setHours((current) =>
                                current.map((day, dayIndex) =>
                                  dayIndex === index
                                    ? {
                                        ...day,
                                        periods: [
                                          { ...period, closes: event.target.value },
                                        ],
                                      }
                                    : day,
                                ),
                              )
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Panel>
          </div>

          <aside
            className="admin-section-stack"
            aria-label={t("business", "localeAside")}
          >
            <Panel>
              <PanelHeader
                title={t("business", "localeTitle")}
                description={t("business", "localeDesc")}
              />
              <div className="admin-form-grid" style={{ gridTemplateColumns: "1fr" }}>
                <Field label={t("business", "timezone")} error={errors.timezone?.message}>
                  <select className="admin-select" {...register("timezone")}>
                    <option value="Asia/Baghdad">Asia/Baghdad (GMT+3)</option>
                    <option value="Asia/Dubai">Asia/Dubai (GMT+4)</option>
                    <option value="Asia/Riyadh">Asia/Riyadh (GMT+3)</option>
                    <option value="Europe/Istanbul">Europe/Istanbul (GMT+3)</option>
                    <option value="Europe/London">Europe/London</option>
                  </select>
                </Field>
                <Field
                  label={t("business", "currencyCode")}
                  error={errors.currencyCode?.message}
                >
                  <input
                    className="admin-input"
                    maxLength={3}
                    placeholder="IQD"
                    {...register("currencyCode")}
                  />
                </Field>
                <Field
                  label={t("business", "currencySymbol")}
                  error={errors.currencySymbol?.message}
                >
                  <input
                    className="admin-input"
                    placeholder="د.ع"
                    {...register("currencySymbol")}
                  />
                </Field>
                <Field
                  label={t("business", "symbolPosition")}
                  error={errors.currencyPosition?.message}
                >
                  <select className="admin-select" {...register("currencyPosition")}>
                    <option value="after">{t("business", "afterPrice")}</option>
                    <option value="before">{t("business", "beforePrice")}</option>
                  </select>
                </Field>
                <Field
                  label={t("business", "decimalDigits")}
                  hint={t("business", "decimalHint")}
                  error={errors.decimalDigits?.message}
                >
                  <select
                    className="admin-select"
                    {...register("decimalDigits", { valueAsNumber: true })}
                  >
                    <option value={0}>{t("business", "decimalWhole")}</option>
                    <option value={2}>{t("business", "decimalCents")}</option>
                    <option value={3}>{t("business", "decimalThousandths")}</option>
                  </select>
                </Field>
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                title={t("business", "menuLanguages")}
                description={t("business", "menuLanguagesDesc")}
              />
              <div className="admin-language-list">
                {localeList.map((language) => (
                  <Toggle
                    key={language.code}
                    checked={languages.includes(language.code)}
                    disabled={language.code === REQUIRED_CONTENT_LOCALE}
                    onChange={(checked) => {
                      setAuxiliaryDirty(true);
                      setLanguages((current) =>
                        checked
                          ? [...current, language.code]
                          : current.filter((code) => code !== language.code),
                      )
                    }}
                    label={language.nativeName}
                    description={`${language.code.toUpperCase()} · ${language.dir.toUpperCase()}${language.code === REQUIRED_CONTENT_LOCALE ? ` · ${t("business", "defaultLanguage")}` : ""}`}
                  />
                ))}
              </div>
              <Callout tone="info" title={t("business", "translationReady")}>
                {t("business", "translationReadyBody")}
              </Callout>
            </Panel>

            <Panel>
              <PanelHeader title={t("business", "health")} />
              <div className="admin-profile-health">
                {[
                  {
                    icon: Store,
                    label: t("business", "healthIdentity"),
                    complete: Boolean(business.name[locale]),
                  },
                  {
                    icon: Phone,
                    label: t("business", "healthContact"),
                    complete: Boolean(
                      business.contacts.phone || business.contacts.email,
                    ),
                  },
                  {
                    icon: MapPin,
                    label: t("business", "healthLocation"),
                    complete: Boolean(business.address.displayText),
                  },
                  {
                    icon: Globe2,
                    label: t("business", "healthLocale"),
                    complete: Boolean(business.timezone && business.currency.code),
                  },
                  {
                    icon: Languages,
                    label: t("business", "healthLanguages"),
                    complete: languages.length > 0,
                  },
                ].map(({ icon: Icon, label, complete }) => (
                  <div className="admin-profile-health__item" key={label}>
                    <Icon size={15} />
                    <span>{label}</span>
                    <Badge tone={complete ? "success" : "warning"}>
                      {complete ? t("business", "ready") : t("business", "addInfo")}
                    </Badge>
                  </div>
                ))}
              </div>
            </Panel>
          </aside>
        </div>

        <div className="admin-sticky-save">
          <span>
            {isDirty || auxiliaryDirty
              ? t("business", "unsavedChanges")
              : t("business", "upToDate")}
          </span>
          <Button
            type="submit"
            disabled={isSubmitting || (!isDirty && !auxiliaryDirty)}
          >
            <Save size={15} />
            {t("business", "save")}
          </Button>
        </div>
      </form>
    </>
  );
}
