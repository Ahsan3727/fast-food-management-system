import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import type { SavedAddress } from '@/store/auth.store';
import { CheckoutMapSection } from './CheckoutMapSection';

interface CheckoutDeliverySectionProps {
  savedAddresses: SavedAddress[];
  onFillSaved: (addr: SavedAddress) => void;
  markerPos: [number, number];
  onSelectCoords: (lat: number, lng: number) => void;
  detectingGps: boolean;
  onUseMyLocation: () => void;
  locConfirmed: boolean;
  outOfRadius: boolean;
  maxRadiusKm: number;
  distKm: number;
  restLat?: number;
  restLng?: number;
  restaurantName?: string;
  register: UseFormRegister<any>;
  errors: FieldErrors<any>;
  saveAddress: boolean;
  onToggleSaveAddress: (v: boolean) => void;
  saveLabel: 'Home' | 'Work' | 'Other';
  onSelectSaveLabel: (v: 'Home' | 'Work' | 'Other') => void;
}

export function CheckoutDeliverySection({
  savedAddresses,
  onFillSaved,
  markerPos,
  onSelectCoords,
  detectingGps,
  onUseMyLocation,
  locConfirmed,
  outOfRadius,
  maxRadiusKm,
  distKm,
  restLat,
  restLng,
  restaurantName,
  register,
  errors,
  saveAddress,
  onToggleSaveAddress,
  saveLabel,
  onSelectSaveLabel,
}: CheckoutDeliverySectionProps) {
  return (
    <div style={{ marginBottom: 20 }}>
      <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px', color: 'var(--text)' }}>
        Deliver to
      </h2>

      <CheckoutMapSection
        savedAddresses={savedAddresses}
        onFillSaved={onFillSaved}
        markerPos={markerPos}
        onSelectCoords={onSelectCoords}
        detectingGps={detectingGps}
        onUseMyLocation={onUseMyLocation}
        locConfirmed={locConfirmed}
        outOfRadius={outOfRadius}
        maxRadiusKm={maxRadiusKm}
        distKm={distKm}
        restLat={restLat}
        restLng={restLng}
        restaurantName={restaurantName}
      />

      <div style={{ marginTop: 14 }}>
        <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
          Street Address *
        </label>
        <textarea
          rows={2}
          placeholder="House / Flat #, Street, Area name..."
          style={{
            width: '100%',
            padding: 12,
            borderRadius: 10,
            border: `1px solid ${errors.addressLine ? 'var(--bad)' : 'var(--border)'}`,
            background: 'var(--bg-surface)',
            color: 'var(--text)',
            fontSize: 16,
            resize: 'none',
          }}
          {...register('addressLine', {
            required: 'Delivery address is required',
            minLength: {
              value: 10,
              message: 'Please enter a full address (at least 10 characters)',
            },
          })}
        />
        {errors.addressLine && (
          <p style={{ fontSize: 12, color: 'var(--bad)', margin: '4px 0 0' }}>
            {String(errors.addressLine.message)}
          </p>
        )}
      </div>

      <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
            Landmark <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-subtle)' }}>(optional)</span>
          </label>
          <input
            type="text"
            placeholder="Near mosque, park, or market..."
            style={{
              width: '100%',
              height: 44,
              padding: '0 14px',
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: 'var(--bg-surface)',
              color: 'var(--text)',
              fontSize: 15,
            }}
            {...register('landmark')}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
            Order Instructions <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-subtle)' }}>(optional)</span>
          </label>
          <input
            type="text"
            maxLength={300}
            placeholder="Extra spicy, less oil, call on arrival..."
            style={{
              width: '100%',
              height: 44,
              padding: '0 14px',
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: 'var(--bg-surface)',
              color: 'var(--text)',
              fontSize: 15,
            }}
            {...register('notes')}
          />
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={saveAddress}
            onChange={(e) => onToggleSaveAddress(e.target.checked)}
          />
          <span>Save this address</span>
        </label>
        {saveAddress && (
          <div style={{ display: 'flex', gap: 6 }}>
            {(['Home', 'Work', 'Other'] as const).map((lbl) => (
              <button
                key={lbl}
                type="button"
                onClick={() => onSelectSaveLabel(lbl)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 999,
                  border: `1px solid ${saveLabel === lbl ? 'var(--action-bg)' : 'var(--border)'}`,
                  background: saveLabel === lbl ? 'var(--chip-bg)' : 'var(--bg-surface)',
                  color: saveLabel === lbl ? 'var(--chip-fg)' : 'var(--text-muted)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {lbl}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
