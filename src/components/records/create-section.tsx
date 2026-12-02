import { Briefcase, CircleDot, ClipboardList, FileText, IdCard, KeyRound, Landmark, Layers, MapPin, Phone, Ruler, UserRound, Wallet, type LucideIcon } from "lucide-react";

export const CREATE_SECTION_ICONS: Record<string, LucideIcon> = {
  basic: UserRound,
  profile: UserRound,
  personal: UserRound,
  identity: IdCard,
  identification: IdCard,
  contact: Phone,
  documents: FileText,
  documentation: FileText,
  notes: FileText,
  address: MapPin,
  relations: Briefcase,
  related: Briefcase,
  experience: ClipboardList,
  specifications: ClipboardList,
  physical: Ruler,
  access: KeyRound,
  account: KeyRound,
  status: CircleDot,
  payment: Wallet,
  bank: Landmark,
  details: Layers,
  other: Layers,
};

export function CreateSectionHeading({ sectionKey, title }: { sectionKey: string; title: string }) {
  const Icon = CREATE_SECTION_ICONS[sectionKey] ?? Layers;
  return (
    <div className="record-section-heading">
      <span className="record-section-icon">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <h2 className="record-section-title">{title}</h2>
    </div>
  );
}
