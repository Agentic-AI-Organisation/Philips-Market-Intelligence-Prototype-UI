import {
  File,
  FileImage,
  FileSpreadsheet,
  FileText,
  Presentation,
  type LucideIcon,
} from 'lucide-react';

import { fileKind, type FileKind } from './fileKinds';

const KIND_STYLE: Record<FileKind, { icon: LucideIcon; className: string }> = {
  pdf: { icon: FileText, className: 'bg-red-50 text-red-600 ring-red-100' },
  word: { icon: FileText, className: 'bg-blue-50 text-blue-600 ring-blue-100' },
  excel: { icon: FileSpreadsheet, className: 'bg-emerald-50 text-emerald-600 ring-emerald-100' },
  powerpoint: { icon: Presentation, className: 'bg-orange-50 text-orange-600 ring-orange-100' },
  text: { icon: FileText, className: 'bg-slate-100 text-slate-600 ring-slate-200' },
  image: { icon: FileImage, className: 'bg-violet-50 text-violet-600 ring-violet-100' },
  other: { icon: File, className: 'bg-gray-100 text-gray-500 ring-gray-200' },
};

/** Coloured file-type tile (PDF red, Word blue, Excel green …). */
export function FileBadge({
  fileName,
  size = 'md',
}: {
  fileName: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const { icon: Icon, className } = KIND_STYLE[fileKind(fileName)];
  const box = size === 'sm' ? 'h-7 w-7 rounded-md' : size === 'lg' ? 'h-11 w-11 rounded-xl' : 'h-9 w-9 rounded-lg';
  const iconSize = size === 'sm' ? 14 : size === 'lg' ? 22 : 18;
  return (
    <span
      className={`flex shrink-0 items-center justify-center ring-1 ring-inset ${box} ${className}`}
      aria-hidden="true"
    >
      <Icon size={iconSize} />
    </span>
  );
}
