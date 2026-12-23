export async function up(db) {
  const collection = db.collection('riders');
  await collection.updateMany(
    { $or: [{ fixedSalaryPaisa: { $exists: false } }, { fixedSalaryPaisa: null }] },
    { $set: { fixedSalaryPaisa: 0 } },
  );
}
