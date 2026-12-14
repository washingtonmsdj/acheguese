import { Store } from 'lucide-react';
import { getFacilityIcon, getFacilityLabel } from '@/core/business/constants';
import type { FacilitiesCardProps } from '../../sections/types';

export function FacilitiesCard({ facilidades }: FacilitiesCardProps) {
  if (!facilidades || facilidades.length === 0) return null;

  // Toda facilidade exibida passa pelos resolvedores SSOT (onda31): id ou
  // rotulo gravado vira o rotulo/icone do catalogo; entrada vazia nao vira
  // linha e o id cru nunca vira rotulo via replace de sublinhado.
  const resolvedFacilities = facilidades
    .map((facility) => ({
      facility,
      label: getFacilityLabel(facility),
      Icon: getFacilityIcon(facility) || Store,
    }))
    .filter((entry) => entry.label.length > 0);

  if (resolvedFacilities.length === 0) return null;

  return (
    <div className="rounded-[24px] border border-territory-on-image/10 bg-territory-on-image/[0.03] p-4 sm:p-5">
      <h2 className="mb-3 text-base font-semibold text-territory-on-image">Facilidades</h2>
      <div className="space-y-2">
        {resolvedFacilities.map(({ facility, label, Icon }, index) => {
          return (
            <div
              key={`${facility}-${index}`}
              className="flex items-center gap-3 rounded-2xl border border-territory-on-image/8 bg-territory-image-overlay/20 px-3 py-[0.5625rem]"
            >
              <Icon className="h-4 w-4 shrink-0 text-territory-brand" />
              <span className="text-sm font-medium text-territory-on-image/78">{label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
