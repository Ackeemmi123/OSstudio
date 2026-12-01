"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Field, Select, TextInput } from "@/components/ui/field";
import {
  ITEM_FIELDS,
  ITEM_LIMITS,
  MOBILE_BEHAVIOURS,
  MOBILE_LABELS,
  SECTION_FIELDS,
  SECTION_LABELS,
  SECTION_VARIANTS,
  VARIANT_LABELS,
  type ItemFieldDefinition,
  type SectionFieldDefinition,
} from "@/lib/site-spec/catalog";
import { move, newItem, removeSection } from "@/lib/site-spec/edit";
import type { LocalizedText, SiteSpec, SiteSpecButton, SiteSpecProduct, SiteSpecSection } from "@/lib/site-spec/schema";
import { isShopProducts, VAT_RATE_LABELS, VAT_RATES, type VatRate } from "@/lib/site-spec/shop";
import { DocumentPicker } from "./document-picker";
import { LocalizedInput } from "./localized-input";
import { ProductSizes } from "./product-sizes";
import type { SpecEditing } from "./site-spec-editor";
import { SourceTag } from "./strategy-editor";

type Values = Record<string, unknown>;

/**
 * One section, with a form made from the catalogue's field list for its kind.
 * Any edit makes the section a person's work (its source becomes "person").
 */
export function SectionEditor({
  spec,
  pageIndex,
  sectionIndex,
  editing,
}: {
  spec: SiteSpec;
  pageIndex: number;
  sectionIndex: number;
  editing: SpecEditing;
}) {
  const { editable, change, personSource } = editing;
  const section = spec.pages[pageIndex].sections[sectionIndex];
  const values = section as unknown as Values;
  const locales = spec.locales.available;
  const sectionCount = spec.pages[pageIndex].sections.length;
  const idPrefix = `section-${section.id}`;
  const path = `pages.${pageIndex}.sections.${sectionIndex}`;

  const edit = (apply: (target: Values) => void) =>
    change((s) => {
      const target = s.pages[pageIndex].sections[sectionIndex] as unknown as Values;
      apply(target);
      target.source = personSource();
    });

  const field = (def: SectionFieldDefinition) => {
    const key = `${idPrefix}-${def.key}`;
    switch (def.type) {
      case "text":
      case "longText":
        return (
          <LocalizedInput
            key={key}
            label={def.label}
            value={(values[def.key] as LocalizedText) ?? {}}
            locales={locales}
            multiline={def.type === "longText"}
            disabled={!editable}
            path={`${path}.${def.key}`}
            onChange={(next) => edit((t) => void (t[def.key] = next))}
          />
        );
      case "url":
        return (
          <Field key={key} id={key} label={def.label}>
            <TextInput id={key} type="url" inputMode="url" placeholder="https://" value={(values[def.key] as string | undefined) ?? ""} maxLength={300} disabled={!editable} onChange={(e) => edit((t) => void (e.target.value.trim() ? (t[def.key] = e.target.value.trim()) : delete t[def.key]))} />
          </Field>
        );
      case "image":
        return <ImagePicker key={key} id={key} label={def.label} spec={spec} value={values[def.key] as string | undefined} disabled={!editable} onChange={(id) => edit((t) => void (id ? (t[def.key] = id) : delete t[def.key]))} />;
      case "images":
        return (
          <fieldset key={key} className="flex flex-col gap-1.5">
            <legend className="text-[13px] font-medium text-ink">{def.label}</legend>
            {spec.assets.length === 0 ? <p className="text-[12px] text-ink-subtle">Add images under Site settings first.</p> : null}
            {spec.assets.map((asset) => {
              const selected = (values.assetIds as string[]).includes(asset.id);
              return (
                <label key={asset.id} className="flex items-center gap-2 text-[13px] text-ink">
                  <input
                    type="checkbox"
                    checked={selected}
                    disabled={!editable}
                    onChange={() => edit((t) => void (t.assetIds = selected ? (t.assetIds as string[]).filter((id) => id !== asset.id) : [...(t.assetIds as string[]), asset.id]))}
                  />
                  {asset.description || asset.id}
                </label>
              );
            })}
          </fieldset>
        );
      case "form":
        return (
          <Field key={key} id={key} label={def.label}>
            <Select id={key} value={(values.formId as string) ?? ""} disabled={!editable} onChange={(e) => edit((t) => void (e.target.value ? (t.formId = e.target.value) : delete t.formId))}>
              <option value="">No form</option>
              {spec.forms.map((form) => (
                <option key={form.id} value={form.id}>
                  {form.id}
                </option>
              ))}
            </Select>
          </Field>
        );
      case "button":
        return <ButtonEditor key={key} id={key} path={`${path}.button`} spec={spec} button={values.button as SiteSpecButton} disabled={!editable} onChange={(next) => edit((t) => void (t.button = next))} />;
      case "buttons": {
        const buttons = values.buttons as SiteSpecButton[];
        return (
          <div key={key} className="flex flex-col gap-3">
            <p className="text-[13px] font-medium text-ink">{def.label}</p>
            {buttons.map((b, i) => (
              <div key={i} className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-line p-3">
                <ButtonEditor id={`${key}-${i}`} path={`${path}.buttons.${i}`} spec={spec} button={b} disabled={!editable} onChange={(next) => edit((t) => void ((t.buttons as SiteSpecButton[])[i] = next))} />
                {editable ? (
                  <Button size="xs" variant="ghost" className="self-start" onClick={() => edit((t) => void (t.buttons as SiteSpecButton[]).splice(i, 1))}>
                    Remove button
                  </Button>
                ) : null}
              </div>
            ))}
            {editable && buttons.length < (def.max ?? 1) ? (
              <Button size="xs" className="self-start" onClick={() => edit((t) => void (t.buttons as SiteSpecButton[]).push({ label: {}, targetPageId: spec.pages[0].id }))}>
                Add a button
              </Button>
            ) : null}
          </div>
        );
      }
      case "items":
        return <ItemsEditor key={key} path={path} spec={spec} section={section} selling={isShopProducts(spec, pageIndex, sectionIndex)} editable={editable} edit={edit} />;
    }
  };

  return (
    <div className="flex flex-col gap-4 rounded-[var(--radius-surface)] border border-line bg-surface p-4" data-testid="spec-section" data-spec-path={path}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium text-ink">{SECTION_LABELS[section.kind].label}</p>
          <SourceTag source={section.source} />
        </div>
        {editable ? (
          <div className="flex items-center gap-1">
            <IconButton label="Move section up" disabled={sectionIndex === 0} onClick={() => change((s) => void (s.pages[pageIndex].sections = move(s.pages[pageIndex].sections, sectionIndex, -1)))}>
              <ArrowUp />
            </IconButton>
            <IconButton label="Move section down" disabled={sectionIndex === sectionCount - 1} onClick={() => change((s) => void (s.pages[pageIndex].sections = move(s.pages[pageIndex].sections, sectionIndex, 1)))}>
              <ArrowDown />
            </IconButton>
            <Button size="xs" variant="ghost" onClick={() => change((s) => removeSection(s, pageIndex, sectionIndex))}>
              Remove section
            </Button>
          </div>
        ) : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${idPrefix}-variant`} label="Layout">
          <Select id={`${idPrefix}-variant`} value={section.variant} disabled={!editable} onChange={(e) => edit((t) => void (t.variant = e.target.value))}>
            {SECTION_VARIANTS[section.kind].map((v) => (
              <option key={v} value={v}>
                {VARIANT_LABELS[v] ?? v}
              </option>
            ))}
          </Select>
        </Field>
        <Field id={`${idPrefix}-mobile`} label="On phones">
          <Select id={`${idPrefix}-mobile`} value={section.mobile ?? ""} disabled={!editable} onChange={(e) => edit((t) => void (e.target.value ? (t.mobile = e.target.value) : delete t.mobile))}>
            <option value="">Renderer default</option>
            {MOBILE_BEHAVIOURS.map((v) => (
              <option key={v} value={v}>
                {MOBILE_LABELS[v]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {SECTION_FIELDS[section.kind].filter((def) => !def.group).map(field)}
      {[...new Set(SECTION_FIELDS[section.kind].flatMap((def) => (def.group ? [def.group] : [])))].map((group) => {
        const inGroup = SECTION_FIELDS[section.kind].filter((def) => def.group === group);
        const filled = inGroup.some((def) => {
          const value = values[def.key];
          return typeof value === "string" ? value.trim() !== "" : value && typeof value === "object" && Object.values(value).some((v) => typeof v === "string" && v.trim() !== "");
        });
        const hint = inGroup.find((def) => def.hint)?.hint;
        return (
          <details key={group} open={filled || undefined} className="rounded-[var(--radius-control)] border border-dashed border-line px-3 py-2">
            <summary className="cursor-pointer text-[13px] font-medium text-ink">
              {group} <span className="font-normal text-ink-subtle">(optional)</span>
            </summary>
            <div className="mt-3 flex flex-col gap-3">
              {hint ? <p className="text-[12.5px] text-ink-subtle">{hint}</p> : null}
              {inGroup.map(field)}
            </div>
          </details>
        );
      })}
    </div>
  );
}

function ImagePicker({ id, label, spec, value, disabled, onChange }: { id: string; label: string; spec: SiteSpec; value?: string; disabled: boolean; onChange: (id: string) => void }) {
  return (
    <Field id={id} label={label}>
      <Select id={id} value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">No image</option>
        {spec.assets.map((asset) => (
          <option key={asset.id} value={asset.id}>
            {asset.description || asset.id}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function withoutSection(button: SiteSpecButton): SiteSpecButton {
  return { label: button.label, targetPageId: button.targetPageId };
}

function ButtonEditor({ id, path, spec, button, disabled, onChange }: { id: string; path: string; spec: SiteSpec; button: SiteSpecButton; disabled: boolean; onChange: (next: SiteSpecButton) => void }) {
  const targetSections = spec.pages.find((page) => page.id === button.targetPageId)?.sections ?? [];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <LocalizedInput label="Button label" path={`${path}.label`} value={button.label} locales={spec.locales.available} maxLength={40} disabled={disabled} onChange={(label) => onChange({ ...button, label })} />
      <Field id={`${id}-target`} label="It leads to">
        <Select
            id={`${id}-target`}
            value={button.targetPageId}
            disabled={disabled}
            onChange={(e) => {
              onChange({ ...withoutSection(button), targetPageId: e.target.value });
            }}
          >
          {spec.pages.map((page) => (
            <option key={page.id} value={page.id}>
              {page.title[spec.locales.default] || page.id}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={`${id}-section`} label="Part of that page">
        <Select
          id={`${id}-section`}
          value={button.targetSectionId ?? ""}
          disabled={disabled}
          onChange={(e) => {
            onChange(e.target.value ? { ...withoutSection(button), targetSectionId: e.target.value } : withoutSection(button));
          }}
        >
          <option value="">The top of the page</option>
          {targetSections.map((section) => (
            <option key={section.id} value={section.id}>
              {section.heading[spec.locales.default]?.trim() || SECTION_LABELS[section.kind].label}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}

/** Is there anything in this value a person wrote or chose? */
function isFilled(value: unknown): boolean {
  if (typeof value === "string") return value.trim() !== "";
  if (typeof value === "number" || typeof value === "boolean") return true;
  if (Array.isArray(value)) return value.length > 0;
  return Boolean(value && typeof value === "object" && Object.values(value).some((v) => typeof v === "string" && v.trim() !== ""));
}

function ItemsEditor({ path, spec, section, selling, editable, edit }: { path: string; spec: SiteSpec; section: SiteSpecSection; selling: boolean; editable: boolean; edit: (apply: (target: Values) => void) => void }) {
  const items = (section as unknown as { items: Values[] }).items;
  const limit = ITEM_LIMITS[section.kind] ?? 0;
  // Products the shop sells get their prices and sizes; a price written as text is then left to clear.
  const fieldsFor = (item: Values) => (ITEM_FIELDS[section.kind] ?? []).filter((def) => (def.shop === "selling" ? selling : def.shop === "notSelling" ? !selling || isFilled(item[def.key]) : true));
  const itemField = (def: ItemFieldDefinition, item: Values, i: number) => {
    const key = `item-${item.id as string}-${def.key}`;
    const set = (value: unknown) => edit((t) => void ((t.items as Values[])[i][def.key] = value));
    if (def.type === "vatRate") {
      const vat = item[def.key] as VatRate | undefined;
      return (
        <Field key={key} id={key} label={def.label} hint="The rate included in the prices.">
          <Select
            id={key}
            value={vat === undefined ? "" : String(vat)}
            disabled={!editable}
            aria-describedby={`${key}-hint`}
            data-spec-path={`${path}.items.${i}.${def.key}`}
            onChange={(e) => edit((t) => void (e.target.value ? ((t.items as Values[])[i][def.key] = Number(e.target.value)) : delete (t.items as Values[])[i][def.key]))}
          >
            <option value="">Choose the rate</option>
            {VAT_RATES.map((rate) => (
              <option key={rate} value={String(rate)}>
                {VAT_RATE_LABELS[rate]}
              </option>
            ))}
          </Select>
        </Field>
      );
    }
    if (def.type === "variants") {
      return <ProductSizes key={key} spec={spec} product={item as unknown as SiteSpecProduct} path={`${path}.items.${i}`} editable={editable} change={(apply) => edit((t) => apply((t.items as unknown as SiteSpecProduct[])[i]))} />;
    }
    if (def.type === "plain") {
      return (
        <Field key={key} id={key} label={def.label}>
          <TextInput id={key} value={(item[def.key] as string) ?? ""} maxLength={80} disabled={!editable} onChange={(e) => set(e.target.value)} />
        </Field>
      );
    }
    if (def.type === "consent") {
      return (
        <label key={key} className="flex items-start gap-2 text-[13px] text-ink">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-[var(--color-primary)]"
            checked={item[def.key] === true}
            disabled={!editable}
            onChange={(e) => edit((t) => void (e.target.checked ? ((t.items as Values[])[i][def.key] = true) : delete (t.items as Values[])[i][def.key]))}
          />
          <span>
            {def.label}
            <span className="block text-[12px] text-ink-subtle">The company design shows only people and quotes with this ticked.</span>
          </span>
        </label>
      );
    }
    if (def.type === "image") {
      return <ImagePicker key={key} id={key} label={def.label} spec={spec} value={item[def.key] as string | undefined} disabled={!editable} onChange={(id) => edit((t) => void (id ? ((t.items as Values[])[i][def.key] = id) : delete (t.items as Values[])[i][def.key]))} />;
    }
    if (def.type === "document") {
      const itemTitle = (item.title as LocalizedText | undefined)?.[spec.locales.default] ?? "";
      return <DocumentPicker key={key} id={key} label={def.label} value={item[def.key] as string | undefined} title={itemTitle} disabled={!editable} onChange={(id) => edit((t) => void (id ? ((t.items as Values[])[i][def.key] = id) : delete (t.items as Values[])[i][def.key]))} />;
    }
    return (
      <LocalizedInput
        key={key}
        label={def.label}
        hint={def.group || (def.shop === "notSelling" && !selling) ? undefined : def.hint}
        path={`${path}.items.${i}.${def.key}`}
        value={(item[def.key] as LocalizedText) ?? {}}
        locales={spec.locales.available}
        multiline={def.type === "longText"}
        disabled={!editable}
        onChange={set}
      />
    );
  };
  return (
    <div className="flex flex-col gap-3" data-spec-path={`${path}.items`}>
      {selling ? <p className="text-[12.5px] text-ink-subtle">These products are sold in the shop (Site settings › Shop). Each has its own page with its sizes, prices and a link to the checkout.</p> : null}
      {items.map((item, i) => {
        const fields = fieldsFor(item);
        return (
          <div key={item.id as string} className="flex flex-col gap-3 rounded-[var(--radius-control)] border border-line p-3" data-spec-path={`${path}.items.${i}`}>
            {fields.filter((def) => !def.group).map((def) => itemField(def, item, i))}
            {[...new Set(fields.flatMap((def) => (def.group ? [def.group] : [])))].map((group) => {
              const inGroup = fields.filter((def) => def.group === group);
              const filled = inGroup.some((def) => isFilled(item[def.key]));
              const hint = inGroup.find((def) => def.hint)?.hint;
              return (
                <details key={group} open={filled || undefined} className="rounded-[var(--radius-control)] border border-dashed border-line px-3 py-2">
                  <summary className="cursor-pointer text-[13px] font-medium text-ink">
                    {group} <span className="font-normal text-ink-subtle">(optional)</span>
                  </summary>
                  <div className="mt-3 flex flex-col gap-3">
                    {hint ? <p className="text-[12.5px] text-ink-subtle">{hint}</p> : null}
                    {inGroup.map((def) => itemField(def, item, i))}
                  </div>
                </details>
              );
            })}
            {editable ? (
              <div className="flex gap-1">
                <IconButton label="Move up" disabled={i === 0} onClick={() => edit((t) => void (t.items = move(t.items as Values[], i, -1)))}>
                  <ArrowUp />
                </IconButton>
                <IconButton label="Move down" disabled={i === items.length - 1} onClick={() => edit((t) => void (t.items = move(t.items as Values[], i, 1)))}>
                  <ArrowDown />
                </IconButton>
                <Button size="xs" variant="ghost" onClick={() => edit((t) => void (t.items as Values[]).splice(i, 1))}>
                  Remove
                </Button>
              </div>
            ) : null}
          </div>
        );
      })}
      {editable && items.length < limit ? (
        <Button size="xs" className="self-start" onClick={() => edit((t) => void (t.items as Values[]).push(newItem(spec, section.kind)))}>
          Add an item
        </Button>
      ) : null}
    </div>
  );
}
