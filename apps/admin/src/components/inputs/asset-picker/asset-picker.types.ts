export interface IAssetPickerProps {
  label: string;
  url: string | undefined | null;
  entityName: string;
  onUpload: (file: File) => void;
  uploading: boolean;
  bothBackgrounds?: boolean;
}
