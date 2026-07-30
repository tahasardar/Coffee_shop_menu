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

const businessFormSchema = z.object({
  name: z.string().trim().min(1, "Business name is required.").max(120),
  shortDescription: z.string().trim().max(220),
  about: z.string().trim().max(2_000),
  phone: z.string().trim().max(40),
  whatsapp: z.string().trim().max(40),
  email: z.union([
    z.literal(""),
    z.string().trim().email("Enter a valid email address."),
  ]),
  website: optionalUrl,
  instagram: optionalUrl,
  facebook: optionalUrl,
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

const weekdayNames = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function emptyToUndefined(value: string) {
  return value.trim() || undefined;
}

export default function BusinessPage() {
  const { draft, updateDraft } = useAdminEditor();
  const business = draft.business;
  const locale = business.defaultLanguage;
  const [hours, setHours] = useState(() =>
    weekdayNames.map((_, day) => {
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
  const [languages, setLanguages] = useState(business.languages);
  const [auxiliaryDirty, setAuxiliaryDirty] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<BusinessFormValues>({
    resolver: zodResolver(businessFormSchema),
    defaultValues: {
      name: business.name[locale] ?? "",
      shortDescription: business.shortDescription[locale] ?? "",
      about: business.about[locale] ?? "",
      phone: business.contacts.phone ?? "",
      whatsapp: business.contacts.whatsapp ?? "",
      email: business.contacts.email ?? "",
      website: business.contacts.website ?? "",
      instagram: business.contacts.instagram ?? "",
      facebook: business.contacts.facebook ?? "",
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
    updateDraft((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      business: {
        ...current.business,
        name: { ...current.business.name, [locale]: values.name },
        shortDescription: {
          ...current.business.shortDescription,
          [locale]: values.shortDescription,
        },
        about: { ...current.business.about, [locale]: values.about },
        contacts: {
          phone: emptyToUndefined(values.phone),
          whatsapp: emptyToUndefined(values.whatsapp),
          email: emptyToUndefined(values.email),
          website: emptyToUndefined(values.website),
          instagram: emptyToUndefined(values.instagram),
          facebook: emptyToUndefined(values.facebook),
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
        languages: Array.from(new Set([business.defaultLanguage, ...languages])),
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
        eyebrow="Business"
        title="Business profile"
        description="Shape the information customers see at the top and bottom of your menu. Blank contact fields stay hidden."
        actions={
          <Button onClick={() => void saveProfile()} disabled={isSubmitting}>
            <Save size={16} />
            {isSubmitting ? "Saving…" : "Save profile"}
          </Button>
        }
      />

      <form onSubmit={saveProfile} noValidate>
        <div className="admin-two-column">
          <div className="admin-section-stack">
            <Panel>
              <PanelHeader
                title="Brand identity"
                description={`Editing the ${locale.toUpperCase()} version of your public profile.`}
                action={<Badge tone="brand">{locale.toUpperCase()}</Badge>}
              />
              <div className="admin-form-grid">
                <Field
                  label="Business name"
                  error={errors.name?.message}
                  className="admin-field--full"
                >
                  <input
                    className="admin-input"
                    placeholder="e.g. Ember & Oak Café"
                    aria-invalid={Boolean(errors.name)}
                    {...register("name")}
                  />
                </Field>
                <Field
                  label="Short description"
                  hint="Shown in the hero"
                  error={errors.shortDescription?.message}
                  className="admin-field--full"
                >
                  <input
                    className="admin-input"
                    placeholder="Specialty coffee, slow mornings, warm company."
                    {...register("shortDescription")}
                  />
                </Field>
                <Field
                  label="About"
                  hint="Optional"
                  error={errors.about?.message}
                  className="admin-field--full"
                >
                  <textarea
                    className="admin-textarea"
                    placeholder="Tell guests what makes your place special…"
                    {...register("about")}
                  />
                </Field>
              </div>
              <hr className="admin-divider" />
              <div className="admin-section-stack">
                <ImageUploader
                  label="Logo"
                  description="Square image, at least 400 × 400 px. JPEG, PNG, or WebP."
                  kind="logo"
                  square
                  value={business.logoUrl}
                  fileId={business.logoFileId}
                  onChange={(image) => updateImage("logo", image)}
                />
                <ImageUploader
                  label="Cover image"
                  description="Landscape image, ideally 1600 × 900 px and under 8 MB."
                  kind="cover"
                  value={business.coverUrl}
                  fileId={business.coverFileId}
                  onChange={(image) => updateImage("cover", image)}
                />
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                title="Contact and location"
                description="Only completed fields become customer-facing actions."
              />
              <div className="admin-form-grid">
                <Field label="Phone number" error={errors.phone?.message}>
                  <input
                    className="admin-input"
                    inputMode="tel"
                    placeholder="+964 750 000 0000"
                    {...register("phone")}
                  />
                </Field>
                <Field label="WhatsApp number" error={errors.whatsapp?.message}>
                  <input
                    className="admin-input"
                    inputMode="tel"
                    placeholder="+964 750 000 0000"
                    {...register("whatsapp")}
                  />
                </Field>
                <Field label="Email" error={errors.email?.message}>
                  <input
                    className="admin-input"
                    type="email"
                    placeholder="hello@example.com"
                    aria-invalid={Boolean(errors.email)}
                    {...register("email")}
                  />
                </Field>
                <Field label="Website" error={errors.website?.message}>
                  <input
                    className="admin-input"
                    type="url"
                    placeholder="https://example.com"
                    aria-invalid={Boolean(errors.website)}
                    {...register("website")}
                  />
                </Field>
                <Field label="Instagram" error={errors.instagram?.message}>
                  <input
                    className="admin-input"
                    type="url"
                    placeholder="https://instagram.com/…"
                    {...register("instagram")}
                  />
                </Field>
                <Field label="Facebook" error={errors.facebook?.message}>
                  <input
                    className="admin-input"
                    type="url"
                    placeholder="https://facebook.com/…"
                    {...register("facebook")}
                  />
                </Field>
                <Field
                  label="Address"
                  error={errors.address?.message}
                  className="admin-field--full"
                >
                  <textarea
                    className="admin-textarea"
                    placeholder="Street, neighborhood, city"
                    {...register("address")}
                  />
                </Field>
                <Field
                  label="Google Maps link"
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
                title="Opening hours"
                description="Times use your business timezone and may run past midnight."
              />
              <div className="admin-hours">
                {hours.map((entry, index) => {
                  const period = entry.periods[0] ?? {
                    opens: "08:00",
                    closes: "22:00",
                  };
                  return (
                    <div className="admin-hours-row" key={entry.day}>
                      <strong>{weekdayNames[entry.day]}</strong>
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
                        Closed
                      </label>
                      {entry.isClosed ? (
                        <span className="admin-hours-row__closed">Closed all day</span>
                      ) : (
                        <div className="admin-hours-times">
                          <input
                            className="admin-input"
                            type="time"
                            value={period.opens}
                            aria-label={`${weekdayNames[entry.day]} opening time`}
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
                          <span>to</span>
                          <input
                            className="admin-input"
                            type="time"
                            value={period.closes}
                            aria-label={`${weekdayNames[entry.day]} closing time`}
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
            aria-label="Locale and currency settings"
          >
            <Panel>
              <PanelHeader
                title="Locale and currency"
                description="Prices are stored safely in minor units."
              />
              <div className="admin-form-grid" style={{ gridTemplateColumns: "1fr" }}>
                <Field label="Business timezone" error={errors.timezone?.message}>
                  <select className="admin-select" {...register("timezone")}>
                    <option value="Asia/Baghdad">Asia/Baghdad (GMT+3)</option>
                    <option value="Asia/Dubai">Asia/Dubai (GMT+4)</option>
                    <option value="Asia/Riyadh">Asia/Riyadh (GMT+3)</option>
                    <option value="Europe/Istanbul">Europe/Istanbul (GMT+3)</option>
                    <option value="Europe/London">Europe/London</option>
                  </select>
                </Field>
                <Field
                  label="Currency code"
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
                  label="Currency symbol"
                  error={errors.currencySymbol?.message}
                >
                  <input
                    className="admin-input"
                    placeholder="د.ع"
                    {...register("currencySymbol")}
                  />
                </Field>
                <Field
                  label="Symbol position"
                  error={errors.currencyPosition?.message}
                >
                  <select className="admin-select" {...register("currencyPosition")}>
                    <option value="after">After price — 5,000 د.ع</option>
                    <option value="before">Before price — $5.00</option>
                  </select>
                </Field>
                <Field
                  label="Decimal digits"
                  hint="IQD uses 0"
                  error={errors.decimalDigits?.message}
                >
                  <select
                    className="admin-select"
                    {...register("decimalDigits", { valueAsNumber: true })}
                  >
                    <option value={0}>0 — whole units</option>
                    <option value={2}>2 — cents/fils</option>
                    <option value={3}>3 — thousandths</option>
                  </select>
                </Field>
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                title="Menu languages"
                description="Customers can switch between enabled translations."
              />
              <div className="admin-language-list">
                {[
                  { code: "en", name: "English", direction: "LTR" },
                  { code: "ar", name: "Arabic", direction: "RTL" },
                  { code: "ku", name: "Kurdish", direction: "RTL" },
                ].map((language) => (
                  <Toggle
                    key={language.code}
                    checked={languages.includes(language.code)}
                    disabled={language.code === business.defaultLanguage}
                    onChange={(checked) => {
                      setAuxiliaryDirty(true);
                      setLanguages((current) =>
                        checked
                          ? [...current, language.code]
                          : current.filter((code) => code !== language.code),
                      )
                    }}
                    label={language.name}
                    description={`${language.code.toUpperCase()} · ${language.direction}${language.code === business.defaultLanguage ? " · Default" : ""}`}
                  />
                ))}
              </div>
              <Callout tone="info" title="Translation-ready">
                Names and descriptions keep one value per language without duplicating
                price or availability data.
              </Callout>
            </Panel>

            <Panel>
              <PanelHeader title="Profile health" />
              <div className="admin-profile-health">
                {[
                  {
                    icon: Store,
                    label: "Identity",
                    complete: Boolean(business.name[locale]),
                  },
                  {
                    icon: Phone,
                    label: "Contact",
                    complete: Boolean(
                      business.contacts.phone || business.contacts.email,
                    ),
                  },
                  {
                    icon: MapPin,
                    label: "Location",
                    complete: Boolean(business.address.displayText),
                  },
                  {
                    icon: Globe2,
                    label: "Locale",
                    complete: Boolean(business.timezone && business.currency.code),
                  },
                  {
                    icon: Languages,
                    label: "Languages",
                    complete: languages.length > 0,
                  },
                ].map(({ icon: Icon, label, complete }) => (
                  <div className="admin-profile-health__item" key={label}>
                    <Icon size={15} />
                    <span>{label}</span>
                    <Badge tone={complete ? "success" : "warning"}>
                      {complete ? "Ready" : "Add info"}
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
              ? "You have unsaved profile changes."
              : "Profile fields are up to date."}
          </span>
          <Button
            type="submit"
            disabled={isSubmitting || (!isDirty && !auxiliaryDirty)}
          >
            <Save size={15} />
            Save profile
          </Button>
        </div>
      </form>
    </>
  );
}
