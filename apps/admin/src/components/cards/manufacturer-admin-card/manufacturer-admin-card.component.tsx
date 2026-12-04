'use client';

import { useState } from 'react';

import { CompanyKindEnum } from '@smetka/shared-types';

import type { TUpdateManufacturerInput } from '@smetka/validation';

import {
  useManufacturerBrandsQuery,
  useUpdateManufacturerMutation,
  useUploadManufacturerLogoMutation,
} from '@/api/queries/admin/admin.queries';

import { BaseSelect } from '@/components/inputs/base-select/base-select.component';
import { AssetPicker } from '@/components/inputs/asset-picker/asset-picker.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@smetka/ui';
import { Pagination } from '@/components/navigation/pagination/pagination.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import type { IManufacturerAdminCardProps } from './manufacturer-admin-card.types';

const BRANDS_PAGE_SIZE = 20;

const KIND_OPTIONS = [
  { value: '', label: 'Not reviewed' },
  { value: CompanyKindEnum.Manufacturer, label: 'Manufacturer' },
  { value: CompanyKindEnum.BrandOwner, label: 'Brand owner' },
  { value: CompanyKindEnum.Distributor, label: 'Distributor' },
  { value: CompanyKindEnum.Both, label: 'Manufacturer and distributor' },
];

const INPUT_CLASS =
  'w-full min-w-0 rounded-lg border border-line bg-background px-2 py-1 text-xs text-foreground outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20';

// one manufacturer on the Manufacturers page — editable details plus the
// brands it makes (expand to load). Brands are linked from the Brands page's
// "Made by" picker, not here. Type: maker, brand owner (others produce its
// brands) or distributor (imports and sells others' goods, often under its
// own brand too); unset until reviewed.
export const ManufacturerAdminCard = ({ manufacturer }: IManufacturerAdminCardProps) => {
  const [name, setName] = useState(manufacturer.name);
  const [nameEn, setNameEn] = useState(manufacturer.nameEn ?? '');
  const [country, setCountry] = useState(manufacturer.country ?? '');
  const [websiteUrl, setWebsiteUrl] = useState(manufacturer.websiteUrl ?? '');
  const [gs1Prefix, setGs1Prefix] = useState(manufacturer.gs1Prefix ?? '');
  const [notes, setNotes] = useState(manufacturer.notes ?? '');
  const [kind, setKind] = useState<CompanyKindEnum | ''>(manufacturer.kind ?? '');
  const [showBrands, setShowBrands] = useState(false);
  const [brandsPage, setBrandsPage] = useState(0);

  const updateMutation = useUpdateManufacturerMutation();
  const uploadLogoMutation = useUploadManufacturerLogoMutation();
  const brandsQuery = useManufacturerBrandsQuery(manufacturer.id, brandsPage, BRANDS_PAGE_SIZE, showBrands);

  const orNull = (value: string) => value.trim() || null;
  const patch: TUpdateManufacturerInput = {};
  if (name.trim() !== manufacturer.name) patch.name = name.trim();
  if (orNull(nameEn) !== (manufacturer.nameEn ?? null)) patch.nameEn = orNull(nameEn);
  if (orNull(country) !== (manufacturer.country ?? null)) patch.country = orNull(country);
  if (orNull(websiteUrl) !== (manufacturer.websiteUrl ?? null)) patch.websiteUrl = orNull(websiteUrl);
  if (orNull(gs1Prefix) !== (manufacturer.gs1Prefix ?? null)) patch.gs1Prefix = orNull(gs1Prefix);
  if (orNull(notes) !== (manufacturer.notes ?? null)) patch.notes = orNull(notes);
  if ((kind || undefined) !== manufacturer.kind) patch.kind = kind || null;
  const isDirty = Object.keys(patch).length > 0 && Boolean(name.trim());

  const handleSave = () => {
    updateMutation.mutate({ manufacturerId: manufacturer.id, body: patch });
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <div
          className={`flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line ${logoPlateClass(manufacturer.logoOnDark)}`}
        >
          {manufacturer.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- external/uploaded URL
            <img src={resolveThumbUrl(manufacturer.logoUrl)} alt={manufacturer.name} className="h-full w-full object-contain" />
          ) : (
            <span aria-hidden className="text-xs text-slate/50">
              logo
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <input
            id={`manufacturer-name-${manufacturer.id}`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Name"
            className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 font-medium text-foreground hover:border-ink-2/20 outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20"
          />
          <div className="px-1 text-xs text-slate">
            {manufacturer.brandCount} brand{manufacturer.brandCount === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <input value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder="English name" aria-label="English name" className={INPUT_CLASS} />
        <input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Country" aria-label="Country" className={INPUT_CLASS} />
        <input
          value={websiteUrl}
          onChange={(e) => setWebsiteUrl(e.target.value)}
          placeholder="https://company-website.com"
          aria-label="Website"
          className={`${INPUT_CLASS} col-span-2`}
        />
        <input
          value={gs1Prefix}
          onChange={(e) => setGs1Prefix(e.target.value)}
          placeholder="Barcode prefix (GS1)"
          aria-label="Barcode prefix"
          inputMode="numeric"
          className={INPUT_CLASS}
        />
        <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes" aria-label="Notes" className={INPUT_CLASS} />
        <div className="col-span-2">
          <BaseSelect aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value as CompanyKindEnum | '')} options={KIND_OPTIONS} />
        </div>
      </div>

      <AssetPicker
        label="logo"
        url={manufacturer.logoUrl}
        entityName={manufacturer.name}
        bothBackgrounds
        uploading={uploadLogoMutation.isPending}
        onUpload={(file) => uploadLogoMutation.mutate({ manufacturerId: manufacturer.id, file })}
      />

      {isDirty ? (
        <div>
          <ActionButton variant="approve" onClick={handleSave} loading={updateMutation.isPending}>
            Save
          </ActionButton>
        </div>
      ) : null}

      {updateMutation.error || uploadLogoMutation.error ? (
        <FormBanner tone="error">
          {ErrorHelpers.getApiErrorMessage(updateMutation.error ?? uploadLogoMutation.error, 'Could not save — try again.')}
        </FormBanner>
      ) : null}

      <div className="border-t border-line pt-2">
        <button type="button" onClick={() => setShowBrands((v) => !v)} className="text-xs text-teal hover:underline">
          {showBrands ? 'Hide brands' : `Show brands (${manufacturer.brandCount})`}
        </button>
        {showBrands ? (
          <ul className="mt-2 space-y-1">
            {brandsQuery.isLoading ? (
              <li className="text-xs text-slate">Loading…</li>
            ) : brandsQuery.data && brandsQuery.data.items.length > 0 ? (
              brandsQuery.data.items.map((brand) => (
                <li key={brand.id} className="text-xs text-foreground">
                  {brand.canonicalName}
                  <span className="ml-1.5 text-slate">
                    {brand.productCount} product{brand.productCount === 1 ? '' : 's'}
                  </span>
                </li>
              ))
            ) : (
              <li className="text-xs text-slate">No brands linked yet — set one from the Brands page.</li>
            )}
          </ul>
        ) : null}
        {showBrands && brandsQuery.data?.total ? (
          <div className="mt-2">
            <Pagination page={brandsPage} pageSize={BRANDS_PAGE_SIZE} total={brandsQuery.data.total} onChange={setBrandsPage} />
          </div>
        ) : null}
      </div>
    </div>
  );
};
