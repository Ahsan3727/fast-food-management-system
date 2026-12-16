/**
 * ItemDetailSheet — the item dialog on top of MenuScreen.
 *
 * A native <dialog> opened with showModal(), which gives for free: focus moves
 * inside, Tab is trapped, the page behind is inert, Escape fires `cancel`, and
 * focus returns to whatever opened it. On phones it is a bottom sheet; from
 * 900px up it is a 440px centred dialog.
 */

import { useId, useLayoutEffect, useRef } from 'react';
import type { MenuItem } from './menu/menu.types';
import { ItemDetailContent } from './ItemDetailContent';
import styles from './ItemDetailSheet.module.css';

interface Props {
  item: MenuItem | null;
  onClose: () => void;
  onAdded: () => void;
}

export function ItemDetailSheet({ item, onClose, onAdded }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (item && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    } else if (!item && d.open) {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
    }
  }, [item]);

  return (
    /* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {item && <ItemDetailContent key={item._id} item={item} titleId={titleId} onClose={onClose} onAdded={onAdded} />}
    </dialog>
  );
}