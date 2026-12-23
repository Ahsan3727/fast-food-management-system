const COMPOUND_NAME = 'customerId_1_idempotencyKey_1';
const LEGACY_NAME = 'idempotencyKey_1';

export async function up(db) {
  const collection = db.collection('orders');
  const indexes = await collection.indexes();
  const byName = new Map(indexes.map((idx) => [idx.name, idx]));
  const byKey = indexes.find(
    (idx) => idx.key && idx.key.customerId === 1 && idx.key.idempotencyKey === 1,
  );

  if (!byKey) {
    await collection.createIndex(
      { customerId: 1, idempotencyKey: 1 },
      {
        name: COMPOUND_NAME,
        unique: true,
        partialFilterExpression: { idempotencyKey: { $exists: true } },
      },
    );
  }

  if (byName.has(LEGACY_NAME)) {
    await collection.dropIndex(LEGACY_NAME);
  }
}
