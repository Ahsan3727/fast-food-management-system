const CHINIOT_LAT = 31.72;
const CHINIOT_LNG = 72.9789;
const MAX_RADIUS_KM = 15;

export async function up(db) {
  const col = db.collection('storesettings');
  const existing = await col.find({ key: 'default' }).toArray();
  for (const doc of existing) {
    const clampedRadius =
      typeof doc.maxDeliveryRadiusKm === 'number' && Number.isFinite(doc.maxDeliveryRadiusKm)
        ? Math.min(Math.max(1, doc.maxDeliveryRadiusKm), MAX_RADIUS_KM)
        : MAX_RADIUS_KM;

    await col.updateOne(
      { _id: doc._id },
      {
        $set: {
          restaurantLat: CHINIOT_LAT,
          restaurantLng: CHINIOT_LNG,
          restaurantAddress: 'Chiniot, Punjab',
          maxDeliveryRadiusKm: clampedRadius,
        },
      },
    );
  }
}
