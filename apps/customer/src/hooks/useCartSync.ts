import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { MAX_LINE_QTY } from '@fastfood/shared-types';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';
import { useCartStore } from '@/store/cart.store';

export function useCartSync() {
  const { items, setItems } = useCartStore();

  const { data: liveMenu = [] } = useQuery<any[]>({
    queryKey: QK.menu(undefined, true),
    queryFn: () => api.get('/menu?includeUnavailable=true').then((r) => r.data),
    staleTime: 30_000,
    enabled: items.length > 0,
  });

  const menuById = useMemo(() => new Map(liveMenu.map((m: any) => [m._id, m])), [liveMenu]);

  const { hasUnavailable, hasPriceChange } = useMemo(() => {
    if (menuById.size === 0) return { hasUnavailable: false, hasPriceChange: false };
    let unavail = false;
    let changed = false;

    for (const item of items) {
      const m = menuById.get(item.menuItemId);
      if (!m || !m.isAvailable || m.stockCount === 0) {
        unavail = true;
        continue;
      }
      const sizeObj = item.sizeLabel ? m.sizes?.find((s: any) => s.label === item.sizeLabel) : null;
      const base = sizeObj ? sizeObj.price : m.basePrice;
      const addOnTotal = (item.addOns || []).reduce((sum: number, label: string) => {
        const found = m.addOns?.find((a: any) => a.label === label);
        return sum + (found ? found.price : 0);
      }, 0);
      if (base + addOnTotal !== item.unitPricePaisa) {
        changed = true;
      }
    }
    return { hasUnavailable: unavail, hasPriceChange: changed };
  }, [items, menuById]);

  const handleSyncCart = () => {
    if (menuById.size === 0) return;
    const synced = items
      .filter((item) => {
        const m = menuById.get(item.menuItemId);
        return Boolean(m && m.isAvailable && m.stockCount !== 0);
      })
      .map((item) => {
        const m = menuById.get(item.menuItemId)!;
        const sizeObj = item.sizeLabel ? m.sizes?.find((s: any) => s.label === item.sizeLabel) : null;
        const validAddOns = (item.addOns || []).filter((label) =>
          Boolean(m.addOns?.some((a: any) => a.label === label)),
        );
        const addOnTotal = validAddOns.reduce((sum: number, label: string) => {
          const found = m.addOns?.find((a: any) => a.label === label);
          return sum + (found ? found.price : 0);
        }, 0);
        const maxQty = m.stockCount != null ? Math.min(MAX_LINE_QTY, Math.max(1, m.stockCount)) : MAX_LINE_QTY;
        return {
          ...item,
          sizeLabel: sizeObj ? sizeObj.label : item.sizeLabel,
          addOns: validAddOns,
          unitPricePaisa: (sizeObj ? sizeObj.price : m.basePrice) + addOnTotal,
          quantity: Math.min(item.quantity, maxQty),
        };
      });
    setItems(synced);
    toast.success('Cart updated to match live menu');
  };

  return { menuById, hasUnavailable, hasPriceChange, handleSyncCart };
}
