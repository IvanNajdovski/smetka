'use client';

import { useRef } from 'react';

import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';

import type { IAssetPickerProps } from './asset-picker.types';

// "preview + change" control for brand logos and images and maker logos.
// A logo is shown on a fixed light and a fixed dark tile (`paper`/`ink`
// don't flip with the theme), so a white or a black mark that vanishes on one background is
// easy to spot; the image gets one larger tile. Previews load the full
// file, not the 128 px thumb, so they stay sharp at this size.
export const AssetPicker = ({
  label,
  url,
  entityName,
  onUpload,
  uploading,
  bothBackgrounds = false,
}: IAssetPickerProps) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const tiles = bothBackgrounds
    ? [
        { key: 'light', className: 'bg-paper', title: 'on light' },
        { key: 'dark', className: 'bg-ink', title: 'on dark' },
      ]
    : [{ key: 'page', className: 'bg-background', title: undefined }];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onUpload(file);
    e.target.value = '';
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate">{label}</span>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/avif,image/jxl,.jxl,image/svg+xml"
          className="hidden"
          onChange={handleFileChange}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="text-xs font-medium text-teal hover:underline disabled:opacity-50"
        >
          {uploading ? 'Uploading…' : url ? `Change ${label}` : `Add ${label}`}
        </button>
      </div>
      <div className="flex gap-2">
        {tiles.map((tile) => (
          <div
            key={tile.key}
            title={tile.title}
            className={`flex flex-1 items-center justify-center overflow-hidden rounded-lg border border-line p-2 ${
              bothBackgrounds ? 'h-24' : 'h-40'
            } ${tile.className}`}
          >
            {url ? (
              // eslint-disable-next-line @next/next/no-img-element -- external/uploaded URLs, not a static asset
              <img
                src={resolveAssetUrl(url)}
                alt={`${entityName} ${label}${tile.title ? ` ${tile.title}` : ''}`}
                loading="lazy"
                className="h-full w-full object-contain"
              />
            ) : (
              <span aria-hidden className="text-xs text-slate/50">
                no {label}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
