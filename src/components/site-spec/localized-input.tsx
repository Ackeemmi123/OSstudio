"use client";

import { Fragment, useId } from "react";
import { describedBy, Field, TextArea, TextInput } from "@/components/ui/field";
import { SITE_LOCALE_LABELS, type SiteLocale } from "@/lib/site-spec/catalog";
import type { LocalizedText } from "@/lib/site-spec/schema";
import { OutdatedNote } from "./outdated-marks";

/** One input per website language. With a single language the language is not shown. */
export function LocalizedInput({
  label,
  value,
  locales,
  onChange,
  multiline,
  maxLength,
  disabled,
  hint,
  path,
}: {
  label: string;
  value: LocalizedText;
  locales: SiteLocale[];
  onChange: (next: LocalizedText) => void;
  multiline?: boolean;
  maxLength?: number;
  disabled?: boolean;
  hint?: string;
  /** Where this text lives in the spec, so a problem with it can lead here. */
  path?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      {locales.map((locale) => {
        const fieldId = `${id}-${locale}`;
        const fieldLabel = locales.length > 1 ? `${label} (${SITE_LOCALE_LABELS[locale]})` : label;
        // The hint is shown under the first language's field and read with it.
        const fieldHint = locale === locales[0] ? hint : undefined;
        const common = {
          id: fieldId,
          value: value[locale] ?? "",
          maxLength,
          disabled,
          "aria-describedby": describedBy(fieldId, { hint: fieldHint }),
          "data-spec-path": path ? `${path}.${locale}` : undefined,
          onChange: (e: { target: { value: string } }) => onChange({ ...value, [locale]: e.target.value }),
        };
        return (
          <Fragment key={locale}>
            <Field id={fieldId} label={fieldLabel} hint={fieldHint}>
              {multiline ? <TextArea rows={3} {...common} /> : <TextInput {...common} />}
            </Field>
            {path ? <OutdatedNote path={`${path}.${locale}`} /> : null}
          </Fragment>
        );
      })}
    </div>
  );
}
