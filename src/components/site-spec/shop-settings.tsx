"use client";

import { describedBy, Field, Select, TextInput } from "@/components/ui/field";
import { newShop } from "@/lib/site-spec/edit";
import { SHOP_DOMAIN, SHOP_PLATFORMS, type SiteSpec } from "@/lib/site-spec/schema";
import { SHOP_PLATFORM_LABELS, shopDomainFrom } from "@/lib/site-spec/shop";
import { LocalizedInput } from "./localized-input";
import type { SpecEditing } from "./site-spec-editor";

/**
 * Whether the site sells, who sells, what delivery costs, and where the buyer pays. Turning the
 * shop off removes only these settings: the products stay on their page, shown as before.
 */
export function ShopSettings({ spec, editing }: { spec: SiteSpec; editing: SpecEditing }) {
  const { editable, change } = editing;
  const shop = spec.shop;
  const domainError = shop?.domain && !SHOP_DOMAIN.test(shop.domain) ? "Write the shop's address alone, like kauppa.example.fi: no https:// and nothing after it." : undefined;
  const domainHint = "The Shopify shop's own address, like kajo.myshopify.com or kauppa.example.fi.";
  const platformHint = shop?.platform ? "The buyer pays on the shop platform's own checkout, in the client's account." : "The test checkout shows what would be ordered, and nothing can be bought. A client's site needs its shop platform.";
  const legalHint = "As in the trade register, like Kahvipaahtimo Kajo Oy. Shown with every product.";
  const idHint = "Like 1234567-8.";

  return (
    <fieldset className="flex flex-col gap-3" data-spec-path="shop">
      <legend className="mb-2 text-[13px] font-medium text-ink">Shop</legend>
      <label className="flex items-start gap-2 text-[13px] text-ink">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-[var(--color-primary)]"
          checked={Boolean(shop)}
          disabled={!editable}
          aria-describedby="spec-shop-on-note"
          onChange={(e) => change((s) => void (e.target.checked ? (s.shop = newShop()) : delete s.shop))}
        />
        <span>
          The site sells products
          <span id="spec-shop-on-note" className="block text-[12px] text-ink-subtle">
            The company design sells the products section on the page whose address starts with kauppa, shop or butik, each with its own page, and links the terms page (toimitusehdot, villkor or terms). Turning this off keeps the products, shown as before.
          </span>
        </span>
      </label>
      {shop ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="spec-shop-legal-name" label="Seller's legal name" hint={legalHint}>
              <TextInput
                id="spec-shop-legal-name"
                value={shop.legalName}
                maxLength={80}
                disabled={!editable}
                aria-describedby={describedBy("spec-shop-legal-name", { hint: legalHint })}
                data-spec-path="shop.legalName"
                onChange={(e) => change((s) => void (s.shop && (s.shop.legalName = e.target.value)))}
              />
            </Field>
            <Field id="spec-shop-business-id" label="Business ID" hint={idHint}>
              <TextInput
                id="spec-shop-business-id"
                value={shop.businessId}
                maxLength={20}
                disabled={!editable}
                aria-describedby={describedBy("spec-shop-business-id", { hint: idHint })}
                data-spec-path="shop.businessId"
                onChange={(e) => change((s) => void (s.shop && (s.shop.businessId = e.target.value)))}
              />
            </Field>
          </div>
          <LocalizedInput
            label="Delivery note"
            hint="What delivery costs, shown under every price, like: Delivery 5,90 €, collection 0 €. Only what the client confirmed."
            path="shop.deliveryNote"
            value={shop.deliveryNote}
            locales={spec.locales.available}
            maxLength={160}
            disabled={!editable}
            onChange={(note) => change((s) => void (s.shop && (s.shop.deliveryNote = note)))}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="spec-shop-platform" label="Checkout" hint={platformHint}>
              <Select
                id="spec-shop-platform"
                value={shop.platform ?? ""}
                disabled={!editable}
                aria-describedby={describedBy("spec-shop-platform", { hint: platformHint })}
                data-spec-path="shop.platform"
                onChange={(e) =>
                  change((s) => {
                    if (!s.shop) return;
                    const platform = SHOP_PLATFORMS.find((p) => p === e.target.value);
                    if (platform) s.shop.platform = platform;
                    else {
                      delete s.shop.platform;
                      delete s.shop.domain;
                    }
                  })
                }
              >
                <option value="">None yet: the test checkout</option>
                {SHOP_PLATFORMS.map((platform) => (
                  <option key={platform} value={platform}>
                    {SHOP_PLATFORM_LABELS[platform]}
                  </option>
                ))}
              </Select>
            </Field>
            {shop.platform ? (
              <Field id="spec-shop-domain" label="The shop's address" hint={domainHint} error={domainError}>
                <TextInput
                  id="spec-shop-domain"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={shop.domain ?? ""}
                  maxLength={120}
                  invalid={Boolean(domainError)}
                  disabled={!editable}
                  aria-describedby={describedBy("spec-shop-domain", { error: domainError, hint: domainHint })}
                  data-spec-path="shop.domain"
                  onChange={(e) => {
                    const domain = e.target.value.trim().toLowerCase();
                    change((s) => void (s.shop && (domain ? (s.shop.domain = domain) : delete s.shop.domain)));
                  }}
                  onBlur={(e) => {
                    const domain = shopDomainFrom(e.target.value);
                    change((s) => void (s.shop && (domain ? (s.shop.domain = domain) : delete s.shop.domain)));
                  }}
                />
              </Field>
            ) : null}
          </div>
        </>
      ) : null}
    </fieldset>
  );
}
