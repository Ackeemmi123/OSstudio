"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useId, useState } from "react";
import { Button, IconButton } from "@/components/ui/button";
import { describedBy, Field, TextInput } from "@/components/ui/field";
import { move, newVariant, ownVariants } from "@/lib/site-spec/edit";
import { CHECKOUT_ID, type SiteSpec, type SiteSpecProduct, type SiteSpecVariant } from "@/lib/site-spec/schema";
import { eurosText, parseEuros, productVariants } from "@/lib/site-spec/shop";
import { LocalizedInput } from "./localized-input";

/** The most sizes a product can have; the company design shows up to this many. */
const MAX_SIZES = 12;

type Read = { ok: true; value: number | undefined } | { ok: false; message: string };

/** Whole grams as people type them: "250", "1 000". Empty: no weight. */
function readGrams(text: string): Read {
  const digits = text.trim().replace(/[   ]/g, "");
  if (!digits) return { ok: true, value: undefined };
  if (!/^\d+$/.test(digits)) return { ok: false, message: "Write the weight in whole grams, like 250." };
  const value = Number(digits);
  if (value < 1 || value > 100_000) return { ok: false, message: "A weight is from 1 to 100 000 grams." };
  return { ok: true, value };
}

function readPrice(text: string): Read {
  const parsed = parseEuros(text);
  return parsed.ok ? { ok: true, value: parsed.cents } : parsed;
}

/**
 * A number typed as text: the text stays as the person writes it, and the spec changes only when
 * it reads as a number. While it does not, the field says why and the spec keeps its last value.
 */
function NumberText({
  label,
  hint,
  value,
  read,
  show,
  path,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number | undefined;
  read: (text: string) => Read;
  show: (value: number) => string;
  path: string;
  disabled: boolean;
  onChange: (value: number | undefined) => void;
}) {
  const id = useId();
  const [text, setText] = useState(() => (value === undefined ? "" : show(value)));
  const [held, setHeld] = useState(value);
  const [error, setError] = useState<string>();
  // The spec changed elsewhere (undo, a reload, a size moved): show it, unless the text already says the same.
  if (value !== held) {
    setHeld(value);
    const current = read(text);
    if (!current.ok || current.value !== value) {
      setText(value === undefined ? "" : show(value));
      setError(undefined);
    }
  }
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <TextInput
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={text}
        invalid={Boolean(error)}
        aria-describedby={describedBy(id, { error, hint })}
        disabled={disabled}
        data-spec-path={path}
        onChange={(e) => {
          setText(e.target.value);
          const next = read(e.target.value);
          if (!next.ok) return setError(next.message);
          setError(undefined);
          if (next.value !== value) {
            setHeld(next.value);
            onChange(next.value);
          }
        }}
        onBlur={() => {
          const current = read(text);
          if (current.ok && current.value !== undefined) setText(show(current.value));
        }}
      />
    </Field>
  );
}

/**
 * A sold product's sizes: for each, what sets it apart, its price with VAT, its variant on the shop
 * platform, its weight and whether it is sold out. A product starts as one size; "Add a size" makes
 * more. `change` edits the product in the draft.
 */
export function ProductSizes({
  spec,
  product,
  path,
  editable,
  change,
}: {
  spec: SiteSpec;
  product: SiteSpecProduct;
  /** The product's place in the spec: "pages.2.sections.0.items.1". */
  path: string;
  editable: boolean;
  change: (apply: (product: SiteSpecProduct) => void) => void;
}) {
  const sizes = productVariants(product);
  const several = sizes.length > 1;
  const shopify = spec.shop?.platform === "shopify";
  const changeSize = (v: number, apply: (size: SiteSpecVariant) => void) => change((target) => apply(ownVariants(target)[v]));
  const legendId = useId();

  return (
    <fieldset className="flex flex-col gap-3" data-spec-path={`${path}.variants`} aria-describedby={`${legendId}-note`}>
      <legend className="text-[13px] font-medium text-ink">Sizes and prices</legend>
      <p id={`${legendId}-note`} className="-mt-1 text-[12px] text-ink-subtle">
        Prices include VAT. Each size is one variant in the shop platform, with its own number and price. Add a size for each, like 250 g and 1 kg.
      </p>
      {sizes.map((size, v) => {
        const at = `${path}.variants.${v}`;
        const name = several ? `Size ${v + 1}` : "";
        const numberError = size.checkoutId && !CHECKOUT_ID.test(size.checkoutId) ? "Use the variant number as the shop platform shows it." : shopify && size.checkoutId && !/^\d{1,20}$/.test(size.checkoutId) ? "A Shopify variant number is digits only." : undefined;
        const numberId = `${legendId}-${size.id}-number`;
        const numberHint = "From the variant's address in Shopify: …/variants/42137…";
        return (
          <div key={size.id} role="group" aria-label={name || "The product's price"} className="flex flex-col gap-3 rounded-[var(--radius-control)] border border-line p-3" data-spec-path={at}>
            {several ? <p className="text-[13px] font-medium text-ink">{name}</p> : null}
            <LocalizedInput
              label={several ? `${name}: label` : "Label (only when it helps, like 250 g)"}
              hint={several ? "What sets it apart, like 250 g or 1 kg." : undefined}
              path={`${at}.label`}
              value={size.label}
              locales={spec.locales.available}
              maxLength={40}
              disabled={!editable}
              onChange={(label) => changeSize(v, (target) => void (target.label = label))}
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <NumberText
                label={several ? `${name}: price in euros, with VAT` : "Price in euros, with VAT"}
                hint="Like 9,90."
                value={size.amount}
                read={readPrice}
                show={eurosText}
                path={`${at}.amount`}
                disabled={!editable}
                onChange={(cents) => changeSize(v, (target) => void (cents === undefined ? delete target.amount : (target.amount = cents)))}
              />
              <Field id={numberId} label={several ? `${name}: Shopify variant number` : "Shopify variant number"} hint={numberHint} error={numberError}>
                <TextInput
                  id={numberId}
                  inputMode="numeric"
                  autoComplete="off"
                  value={size.checkoutId ?? ""}
                  maxLength={40}
                  invalid={Boolean(numberError)}
                  aria-describedby={describedBy(numberId, { error: numberError, hint: numberHint })}
                  disabled={!editable}
                  data-spec-path={`${at}.checkoutId`}
                  onChange={(e) => {
                    const written = e.target.value.trim().toLowerCase();
                    changeSize(v, (target) => void (written ? (target.checkoutId = written) : delete target.checkoutId));
                  }}
                />
              </Field>
              <NumberText
                label={several ? `${name}: weight in grams` : "Weight in grams"}
                hint="For the price per kilo. Empty when not sold by weight."
                value={size.grams}
                read={readGrams}
                show={String}
                path={`${at}.grams`}
                disabled={!editable}
                onChange={(grams) => changeSize(v, (target) => void (grams === undefined ? delete target.grams : (target.grams = grams)))}
              />
            </div>
            <label className="flex items-center gap-2 text-[13px] text-ink">
              <input
                type="checkbox"
                className="size-4 accent-[var(--color-primary)]"
                checked={size.soldOut === true}
                disabled={!editable}
                onChange={(e) => changeSize(v, (target) => void (e.target.checked ? (target.soldOut = true) : delete target.soldOut))}
              />
              {several ? `${name}: sold out` : "Sold out"}
            </label>
            {editable && several ? (
              <div className="flex gap-1">
                <IconButton label={`Move ${name.toLowerCase()} up`} disabled={v === 0} onClick={() => change((target) => void (target.variants = move(ownVariants(target), v, -1)))}>
                  <ArrowUp />
                </IconButton>
                <IconButton label={`Move ${name.toLowerCase()} down`} disabled={v === sizes.length - 1} onClick={() => change((target) => void (target.variants = move(ownVariants(target), v, 1)))}>
                  <ArrowDown />
                </IconButton>
                <Button size="xs" variant="ghost" onClick={() => change((target) => void ownVariants(target).splice(v, 1))}>
                  Remove {name.toLowerCase()}
                </Button>
              </div>
            ) : null}
          </div>
        );
      })}
      {editable && sizes.length < MAX_SIZES ? (
        <Button
          size="xs"
          className="self-start"
          onClick={() => {
            const size = newVariant(spec);
            change((target) => void ownVariants(target).push(size));
          }}
        >
          Add a size
        </Button>
      ) : null}
    </fieldset>
  );
}
