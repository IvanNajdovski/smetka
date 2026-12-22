export interface ISaveListModalProps {
  /** the name offered */
  name: string;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}
